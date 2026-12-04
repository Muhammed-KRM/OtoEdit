"""OtoEdit Kapak Stüdyosu — Manuel Sahne Dekupesi & 'Sen Belirle' Otomatik Poz Yakalayıcı.

Netflix AVA estetik kare seçimi prensipleri + MediaPipe FaceMesh (göz/ağız/bakış) +
MediaPipe Hands (işaret parmağı vurgusu, şakakta/çenede tefekkür pozu, canlı jest) +
BiRefNet-Portrait SOTA açık kaynak insan segmentasyonu ile konuşmacı katmanını üretir.
"""
import os
import math
import time
import tempfile
import subprocess
import urllib.request
from datetime import timedelta
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image

from config import Config
from services.minio_client import MinioClient
from services.bg_remover import BackgroundRemoverService
from utils.logger import get_logger

logger = get_logger(__name__)

_MP_MODELS_DIR = Path(__file__).resolve().parent.parent / "assets" / "models" / "mediapipe"
_FACE_TASK_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
_HAND_TASK_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"

try:
    import mediapipe as mp
    from mediapipe.tasks import python as mp_python
    from mediapipe.tasks.python import vision as mp_vision
    MP_TASKS_AVAILABLE = hasattr(mp_vision, "FaceLandmarker") and hasattr(mp_vision, "HandLandmarker")
    MP_LEGACY_AVAILABLE = hasattr(mp, "solutions")
except Exception as ex:
    logger.warning(f"MediaPipe Tasks yüklenemedi: {ex}")
    try:
        import mediapipe as mp
        MP_TASKS_AVAILABLE = False
        MP_LEGACY_AVAILABLE = hasattr(mp, "solutions")
    except Exception as ex2:
        logger.warning(f"MediaPipe yüklenemedi, OpenCV fallback kullanılacak: {ex2}")
        mp = None
        mp_python = None
        mp_vision = None
        MP_TASKS_AVAILABLE = False
        MP_LEGACY_AVAILABLE = False

MP_AVAILABLE = MP_TASKS_AVAILABLE or MP_LEGACY_AVAILABLE


def _ensure_mediapipe_task_model(filename: str, url: str) -> str:
    """Resmi MediaPipe .task model dosyasını kalıcı assets/models/mediapipe altında hazırlar."""
    _MP_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    target = _MP_MODELS_DIR / filename
    if not target.is_file() or target.stat().st_size < 100_000:
        logger.info(f"MediaPipe görev modeli indiriliyor: {filename} -> {target}")
        urllib.request.urlretrieve(url, str(target))
    return str(target)


class ThumbnailPosePicker:
    """Videodan manuel saniyede veya otomatik en etkileyici pozda şeffaf konuşmacı katmanı üretir."""

    def __init__(self):
        self.minio = MinioClient()

    def resolve_source_video_input(self, project_id: str, video_object_key: Optional[str] = None) -> Tuple[str, str]:
        """
        FFmpeg'in tüm videoyu indirmeden HTTP Range ile 0.15 saniyede kare çekebilmesi için
        (yerel önbellekte varsa yerel yol, yoksa MinIO presigned HTTP URL) döner.
        Dönüş: (ffmpeg_input_target, resolved_object_key)
        """
        obj_key = video_object_key
        if not obj_key:
            prefix = f"videos/{project_id}/"
            objs = [
                o for o in self.minio.client.list_objects(self.minio.bucket_name, prefix=prefix)
                if not str(o.object_name).endswith("_proxy.mp4")
            ]
            if not objs:
                raise FileNotFoundError(f"Proje için kaynak video bulunamadı: {prefix}")
            # En büyük/ana video nesnesini seç
            objs.sort(key=lambda x: getattr(x, "size", 0) or 0, reverse=True)
            obj_key = objs[0].object_name

        local_candidate = Config.TEMP_DIR / os.path.basename(obj_key)
        if local_candidate.exists() and local_candidate.stat().st_size > 1024 * 1024:
            return str(local_candidate), obj_key

        presigned_url = self.minio.client.presigned_get_object(
            self.minio.bucket_name,
            obj_key,
            expires=timedelta(minutes=45),
        )
        return presigned_url, obj_key

    def extract_frame_to_path(self, ffmpeg_input: str, timestamp_sec: float, out_jpg_path: str) -> bool:
        """FFmpeg hızlı anahtar kare + hassas seek ile tek kare JPEG çıkarır."""
        ts = max(0.0, float(timestamp_sec))
        os.makedirs(os.path.dirname(os.path.abspath(out_jpg_path)), exist_ok=True)
        cmd = [
            "ffmpeg", "-y",
            "-ss", f"{ts:.3f}",
            "-i", ffmpeg_input,
            "-frames:v", "1",
            "-q:v", "2",
            out_jpg_path,
        ]
        try:
            res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=18)
            return res.returncode == 0 and os.path.isfile(out_jpg_path) and os.path.getsize(out_jpg_path) > 1024
        except Exception as e:
            logger.warning(f"Kare çıkarma hatası (t={ts:.2f}s): {e}")
            return False

    def cutout_at_timestamp(
        self,
        project_id: str,
        timestamp_sec: float,
        video_object_key: Optional[str] = None,
        use_nanobanana_enhance: bool = False,
        proxy_url: Optional[str] = None,
        proxy_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Belirtilen saniyedeki kareyi çeker, BiRefNet-Portrait ile arka planını siler ve MinIO'ya yükler."""
        ffmpeg_input, resolved_key = self.resolve_source_video_input(project_id, video_object_key)
        ts_ms = int(round(max(0.0, float(timestamp_sec)) * 1000))
        work_dir = tempfile.mkdtemp(prefix=f"cover_cut_{project_id[:8]}_")

        try:
            raw_jpg = os.path.join(work_dir, f"frame_{ts_ms}.jpg")
            if not self.extract_frame_to_path(ffmpeg_input, timestamp_sec, raw_jpg):
                raise RuntimeError(f"Videonun {timestamp_sec:.2f}. saniyesinden kare alınamadı.")

            cutout_png = os.path.join(work_dir, f"cutout_{ts_ms}.png")
            _, width, height = BackgroundRemoverService.remove_portrait_studio(
                image_path=raw_jpg,
                output_path=cutout_png,
                auto_crop=True,
                use_nanobanana_enhance=use_nanobanana_enhance,
                proxy_url=proxy_url,
                proxy_key=proxy_key,
            )

            stamp = int(time.time() * 1000)
            suffix = "nb" if use_nanobanana_enhance else "birefnet"
            asset_key = f"assets/{project_id}/cover_speaker_{ts_ms}_{suffix}_{stamp}.png"
            self.minio.upload_file(cutout_png, asset_key, content_type="image/png")

            return {
                "assetKey": asset_key,
                "width": width,
                "height": height,
                "timestampSec": round(float(timestamp_sec), 3),
                "videoObjectKey": resolved_key,
                "engine": "nanobanana+isnet-1024" if use_nanobanana_enhance else "isnet-1024-studio",
            }
        finally:
            self._cleanup_dir(work_dir)

    def auto_pick_best_poses(
        self,
        project_id: str,
        keep_segments: Optional[List[List[float]]] = None,
        video_object_key: Optional[str] = None,
        top_k: int = 5,
        sample_count: int = 36,
    ) -> Dict[str, Any]:
        """
        'Sen Belirle' Modu:
        Kesilmemiş konuşma aralıklarından dağıtılmış kareler örnekler, MediaPipe FaceMesh + Hands + Netlik
        ile puanlar, en etkileyici 5 farklı pozu seçer ve 1. pozu anında BiRefNet-Portrait ile dekupe eder.
        """
        ffmpeg_input, resolved_key = self.resolve_source_video_input(project_id, video_object_key)
        candidate_times = self._select_sample_timestamps(keep_segments, ffmpeg_input, sample_count=sample_count)
        if not candidate_times:
            candidate_times = [2.0, 10.0, 25.0, 45.0, 75.0]

        work_dir = tempfile.mkdtemp(prefix=f"pose_pick_{project_id[:8]}_")
        try:
            extracted: List[Tuple[float, str]] = []

            def _grab(idx_ts: Tuple[int, float]) -> Optional[Tuple[float, str]]:
                idx, t_sec = idx_ts
                p = os.path.join(work_dir, f"cand_{idx:03d}.jpg")
                if self.extract_frame_to_path(ffmpeg_input, t_sec, p):
                    return (t_sec, p)
                return None

            with ThreadPoolExecutor(max_workers=6) as pool:
                for item in pool.map(_grab, list(enumerate(candidate_times))):
                    if item is not None:
                        extracted.append(item)

            if not extracted:
                raise RuntimeError("Videodan poz analizi için kare örneklenemedi.")

            scored = self._score_frames(extracted)
            scored.sort(key=lambda x: x["score"], reverse=True)

            # Zaman içi çeşitlilik (Temporal NMS): Adaylar birbirinden en az 18 sn uzakta olsun
            selected: List[Dict[str, Any]] = []
            min_gap = 18.0
            for item in scored:
                if len(selected) >= top_k:
                    break
                if all(abs(item["timestampSec"] - s["timestampSec"]) >= min_gap for s in selected):
                    selected.append(item)

            # Video kısaysa boşluğu gevşeterek top_k tamamla
            if len(selected) < min(top_k, len(scored)):
                for item in scored:
                    if len(selected) >= top_k:
                        break
                    if item not in selected:
                        selected.append(item)

            stamp = int(time.time() * 1000)
            candidates_out: List[Dict[str, Any]] = []
            best_cutout_info: Optional[Dict[str, Any]] = None

            for rank, cand in enumerate(selected):
                ts_ms = int(round(cand["timestampSec"] * 1000))
                # Önizleme kartı için 640px hafif JPEG yükle
                thumb_path = os.path.join(work_dir, f"thumb_{rank}_{ts_ms}.jpg")
                with Image.open(cand["path"]) as im_p:
                    im_rgb = im_p.convert("RGB")
                    im_rgb.thumbnail((640, 360), Image.Resampling.LANCZOS)
                    im_rgb.save(thumb_path, format="JPEG", quality=85)

                preview_key = f"assets/{project_id}/pose_preview_{rank}_{ts_ms}_{stamp}.jpg"
                self.minio.upload_file(thumb_path, preview_key, content_type="image/jpeg")

                cutout_key = None
                cut_w = 0
                cut_h = 0
                # En yüksek puanlı 1. pozu doğrudan BiRefNet-Portrait ile şeffaf PNG dekupe et!
                if rank == 0:
                    cut_png = os.path.join(work_dir, f"best_cutout_{ts_ms}.png")
                    _, cut_w, cut_h = BackgroundRemoverService.remove_portrait_studio(
                        image_path=cand["path"],
                        output_path=cut_png,
                        auto_crop=True,
                    )
                    cutout_key = f"assets/{project_id}/cover_speaker_{ts_ms}_birefnet_{stamp}.png"
                    self.minio.upload_file(cut_png, cutout_key, content_type="image/png")
                    best_cutout_info = {
                        "assetKey": cutout_key,
                        "width": cut_w,
                        "height": cut_h,
                        "timestampSec": cand["timestampSec"],
                        "score": cand["score"],
                        "reason": cand["reason"],
                        "engine": "isnet-1024-studio",
                    }

                candidates_out.append({
                    "rank": rank + 1,
                    "timestampSec": cand["timestampSec"],
                    "score": cand["score"],
                    "reason": cand["reason"],
                    "hasHandGesture": cand["hasHandGesture"],
                    "previewAssetKey": preview_key,
                    "cutoutAssetKey": cutout_key,
                    "cutoutWidth": cut_w,
                    "cutoutHeight": cut_h,
                })

            return {
                "bestCutout": best_cutout_info,
                "candidates": candidates_out,
                "sampledCount": len(extracted),
                "videoObjectKey": resolved_key,
            }
        finally:
            self._cleanup_dir(work_dir)

    def _select_sample_timestamps(
        self,
        keep_segments: Optional[List[List[float]]],
        ffmpeg_input: str,
        sample_count: int = 36,
    ) -> List[float]:
        raw_segs: List[Tuple[float, float]] = []
        valid_segs: List[Tuple[float, float]] = []
        if keep_segments:
            for seg in keep_segments:
                if isinstance(seg, (list, tuple)) and len(seg) >= 2:
                    s, e = float(seg[0]), float(seg[1])
                    if (e - s) >= 1.2:
                        raw_segs.append((s, e))
                        # Kesim kenarlarındaki nefes/geçiş anlarından kaçınmak için 0.35s içten örnekle
                        valid_segs.append((s + 0.35, e - 0.35))

        if not valid_segs:
            dur = self._probe_duration(ffmpeg_input) or 120.0
            valid_segs = [(1.0, max(2.0, dur - 1.0))]
            raw_segs = valid_segs

        total_kept = sum(max(0.0, e - s) for s, e in valid_segs)
        if total_kept <= 0.5:
            return [valid_segs[0][0]]

        # Örneklerin ~%35'ini uzun cümlelerin sonundaki doğal duraklama/kapalı ağız anlarından (e - 0.12s) seç
        pause_quota = max(2, int(round(sample_count * 0.35))) if len(raw_segs) >= 3 else 0
        pause_targets: List[float] = []
        long_segs = [(s, e) for s, e in raw_segs if (e - s) >= 2.2]
        if pause_quota > 0 and long_segs:
            stride = max(1, len(long_segs) // pause_quota)
            for idx in range(0, len(long_segs), stride):
                if len(pause_targets) >= pause_quota:
                    break
                _, seg_e = long_segs[idx]
                pause_targets.append(round(max(0.1, seg_e - 0.12), 2))

        body_quota = max(4, sample_count - len(pause_targets))
        step = total_kept / float(max(1, body_quota))
        timestamps: List[float] = []
        target_accum = step * 0.5
        cur_accum = 0.0

        for s, e in valid_segs:
            seg_len = e - s
            while target_accum <= cur_accum + seg_len and len(timestamps) < body_quota:
                offset = target_accum - cur_accum
                timestamps.append(round(s + offset, 2))
                target_accum += step
            cur_accum += seg_len

        for pt in pause_targets:
            if all(abs(pt - t) >= 1.2 for t in timestamps):
                timestamps.append(pt)

        return sorted(timestamps)[:sample_count]

    def _score_frames(self, frames: List[Tuple[float, str]]) -> List[Dict[str, Any]]:
        """MediaPipe FaceLandmarker + HandLandmarker (Tasks API) veya legacy solutions + netlik ile poz skorlaması yapar."""
        face_landmarker = None
        hand_landmarker = None
        face_mesh = None
        hands = None

        if MP_TASKS_AVAILABLE:
            try:
                face_model = _ensure_mediapipe_task_model("face_landmarker.task", _FACE_TASK_URL)
                hand_model = _ensure_mediapipe_task_model("hand_landmarker.task", _HAND_TASK_URL)
                face_opts = mp_vision.FaceLandmarkerOptions(
                    base_options=mp_python.BaseOptions(
                        model_asset_path=face_model,
                        delegate=mp_python.BaseOptions.Delegate.CPU,
                    ),
                    running_mode=mp_vision.RunningMode.IMAGE,
                    num_faces=1,
                    min_face_detection_confidence=0.5,
                )
                hand_opts = mp_vision.HandLandmarkerOptions(
                    base_options=mp_python.BaseOptions(
                        model_asset_path=hand_model,
                        delegate=mp_python.BaseOptions.Delegate.CPU,
                    ),
                    running_mode=mp_vision.RunningMode.IMAGE,
                    num_hands=2,
                    min_hand_detection_confidence=0.45,
                )
                face_landmarker = mp_vision.FaceLandmarker.create_from_options(face_opts)
                hand_landmarker = mp_vision.HandLandmarker.create_from_options(hand_opts)
            except Exception as e:
                logger.warning(f"MediaPipe Tasks modelleri başlatılamadı: {e}")
                face_landmarker = None
                hand_landmarker = None

        if face_landmarker is None and MP_LEGACY_AVAILABLE:
            try:
                face_mesh = mp.solutions.face_mesh.FaceMesh(
                    static_image_mode=True,
                    max_num_faces=1,
                    refine_landmarks=True,
                    min_detection_confidence=0.5,
                )
                hands = mp.solutions.hands.Hands(
                    static_image_mode=True,
                    max_num_hands=2,
                    min_detection_confidence=0.45,
                )
            except Exception as e:
                logger.warning(f"MediaPipe legacy modelleri başlatılamadı: {e}")

        results: List[Dict[str, Any]] = []
        try:
            for ts, img_path in frames:
                bgr = cv2.imread(img_path)
                if bgr is None:
                    continue

                h, w = bgr.shape[:2]
                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

                score = 30.0
                reasons: List[str] = []
                has_gesture = False

                # 1. Genel ve yüz bölgesi keskinlik skoru (hareket bulanıklığını ele)
                lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
                sharp_pts = min(22.0, math.log1p(max(1.0, lap_var)) * 3.6)
                score += sharp_pts

                temple_pts: List[Tuple[float, float]] = []
                chin_pt: Optional[Tuple[float, float]] = None
                mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)) if (face_landmarker or hand_landmarker) else None

                face_lm_list = None
                face_checked = False
                if face_landmarker is not None and mp_img is not None:
                    face_checked = True
                    fm_res = face_landmarker.detect(mp_img)
                    if fm_res.face_landmarks:
                        face_lm_list = fm_res.face_landmarks[0]
                elif face_mesh is not None:
                    face_checked = True
                    fm_res = face_mesh.process(rgb)
                    if fm_res.multi_face_landmarks:
                        face_lm_list = fm_res.multi_face_landmarks[0].landmark

                if face_checked:
                    face_clean = False
                    if not face_lm_list:
                        # Yüz görünmeyen B-Roll / ara kareleri ciddi cezalandır
                        score -= 65.0
                        reasons.append("Yüz görünmüyor")
                    else:
                        lm = face_lm_list

                        # Göz Açıklık Oranı (EAR) - göz kırpma ve yarı kısık bakışı ele!
                        left_ear = self._calc_ear(lm, [33, 160, 158, 133, 153, 144])
                        right_ear = self._calc_ear(lm, [362, 385, 387, 263, 373, 380])
                        avg_ear = (left_ear + right_ear) * 0.5

                        if avg_ear < 0.185:
                            score -= 85.0
                            reasons.append("Göz kapalı/kırpma anı")
                        elif avg_ear < 0.215:
                            score -= 30.0
                            reasons.append("Göz kısık")
                        elif avg_ear >= 0.245:
                            score += 18.0
                            reasons.append("Canlı bakış")
                        else:
                            score += min(12.0, (avg_ear - 0.185) * 180.0)

                        # Ağız Açıklık Oranı (MAR) - doğal kapalı ifadeyi ödüllendir, konuşma ortasını cezalandır!
                        mar = self._calc_mar(lm)
                        if mar <= 0.10:
                            score += 24.0
                            reasons.append("Doğal kapalı ifade")
                        elif mar <= 0.14:
                            score += 10.0
                            reasons.append("Net yüz ifadesi")
                        elif mar > 0.26:
                            score -= 45.0
                            reasons.append("Aşırı açık ağız")
                        elif mar > 0.16:
                            score -= 22.0
                            reasons.append("Konuşma ortası")

                        face_clean = (avg_ear >= 0.21) and (mar <= 0.20)

                        # Kameraya doğrudan bakış simetrisi (yaw)
                        nose_x = lm[1].x
                        left_cheek_x = lm[234].x
                        right_cheek_x = lm[454].x
                        face_w = max(0.02, abs(right_cheek_x - left_cheek_x))
                        yaw_asym = abs((nose_x - left_cheek_x) - (right_cheek_x - nose_x)) / face_w
                        if yaw_asym < 0.24:
                            score += 15.0
                            reasons.append("Kameraya odak")

                        # Yüz bölgesi ekstra netlik kontrolü
                        fx0 = max(0, int(min(left_cheek_x, right_cheek_x) * w))
                        fx1 = min(w, int(max(left_cheek_x, right_cheek_x) * w))
                        fy0 = max(0, int(lm[10].y * h))
                        fy1 = min(h, int(lm[152].y * h))
                        if fx1 - fx0 > 30 and fy1 - fy0 > 30:
                            face_lap = float(cv2.Laplacian(gray[fy0:fy1, fx0:fx1], cv2.CV_64F).var())
                            score += min(15.0, math.log1p(max(1.0, face_lap)) * 2.5)

                        temple_pts = [(lm[127].x, lm[127].y), (lm[356].x, lm[356].y)]
                        chin_pt = (lm[152].x, lm[152].y)

                # 2. El ve İkonik Jest Analizi (Arayış Kapak İmza Pozları!)
                face_is_clean = locals().get("face_clean", True)
                hand_lm_lists: List[Any] = []
                if hand_landmarker is not None and mp_img is not None:
                    h_res = hand_landmarker.detect(mp_img)
                    if h_res.hand_landmarks:
                        hand_lm_lists = list(h_res.hand_landmarks)
                elif hands is not None:
                    h_res = hands.process(rgb)
                    if h_res.multi_hand_landmarks:
                        hand_lm_lists = [hl_obj.landmark for hl_obj in h_res.multi_hand_landmarks]

                if hand_lm_lists:
                    best_hand_bonus = 0.0
                    best_hand_label = ""
                    for hl in hand_lm_lists:
                        wrist = hl[0]
                        idx_tip = hl[8]
                        mid_tip = hl[12]
                        ring_tip = hl[16]
                        thumb_tip = hl[4]

                        d_idx = math.hypot(idx_tip.x - wrist.x, idx_tip.y - wrist.y)
                        d_mid = math.hypot(mid_tip.x - wrist.x, mid_tip.y - wrist.y)
                        d_ring = math.hypot(ring_tip.x - wrist.x, ring_tip.y - wrist.y)

                        # Jest A: Şakakta veya çenede düşünme pozu (Mantık İlmi kapağı tarzı)
                        near_temple = any(math.hypot(idx_tip.x - tx, idx_tip.y - ty) < 0.13 for tx, ty in temple_pts)
                        near_chin = chin_pt is not None and (
                            math.hypot(idx_tip.x - chin_pt[0], idx_tip.y - chin_pt[1]) < 0.12 or
                            math.hypot(thumb_tip.x - chin_pt[0], thumb_tip.y - chin_pt[1]) < 0.12
                        )
                        if near_temple or near_chin:
                            if 38.0 > best_hand_bonus:
                                best_hand_bonus = 38.0
                                best_hand_label = "Tefekkür / Düşünme Pozu"

                        # Jest B: İşaret parmağıyla vurgu pozu (Özgür İrade #2 kapağı tarzı)
                        elif d_idx > d_mid * 1.24 and d_idx > d_ring * 1.28 and idx_tip.y < 0.85:
                            if 36.0 > best_hand_bonus:
                                best_hand_bonus = 36.0
                                best_hand_label = "İşaret Parmağı Vurgusu"

                        # Jest C: Göğüs/omuz hizasında canlı anlatım eli
                        elif wrist.y < 0.86 and idx_tip.y < 0.80:
                            if 22.0 > best_hand_bonus:
                                best_hand_bonus = 22.0
                                best_hand_label = "Canlı El Jesti"

                    if best_hand_bonus > 0:
                        # Yüz ifadesi bozuksa (göz kısık / ağız açık) el jesti bonusu ifadeyi bastırmasın
                        effective_hand_bonus = best_hand_bonus if face_is_clean else (best_hand_bonus * 0.30)
                        score += effective_hand_bonus
                        has_gesture = True
                        if best_hand_label:
                            reasons.insert(0, best_hand_label)

                # 99 tavan sıkışmasını önlemek için ham puanı [0..135] -> [1..99] bandına orantılı ölçekle
                clamped_score = int(round(max(1.0, min(99.0, score * 0.78))))
                summary_reason = " • ".join(reasons[:2]) if reasons else "Net Portre"
                results.append({
                    "timestampSec": round(ts, 2),
                    "path": img_path,
                    "score": clamped_score,
                    "reason": summary_reason,
                    "hasHandGesture": has_gesture,
                })
        finally:
            if face_landmarker is not None:
                face_landmarker.close()
            if hand_landmarker is not None:
                hand_landmarker.close()
            if face_mesh is not None:
                face_mesh.close()
            if hands is not None:
                hands.close()

        return results

    @staticmethod
    def _calc_ear(lm: Any, idx: List[int]) -> float:
        p1, p2, p3, p4, p5, p6 = [lm[i] for i in idx]
        v1 = math.hypot(p2.x - p6.x, p2.y - p6.y)
        v2 = math.hypot(p3.x - p5.x, p3.y - p5.y)
        horiz = max(1e-4, math.hypot(p1.x - p4.x, p1.y - p4.y))
        return (v1 + v2) / (2.0 * horiz)

    @staticmethod
    def _calc_mar(lm: Any) -> float:
        top, bot = lm[13], lm[14]
        left, right = lm[78], lm[308]
        vert = math.hypot(top.x - bot.x, top.y - bot.y)
        horiz = max(1e-4, math.hypot(left.x - right.x, left.y - right.y))
        return vert / horiz

    @staticmethod
    def _probe_duration(ffmpeg_input: str) -> Optional[float]:
        try:
            cmd = [
                "ffprobe", "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                ffmpeg_input,
            ]
            res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=10)
            if res.returncode == 0 and res.stdout.strip():
                return float(res.stdout.strip())
        except Exception:
            pass
        return None

    @staticmethod
    def _cleanup_dir(path: str) -> None:
        try:
            import shutil
            shutil.rmtree(path, ignore_errors=True)
        except Exception:
            pass

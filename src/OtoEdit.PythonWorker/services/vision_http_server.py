"""OtoEdit PythonWorker Dahili Vision & Dekupe HTTP Sunucusu (Port 8090).

.NET API ile senkron (1-4 sn) konuşarak:
- POST /internal/vision/cutout-frame       -> Videonun seçilen saniyesinden BiRefNet-Portrait / Nano Banana 2 şeffaf PNG üretir
- POST /internal/vision/cutout-asset       -> Yüklenmiş bir görselin (assets/...) arka planını BiRefNet-Portrait ile siler
- POST /internal/vision/auto-best-poses    -> 'Sen Belirle' MediaPipe poz/jest skorlayıcı ile en iyi 5 pozu seçer ve 1.'yi dekupe eder
"""
import os
import json
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict

from utils.logger import get_logger

logger = get_logger(__name__)

VISION_PORT = int(os.environ.get("VISION_HTTP_PORT", "8090"))
INTERNAL_API_KEY = os.environ.get("INTERNAL_API_KEY", "SUPER_SECRET_OTOEDIT_KEY_123!")

_POSE_PICKER = None


def _get_pose_picker():
    """Açılışta 0 MB ek RAM harcamak için MediaPipe ve rembg modüllerini yalnızca ilk kapak isteğinde yükler."""
    global _POSE_PICKER
    if _POSE_PICKER is None:
        from pipeline.thumbnail_pose_picker import ThumbnailPosePicker
        _POSE_PICKER = ThumbnailPosePicker()
    return _POSE_PICKER


class VisionRequestHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        # Standart stderr gürültüsünü bastır, yapılandırılmış logger kullan
        pass

    def _send_json(self, status_code: int, payload: Dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _check_auth(self) -> bool:
        req_key = self.headers.get("X-Internal-Api-Key") or self.headers.get("X-API-Key") or ""
        if INTERNAL_API_KEY and req_key != INTERNAL_API_KEY:
            self._send_json(401, {"error": "Yetkisiz dahili Vision isteği."})
            return False
        return True

    def _read_json_body(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw.strip() else {}

    def do_GET(self) -> None:
        if self.path.startswith("/health"):
            self._send_json(200, {
                "status": "ok",
                "service": "OtoEdit.VisionHttpServer",
                "port": VISION_PORT,
                "portraitEngine": "isnet-general-use",
            })
            return
        self._send_json(404, {"error": "Uç nokta bulunamadı."})

    def do_POST(self) -> None:
        if not self._check_auth():
            return

        try:
            data = self._read_json_body()
        except Exception as e:
            self._send_json(400, {"error": f"Geçersiz JSON gövdesi: {e}"})
            return

        try:
            if self.path == "/internal/vision/cutout-frame":
                project_id = str(data.get("projectId") or "").strip()
                if not project_id:
                    self._send_json(400, {"error": "projectId zorunludur."})
                    return

                ts_sec = float(data.get("timestampSec") or 0.0)
                video_key = data.get("videoObjectKey")
                use_nb = bool(data.get("useNanoBananaEnhance") or False)
                proxy_url = data.get("proxyUrl") or os.environ.get("ANTIGRAVITY_PROXY_URL")
                proxy_key = data.get("proxyKey") or os.environ.get("ANTIGRAVITY_PROXY_KEY")

                res = _get_pose_picker().cutout_at_timestamp(
                    project_id=project_id,
                    timestamp_sec=ts_sec,
                    video_object_key=video_key,
                    use_nanobanana_enhance=use_nb,
                    proxy_url=proxy_url,
                    proxy_key=proxy_key,
                )
                self._send_json(200, res)
                return

            if self.path == "/internal/vision/auto-best-poses":
                project_id = str(data.get("projectId") or "").strip()
                if not project_id:
                    self._send_json(400, {"error": "projectId zorunludur."})
                    return

                keep_segs = data.get("keepSegments")
                video_key = data.get("videoObjectKey")
                top_k = int(data.get("topK") or 5)

                res = _get_pose_picker().auto_pick_best_poses(
                    project_id=project_id,
                    keep_segments=keep_segs,
                    video_object_key=video_key,
                    top_k=max(1, min(8, top_k)),
                )
                self._send_json(200, res)
                return

            if self.path == "/internal/vision/harmonize-portrait":
                from services.bg_remover import BackgroundRemoverService
                from services.minio_client import MinioClient
                project_id = str(data.get("projectId") or "photo-studio").strip()
                portrait_key = str(data.get("portraitAssetKey") or "").strip()
                bg_key = str(data.get("backgroundAssetKey") or "").strip()
                if not portrait_key or not bg_key:
                    self._send_json(400, {"error": "portraitAssetKey ve backgroundAssetKey zorunludur."})
                    return

                rim_side = str(data.get("rimSide") or "left").strip()
                rim_color_hex = data.get("rimColorHex")
                rim_strength = float(data.get("rimStrength") if data.get("rimStrength") is not None else 0.55)
                color_match_strength = float(data.get("colorMatchStrength") if data.get("colorMatchStrength") is not None else 0.45)

                minio = MinioClient()
                tmp_dir = tempfile.mkdtemp(prefix="harmonize_")
                try:
                    p_path = os.path.join(tmp_dir, "portrait.png")
                    b_path = os.path.join(tmp_dir, "background" + (os.path.splitext(bg_key)[1] or ".jpg"))
                    out_path = os.path.join(tmp_dir, "harmonized.png")
                    minio.download_file(portrait_key, p_path)
                    minio.download_file(bg_key, b_path)
                    _, w, h = BackgroundRemoverService.harmonize_portrait_to_background(
                        portrait_path=p_path,
                        bg_path=b_path,
                        output_path=out_path,
                        rim_side=rim_side,
                        rim_color_hex=rim_color_hex,
                        rim_strength=rim_strength,
                        color_match_strength=color_match_strength,
                    )
                    import time
                    out_key = f"assets/{project_id}/cover_speaker_harmonized_{int(time.time()*1000)}.png"
                    minio.upload_file(out_path, out_key, content_type="image/png")
                    self._send_json(200, {
                        "assetKey": out_key,
                        "width": w,
                        "height": h,
                        "timestampSec": 0.0,
                        "engine": "studio-harmonize-v1",
                    })
                finally:
                    import shutil
                    shutil.rmtree(tmp_dir, ignore_errors=True)
                return

            if self.path == "/internal/vision/cutout-asset":
                from services.bg_remover import BackgroundRemoverService
                from services.minio_client import MinioClient
                project_id = str(data.get("projectId") or "photo-studio").strip()
                source_asset_key = str(data.get("sourceAssetKey") or "").strip()
                if not project_id or not source_asset_key:
                    self._send_json(400, {"error": "projectId ve sourceAssetKey zorunludur."})
                    return

                minio = MinioClient()
                tmp_dir = tempfile.mkdtemp(prefix="asset_cut_")
                try:
                    in_path = os.path.join(tmp_dir, os.path.basename(source_asset_key))
                    minio.download_file(source_asset_key, in_path)
                    out_path = os.path.join(tmp_dir, "cutout.png")
                    _, w, h = BackgroundRemoverService.remove_portrait_studio(
                        image_path=in_path,
                        output_path=out_path,
                        auto_crop=True,
                    )
                    import time
                    out_key = f"assets/{project_id}/cover_uploaded_cutout_{int(time.time()*1000)}.png"
                    minio.upload_file(out_path, out_key, content_type="image/png")
                    self._send_json(200, {
                        "assetKey": out_key,
                        "width": w,
                        "height": h,
                        "engine": "birefnet-portrait",
                    })
                finally:
                    import shutil
                    shutil.rmtree(tmp_dir, ignore_errors=True)
                return

            self._send_json(404, {"error": f"Bilinmeyen Vision uç noktası: {self.path}"})
        except Exception as ex:
            logger.error(f"[VISION_HTTP] İstek işleme hatası ({self.path}): {ex}", exc_info=True)
            self._send_json(500, {"error": str(ex)})


def run_vision_http_server() -> None:
    try:
        server = ThreadingHTTPServer(("0.0.0.0", VISION_PORT), VisionRequestHandler)
        logger.info(f"👁️ Vision & BiRefNet-Portrait HTTP Sunucusu dinlemede: 0.0.0.0:{VISION_PORT}")
        server.serve_forever()
    except Exception as ex:
        logger.error(f"Vision HTTP sunucusu başlatılamadı: {ex}", exc_info=True)

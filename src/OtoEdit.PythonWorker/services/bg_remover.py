"""OtoEdit AI Background Removal & Image Sticker Studio.
rembg (u2net / isnet), OpenCV ve PIL destekli arka plan kaldırma, beyaz sticker konturu,
chroma keying, gelişmiş şekil maskeleme (circle, rounded, star, heart, hexagon, diamond + feather)
ve Photoshop katman ayarlamaları (parlaklık, kontrast, doygunluk, sıcaklık, ton, bulanıklık, keskinlik,
saydamlık, çevirme, gölge) servisi. İçerik adresli SHA-256 önbellekleme içerir.
"""
import os
import math
import json
import hashlib
import tempfile
from typing import Optional, Tuple, Dict, Any, List
import cv2
import numpy as np
from PIL import Image, ImageFilter, ImageOps, ImageDraw, ImageEnhance
from utils.logger import get_logger

logger = get_logger(__name__)

# rembg modülü opsiyonel import (hata durumunda fallback)
try:
    from rembg import remove, new_session
    _REMBG_SESSION = None
    REMBG_AVAILABLE = True
except Exception as ex:
    logger.warning(f"rembg yüklenemedi, fallback kullanılacak: {ex}")
    REMBG_AVAILABLE = False
    _REMBG_SESSION = None


def _parse_hex_rgb(hex_color: str, default: Tuple[int, int, int] = (0, 0, 0)) -> Tuple[int, int, int]:
    if not hex_color or not isinstance(hex_color, str):
        return default
    clean = hex_color.strip().lstrip("#")
    try:
        if len(clean) == 3:
            return (int(clean[0] * 2, 16), int(clean[1] * 2, 16), int(clean[2] * 2, 16))
        elif len(clean) >= 6:
            return (int(clean[0:2], 16), int(clean[2:4], 16), int(clean[4:6], 16))
    except ValueError:
        pass
    return default


class BackgroundRemoverService:
    """Yapay Zeka Destekli Arka Plan Kaldırma ve Photoshop Görsel Düzenleme Servisi."""

    _MEM_IMG_CACHE: Dict[str, bytes] = {}

    @classmethod
    def _get_cache_key(cls, op_name: str, image_path: str, params: Dict[str, Any]) -> str:
        """Görsel dosyasının içeriği/stat bilgisi ve işlem parametrelerinden SHA-256 anahtarı üretir."""
        abs_path = os.path.abspath(image_path)
        try:
            st = os.stat(abs_path)
            with open(abs_path, "rb") as f:
                head_bytes = f.read(8192)
            file_hash = hashlib.sha256(head_bytes + f":{st.st_size}:{st.st_mtime_ns}".encode("utf-8")).hexdigest()
        except Exception:
            file_hash = abs_path

        payload = {
            "op": op_name,
            "file": file_hash,
            "params": params,
        }
        return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode("utf-8")).hexdigest()

    @classmethod
    def _try_load_cached(cls, cache_key: str, output_path: str) -> Optional[str]:
        """Önbellekte varsa doğrudan hedef yola yazar ve döner."""
        os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
        if cache_key in cls._MEM_IMG_CACHE:
            with open(output_path, "wb") as f_out:
                f_out.write(cls._MEM_IMG_CACHE[cache_key])
            return output_path

        cache_dir = os.path.join(tempfile.gettempdir(), "otoedit_img_cache")
        os.makedirs(cache_dir, exist_ok=True)
        cache_file = os.path.join(cache_dir, f"{cache_key}.png")
        if os.path.isfile(cache_file) and os.path.getsize(cache_file) > 0:
            with open(cache_file, "rb") as f_in:
                data = f_in.read()
            cls._MEM_IMG_CACHE[cache_key] = data
            if os.path.abspath(cache_file) != os.path.abspath(output_path):
                with open(output_path, "wb") as f_out:
                    f_out.write(data)
            return output_path
        return None

    @classmethod
    def _save_to_cache(cls, cache_key: str, output_path: str) -> None:
        """Üretilen görseli bellek ve disk önbelleğine yazar."""
        try:
            if not os.path.isfile(output_path):
                return
            with open(output_path, "rb") as f_in:
                data = f_in.read()
            cls._MEM_IMG_CACHE[cache_key] = data
            cache_dir = os.path.join(tempfile.gettempdir(), "otoedit_img_cache")
            os.makedirs(cache_dir, exist_ok=True)
            cache_file = os.path.join(cache_dir, f"{cache_key}.png")
            if os.path.abspath(cache_file) != os.path.abspath(output_path):
                with open(cache_file, "wb") as f_out:
                    f_out.write(data)
        except Exception as ex:
            logger.debug(f"Görsel önbellek kayıt uyarısı: {ex}")

    _SESSIONS: Dict[str, Any] = {}

    @classmethod
    def _get_rembg_session(cls, profile: str = "portrait"):
        global _REMBG_SESSION
        if not REMBG_AVAILABLE:
            return None

        if profile in cls._SESSIONS and cls._SESSIONS[profile] is not None:
            return cls._SESSIONS[profile]

        # 2025/2026 SOTA açık kaynak yüksek detaylı portre zinciri:
        # 'isnet-general-use' (1024x1024 Dichotomous Image Segmentation) ~1.1 GB RAM ile saç ve parmak aralarını keskin ayırır;
        # BiRefNet ONNX sürümleri CPU'da >6 GB bellek çektiği için yalnızca REMBG_HEAVY_BIREFNET=1 açıkken etkinleşir.
        use_heavy = os.environ.get("REMBG_HEAVY_BIREFNET", "0") == "1"
        avail_mb = 4096
        try:
            if os.path.isfile("/proc/meminfo"):
                with open("/proc/meminfo", "r") as fm:
                    for line in fm:
                        if line.startswith("MemAvailable:"):
                            avail_mb = int(line.split()[1]) // 1024
                            break
        except Exception:
            pass

        if use_heavy and avail_mb >= 6500:
            candidates = ["birefnet-portrait", "isnet-general-use", "u2net_human_seg"]
        elif avail_mb >= 2100:
            candidates = ["isnet-general-use", "u2net_human_seg"]
        else:
            logger.info(f"[BG_REMOVE] Düşük boş sistem belleği ({avail_mb} MB) algılandı -> hafif insan portre modeli 'u2net_human_seg' seçildi.")
            candidates = ["u2net_human_seg", "isnet-general-use"]

        # 4 GB VRAM'li kartlarda OOM olmaması için güvenli ONNX sağlayıcı seçimi
        onnx_providers = ["CPUExecutionProvider"]
        try:
            import onnxruntime as ort
            avail = ort.get_available_providers()
            if "CUDAExecutionProvider" in avail and os.environ.get("REMBG_USE_CUDA", "0") == "1":
                onnx_providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
        except Exception:
            pass

        for model_name in candidates:
            try:
                logger.info(f"[BG_REMOVE] SOTA '{model_name}' modeli başlatılıyor (providers={onnx_providers})...")
                sess = new_session(model_name, providers=onnx_providers)
                cls._SESSIONS[profile] = sess
                _REMBG_SESSION = sess
                logger.info(f"[BG_REMOVE] '{model_name}' oturumu başarıyla hazırlandı.")
                return sess
            except Exception as e:
                logger.warning(f"[BG_REMOVE] '{model_name}' başlatılamadı, sıradaki SOTA model deneniyor: {e}")

        return _REMBG_SESSION

    @classmethod
    def _decontaminate_and_refine_alpha(cls, rgba_np: np.ndarray) -> np.ndarray:
        """
        1) Havada asılı kalan küçük arka plan lekelerini (connected components) temizler,
        2) Saç ve omuz kenarlarındaki mavi/gri stüdyo fonu renk sızıntısını (color spill / halo)
           iç piksellerin gerçek rengini kenara yayarak arındırır.
        """
        if rgba_np is None or rgba_np.ndim != 3 or rgba_np.shape[2] != 4:
            return rgba_np

        out = rgba_np.copy()
        alpha = out[:, :, 3]

        # 1. Kopuk küçük arka plan adacıklarını temizle (eller/parmaklar ana gövdeye veya >%1.2 alana sahip olduğu için korunur)
        bin_mask = (alpha > 18).astype(np.uint8)
        num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(bin_mask, connectivity=8)
        if num_labels > 2:
            areas = stats[1:, cv2.CC_STAT_AREA]
            total_fg = int(np.sum(areas))
            if total_fg > 0:
                keep_mask = np.zeros_like(bin_mask, dtype=bool)
                min_keep_area = max(120, int(total_fg * 0.012))
                max_area = int(np.max(areas))
                for lbl_idx in range(1, num_labels):
                    area = int(stats[lbl_idx, cv2.CC_STAT_AREA])
                    if area == max_area or area >= min_keep_area:
                        keep_mask |= (labels == lbl_idx)
                alpha = np.where(keep_mask, alpha, 0).astype(np.uint8)

        # 1B. Kıyafet / gövde içinde oluşan küçük kapalı delikleri (pinhole) doldur, dış kenarları koru
        h_img, w_img = alpha.shape
        total_fg_px = int(np.sum(alpha > 18))
        inv_mask = (alpha <= 18).astype(np.uint8)
        inv_num, inv_labels, inv_stats, _ = cv2.connectedComponentsWithStats(inv_mask, connectivity=8)
        max_hole_area = max(900, int(total_fg_px * 0.008))
        for h_idx in range(1, inv_num):
            hx = int(inv_stats[h_idx, cv2.CC_STAT_LEFT])
            hy = int(inv_stats[h_idx, cv2.CC_STAT_TOP])
            hw = int(inv_stats[h_idx, cv2.CC_STAT_WIDTH])
            hh = int(inv_stats[h_idx, cv2.CC_STAT_HEIGHT])
            harea = int(inv_stats[h_idx, cv2.CC_STAT_AREA])
            touches_border = hx <= 0 or hy <= 0 or (hx + hw) >= w_img or (hy + hh) >= h_img
            if not touches_border and harea < max_hole_area:
                alpha[inv_labels == h_idx] = 255

        # 2. Dış beyaz saç halosu temizliği (1px kenar kırpma + yumuşak anti-alias)
        alpha = np.where(alpha < 12, 0, alpha).astype(np.uint8)
        kernel_edge = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        eroded_solid = cv2.erode((alpha > 200).astype(np.uint8), kernel_edge, iterations=1)
        allowed_band = cv2.dilate(eroded_solid, kernel_edge, iterations=1)
        alpha = np.where(allowed_band > 0, alpha, 0).astype(np.uint8)
        soft_alpha = cv2.GaussianBlur(alpha, (3, 3), 0.55)
        alpha = np.where(alpha > 245, alpha, soft_alpha).astype(np.uint8)

        # 3. Güçlendirilmiş Foreground Color Decontamination (Saç kenarına gerçek iç saç/ten rengini taşı)
        rgb = out[:, :, :3].astype(np.float32)
        solid = (alpha >= 242).astype(np.uint8)
        edge_zone = (alpha > 0) & (alpha < 242)

        if np.any(solid) and np.any(edge_zone):
            kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
            propagated_rgb = rgb.copy()
            valid = solid.copy()

            for _ in range(6):
                dilated_rgb = cv2.dilate(propagated_rgb * valid[:, :, None], kernel)
                dilated_valid = cv2.dilate(valid, kernel)
                newly_filled = (valid == 0) & (dilated_valid > 0)
                if not np.any(newly_filled):
                    break
                propagated_rgb[newly_filled] = dilated_rgb[newly_filled]
                valid[newly_filled] = 1

            # Yarı saydam saç ve omuz kenarlarında arka plan rengini gerçek iç renkle %98 değiştir
            blend_w = np.clip((242.0 - alpha.astype(np.float32)) / 242.0, 0.0, 0.98)[:, :, None]
            has_prop = (valid > 0) & edge_zone
            rgb_blended = rgb * (1.0 - blend_w) + propagated_rgb * blend_w
            rgb = np.where(has_prop[:, :, None], rgb_blended, rgb)

        out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
        out[:, :, 3] = alpha
        return out

    @classmethod
    def _enhance_portrait_clarity(cls, rgba_np: np.ndarray) -> np.ndarray:
        """Video karesindeki sıkıştırma yumuşaklığını giderip stüdyo netliği (bilateral + unsharp + hafif CLAHE) ekler."""
        if rgba_np is None or rgba_np.ndim != 3 or rgba_np.shape[2] != 4:
            return rgba_np

        out = rgba_np.copy()
        rgb = out[:, :, :3]
        alpha = out[:, :, 3]
        fg_mask = (alpha > 15)[:, :, None]

        # 1. Cilt dostu gürültü azaltma + mikro keskinlik (Unsharp Mask)
        smooth = cv2.bilateralFilter(rgb, d=5, sigmaColor=20, sigmaSpace=20)
        base = cv2.addWeighted(rgb, 0.72, smooth, 0.28, 0)
        blurred = cv2.GaussianBlur(base, (0, 0), sigmaX=1.15)
        sharpened = cv2.addWeighted(base, 1.45, blurred, -0.45, 0)

        # 2. Yalnızca parlaklık (L) kanalında hafif lokal kontrast dengeleme
        lab = cv2.cvtColor(sharpened, cv2.COLOR_RGB2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=1.35, tileGridSize=(8, 8))
        l_clahe = clahe.apply(l_ch)
        l_mix = cv2.addWeighted(l_ch, 0.68, l_clahe, 0.32, 0)
        enhanced_rgb = cv2.cvtColor(cv2.merge((l_mix, a_ch, b_ch)), cv2.COLOR_LAB2RGB)

        out[:, :, :3] = np.where(fg_mask, enhanced_rgb, rgb)
        return out

    @classmethod
    def harmonize_portrait_to_background(
        cls,
        portrait_path: str,
        bg_path: str,
        output_path: str,
        rim_side: str = "left",
        rim_color_hex: Optional[str] = None,
        rim_strength: float = 0.55,
        color_match_strength: float = 0.45,
        ambient_wrap_strength: float = 0.35,
        bottom_fade_strength: float = 0.30,
    ) -> Tuple[str, int, int]:
        """
        Dekupe edilmiş portreyi arka plan sahnesinin ışık yönü, parlaklığı ve renk sıcaklığına
        uyarlar; yönlü kenar ışığı (rim light), ortam ışık sarması (light wrap) ve alt karartma uygular.
        """
        if not os.path.isfile(portrait_path):
            raise FileNotFoundError(f"Portre görseli bulunamadı: {portrait_path}")
        if not os.path.isfile(bg_path):
            raise FileNotFoundError(f"Arka plan görseli bulunamadı: {bg_path}")

        with Image.open(portrait_path) as p_im:
            p_rgba = np.array(p_im.convert("RGBA"))
        with Image.open(bg_path) as b_im:
            bg_rgb = np.array(b_im.convert("RGB"))

        h, w = p_rgba.shape[:2]
        rgb = p_rgba[:, :, :3].astype(np.float32)
        alpha_u8 = p_rgba[:, :, 3]
        alpha_f = alpha_u8.astype(np.float32) / 255.0
        fg_bool = alpha_u8 > 32

        if not np.any(fg_bool):
            os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
            Image.fromarray(p_rgba, mode="RGBA").save(output_path, format="PNG", optimize=True)
            return output_path, w, h

        # 1. Arka plan ışık ve palet analizi
        bg_small = cv2.resize(bg_rgb, (320, 180), interpolation=cv2.INTER_AREA)
        bg_lab = cv2.cvtColor(bg_small, cv2.COLOR_RGB2LAB).astype(np.float32)
        bg_luma = float(np.mean(bg_lab[:, :, 0])) * (100.0 / 255.0)
        bg_a_mean = float(np.mean(bg_lab[:, :, 1]))
        bg_b_mean = float(np.mean(bg_lab[:, :, 2]))

        side = (rim_side or "left").lower().strip()
        if rim_color_hex:
            rc = _parse_hex_rgb(rim_color_hex, default=(245, 196, 108))
            rim_rgb = np.array(rc, dtype=np.float32)
        else:
            half_w = bg_small.shape[1] // 2
            region = bg_small[:, :half_w] if side != "right" else bg_small[:, half_w:]
            hsv_reg = cv2.cvtColor(region, cv2.COLOR_RGB2HSV).astype(np.float32)
            # Doygun ve parlak vurgu piksellerini seç (kararmış siyahtan ziyade sahnenin ışık rengi)
            score_map = hsv_reg[:, :, 1] * 0.6 + hsv_reg[:, :, 2] * 0.8
            thresh = np.percentile(score_map, 85)
            bright_px = region[score_map >= thresh]
            if len(bright_px) > 0:
                med_rgb = np.median(bright_px, axis=0).astype(np.float32)
                # Çok koyu kalırsa sıcak stüdyo ışığına doğru dengele
                if np.max(med_rgb) < 90:
                    med_rgb = med_rgb * 0.5 + np.array([235.0, 185.0, 110.0], dtype=np.float32) * 0.5
                rim_rgb = np.clip(med_rgb * 1.25, 40.0, 255.0)
            else:
                rim_rgb = np.array([245.0, 196.0, 115.0], dtype=np.float32)

        # 2. Adaptif pozlama ve renk sıcaklığı eşitleme
        cm_strength = max(0.0, min(1.0, float(color_match_strength)))
        fg_u8 = np.clip(rgb, 0, 255).astype(np.uint8)
        fg_lab = cv2.cvtColor(fg_u8, cv2.COLOR_RGB2LAB).astype(np.float32)
        fg_luma = float(np.mean(fg_lab[:, :, 0][fg_bool])) * (100.0 / 255.0)
        fg_a_mean = float(np.mean(fg_lab[:, :, 1][fg_bool]))
        fg_b_mean = float(np.mean(fg_lab[:, :, 2][fg_bool]))

        # Canlı ten rengi korunurken karanlık arka planda parlayan "sticker" etkisini gider:
        # Adaptif gamma + yumuşak vurgu kıstırması ve palet sıcaklığı eşitleme
        if bg_luma < 52.0 and fg_luma > bg_luma + 8.0:
            ratio = min(1.0, (fg_luma - bg_luma) / 55.0)
            rgb_norm = np.clip(rgb / 255.0, 0.0, 1.0)
            gamma = 1.0 + 0.35 * cm_strength * ratio
            gain = 1.0 - 0.18 * cm_strength * ratio
            curved = np.power(rgb_norm, gamma) * gain
            rgb = np.clip(curved * 255.0, 0.0, 255.0).astype(np.float32)

        # Doğal sıcaklığı/canlılığı koru + karanlık/soğuk ortama göre palet ısısını eşitle
        hsv_fg = cv2.cvtColor(np.clip(rgb, 0, 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
        sat_mult = 1.0 + (0.04 if bg_luma < 40.0 else 0.08) * cm_strength
        hsv_fg[:, :, 1] = np.clip(hsv_fg[:, :, 1] * sat_mult, 0.0, 255.0)
        rgb = cv2.cvtColor(hsv_fg.astype(np.uint8), cv2.COLOR_HSV2RGB).astype(np.float32)

        fg_lab = cv2.cvtColor(np.clip(rgb, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
        shift_a = np.clip((bg_a_mean - fg_a_mean) * cm_strength * 0.34, -9.0, 9.0)
        shift_b = np.clip((bg_b_mean - fg_b_mean) * cm_strength * 0.42, -14.0, 14.0)
        fg_lab[:, :, 1] = np.clip(fg_lab[:, :, 1] + shift_a, 0.0, 255.0)
        fg_lab[:, :, 2] = np.clip(fg_lab[:, :, 2] + shift_b, 0.0, 255.0)
        rgb = cv2.cvtColor(fg_lab.astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)

        # Yumuşak yarı-saydam saç/omuz kenarlarını (alpha < 230) arka plan tonuna çekerek halo etkisini sil
        semi_edge = np.clip((230.0 - alpha_u8.astype(np.float32)) / 230.0, 0.0, 1.0) * (alpha_u8 > 5).astype(np.float32)
        if np.any(semi_edge > 0.01):
            bg_fit_defringe = cv2.resize(bg_rgb, (w, h), interpolation=cv2.INTER_LINEAR).astype(np.float32)
            defringe_w = (semi_edge * (0.45 * cm_strength + 0.15))[:, :, None]
            rgb = rgb * (1.0 - defringe_w) + bg_fit_defringe * defringe_w

        # 3. Yönlü kenar ışığı (Directional Rim Light) + 4. Ortam Işık Sarması (Ambient Light Wrap)
        solid_mask = (alpha_u8 > 128).astype(np.uint8)
        dist_in = cv2.distanceTransform(solid_mask, cv2.DIST_L2, 5).astype(np.float32)
        soft_a = cv2.GaussianBlur(alpha_f, (15, 15), 4.0)
        gx = cv2.Sobel(soft_a, cv2.CV_32F, 1, 0, ksize=5)
        gy = cv2.Sobel(soft_a, cv2.CV_32F, 0, 1, ksize=5)
        grad_mag = np.sqrt(gx * gx + gy * gy) + 1e-6
        nx = gx / grad_mag
        ny = gy / grad_mag

        rim_width = max(5.0, w * 0.018)
        edge_falloff = np.exp(-dist_in / rim_width) * (dist_in > 0.0).astype(np.float32)

        if side == "right":
            dir_weight = np.clip(-nx * 0.85 - ny * 0.25 + 0.15, 0.0, 1.0)
        elif side == "both":
            dir_weight = np.clip(np.abs(nx) * 0.8 + np.maximum(0.0, -ny) * 0.3, 0.0, 1.0)
        else:
            dir_weight = np.clip(nx * 0.88 + np.maximum(0.0, -ny) * 0.35 + 0.12, 0.0, 1.0)

        r_str = max(0.0, min(1.0, float(rim_strength)))
        if r_str > 0.01:
            rim_mask = (edge_falloff * dir_weight * alpha_f * (r_str * 0.55))[:, :, None]
            rim_layer = rim_rgb[None, None, :]
            screened = 255.0 - ((255.0 - rgb) * (255.0 - rim_layer) / 255.0)
            rgb = rgb * (1.0 - rim_mask) + screened * rim_mask

        wrap_str = max(0.0, min(1.0, float(ambient_wrap_strength)))
        if wrap_str > 0.01:
            bg_fit = cv2.resize(bg_rgb, (w, h), interpolation=cv2.INTER_LINEAR).astype(np.float32)
            k_blur = max(15, (min(w, h) // 24) | 1)
            bg_blurred = cv2.GaussianBlur(bg_fit, (k_blur, k_blur), 0)
            wrap_band = np.exp(-dist_in / max(3.5, w * 0.009)) * alpha_f * (wrap_str * 0.28)
            wrap_w = wrap_band[:, :, None]
            rgb = rgb * (1.0 - wrap_w) + bg_blurred * wrap_w

        # 5. Alt gövde zemin gölgesi (kapak altına doğal oturtma)
        bf_str = max(0.0, min(1.0, float(bottom_fade_strength)))
        if bf_str > 0.01:
            y_idx = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
            bottom_ramp = np.clip((y_idx - 0.80) / 0.20, 0.0, 1.0)
            darken = 1.0 - (bottom_ramp * (0.38 * bf_str))
            rgb = rgb * darken[:, :, None]

        out = p_rgba.copy()
        out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
        os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
        Image.fromarray(out, mode="RGBA").save(output_path, format="PNG", optimize=True)
        logger.info(f"[BG_REMOVE:HARMONIZE] Portre arka planla uyumlandı ({w}x{h}, rim={side}, str={r_str:.2f}) -> {output_path}")
        return output_path, w, h

    @classmethod
    def remove_portrait_studio(
        cls,
        image_path: str,
        output_path: Optional[str] = None,
        auto_crop: bool = True,
        use_nanobanana_enhance: bool = False,
        proxy_url: Optional[str] = None,
        proxy_key: Optional[str] = None,
    ) -> Tuple[str, int, int]:
        """
        YouTube Kapak Stüdyosu için SOTA açık kaynak BiRefNet-Portrait + kenar renk arındırma
        (opsiyonel Nano Banana 2 stüdyo ışık iyileştirmesi ile) yüksek kaliteli şeffaf PNG üretir.
        Dönüş: (output_path, width, height)
        """
        if not os.path.isfile(image_path):
            raise FileNotFoundError(f"Görsel bulunamadı: {image_path}")

        if not output_path:
            dir_name = os.path.dirname(image_path)
            base_name = os.path.splitext(os.path.basename(image_path))[0]
            output_path = os.path.join(dir_name, f"{base_name}_studio_cutout.png")

        cache_key = cls._get_cache_key(
            "remove_portrait_studio_v5",
            image_path,
            {"crop": auto_crop, "nanobanana": use_nanobanana_enhance},
        )
        cached = cls._try_load_cached(cache_key, output_path)
        if cached and os.path.isfile(cached):
            with Image.open(cached) as im_c:
                return cached, im_c.width, im_c.height

        working_input_path = image_path
        temp_nb_path = None

        # Opsiyonel: Nano Banana 2 (gemini-3.1-flash-image) ile portre stüdyo ışığı + düz beyaz arka plan hazırlığı
        if use_nanobanana_enhance and proxy_url and proxy_key:
            try:
                temp_nb_path = cls._enhance_portrait_via_nanobanana(image_path, proxy_url, proxy_key)
                if temp_nb_path and os.path.isfile(temp_nb_path):
                    working_input_path = temp_nb_path
            except Exception as nb_err:
                logger.warning(f"[BG_REMOVE:NANOBANANA] AI ışık iyileştirme atlandı, doğrudan BiRefNet uygulanıyor: {nb_err}")

        try:
            rgba_img: Optional[Image.Image] = None
            if REMBG_AVAILABLE:
                session = cls._get_rembg_session(profile="portrait")
                with Image.open(working_input_path) as src_pil:
                    src_rgb = src_pil.convert("RGB")
                    # Yüksek çözünürlüğü koru (maks 1920px kenar)
                    if max(src_rgb.width, src_rgb.height) > 1920:
                        src_rgb.thumbnail((1920, 1920), Image.Resampling.LANCZOS)

                    cut_pil = remove(
                        src_rgb,
                        session=session,
                        post_process_mask=True,
                    )
                    rgba_np = np.array(cut_pil.convert("RGBA"))
                    refined_np = cls._decontaminate_and_refine_alpha(rgba_np)
                    refined_np = cls._enhance_portrait_clarity(refined_np)
                    rgba_img = Image.fromarray(refined_np, mode="RGBA")

            if rgba_img is None:
                fb_path = cls._fallback_grabcut_remove(working_input_path, output_path)
                rgba_img = Image.open(fb_path).convert("RGBA")

            if auto_crop:
                alpha_ch = np.array(rgba_img)[:, :, 3]
                ys, xs = np.where(alpha_ch > 15)
                if len(xs) > 20 and len(ys) > 20:
                    pad_x = 12
                    pad_top = 12
                    x0 = max(0, int(xs.min()) - pad_x)
                    x1 = min(rgba_img.width, int(xs.max()) + pad_x)
                    y0 = max(0, int(ys.min()) - pad_top)
                    # Alt sınırı konuşmacının gövdesinin bittiği noktaya sıfır kes ki kapak alt çerçevesine tam otursun
                    y1 = min(rgba_img.height, int(ys.max()) + 2)
                    rgba_img = rgba_img.crop((x0, y0, x1, y1))

            os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
            rgba_img.save(output_path, format="PNG", optimize=True)
            cls._save_to_cache(cache_key, output_path)
            logger.info(f"[BG_REMOVE:STUDIO] BiRefNet-Portrait stüdyo dekupesi üretildi ({rgba_img.width}x{rgba_img.height}): {output_path}")
            return output_path, rgba_img.width, rgba_img.height
        finally:
            if temp_nb_path and os.path.isfile(temp_nb_path):
                try:
                    os.remove(temp_nb_path)
                except Exception:
                    pass

    @classmethod
    def _enhance_portrait_via_nanobanana(cls, image_path: str, proxy_url: str, proxy_key: str) -> Optional[str]:
        """Yerel Antigravity Proxy üzerindeki gemini-3.1-flash-image (Nano Banana 2) ile stüdyo portre iyileştirmesi."""
        import base64
        import urllib.request

        with open(image_path, "rb") as f:
            b64_in = base64.b64encode(f.read()).decode("ascii")

        base_root = proxy_url.rstrip("/")
        if base_root.endswith("/v1"):
            base_root = base_root[:-3]

        endpoint = f"{base_root}/v1beta/models/gemini-3.1-flash-image:generateContent?key={proxy_key}"
        prompt_text = (
            "Keep this exact person's face, identity, glasses/hair, clothing, and hand pose 100% identical. "
            "Remove harsh webcam glare and blown highlights on skin and shirt; re-render with crisp 85mm DSLR editorial documentary portrait sharpness, "
            "rich natural skin tones, balanced soft studio key light from the left and gentle shadow falloff on the right, "
            "cleanly isolated on a pure flat solid white background (#FFFFFF) with zero artifacts."
        )
        body = json.dumps({
            "contents": [{
                "role": "user",
                "parts": [
                    {"inlineData": {"mimeType": "image/jpeg", "data": b64_in}},
                    {"text": prompt_text}
                ]
            }],
            "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]}
        }).encode("utf-8")

        req = urllib.request.Request(
            endpoint,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=35) as resp:
            resp_data = json.loads(resp.read().decode("utf-8"))

        parts = resp_data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        for p in parts:
            inline = p.get("inlineData")
            if inline and inline.get("data"):
                out_bytes = base64.b64decode(inline["data"])
                fd, tmp_path = tempfile.mkstemp(suffix=".jpg", prefix="nb_studio_")
                os.close(fd)
                with open(tmp_path, "wb") as f_out:
                    f_out.write(out_bytes)
                return tmp_path
        return None

    @classmethod
    def remove_background(
        cls,
        image_path: str,
        output_path: Optional[str] = None
    ) -> str:
        """
        Görselin arka planını AI ile şeffaf (transparent PNG) yapar.
        rembg (u2net) kullanılır, hata durumunda OpenCV GrabCut fallback çalışır.
        """
        if not os.path.isfile(image_path):
            raise FileNotFoundError(f"Görsel bulunamadı: {image_path}")

        if not output_path:
            dir_name = os.path.dirname(image_path)
            base_name = os.path.splitext(os.path.basename(image_path))[0]
            output_path = os.path.join(dir_name, f"{base_name}_nobg.png")

        cache_key = cls._get_cache_key("remove_background_birefnet_v2", image_path, {})
        cached = cls._try_load_cached(cache_key, output_path)
        if cached:
            return cached

        if REMBG_AVAILABLE:
            try:
                session = cls._get_rembg_session(profile="portrait")
                with Image.open(image_path) as src_pil:
                    src_rgb = src_pil.convert("RGB")
                    cut_pil = remove(src_rgb, session=session, post_process_mask=True) if session else remove(src_rgb)
                    refined_np = cls._decontaminate_and_refine_alpha(np.array(cut_pil.convert("RGBA")))
                    Image.fromarray(refined_np, mode="RGBA").save(output_path, format="PNG")

                cls._save_to_cache(cache_key, output_path)
                logger.info(f"[BG_REMOVE:AI] BiRefNet ile başarıyla arka plan kaldırıldı: {output_path}")
                return output_path
            except Exception as ex:
                logger.error(f"[BG_REMOVE:AI_FAIL] rembg başarısız oldu, OpenCV fallback'e geçiliyor: {ex}")

        res_path = cls._fallback_grabcut_remove(image_path, output_path)
        cls._save_to_cache(cache_key, res_path)
        return res_path

    @classmethod
    def _fallback_grabcut_remove(cls, image_path: str, output_path: str) -> str:
        """OpenCV GrabCut ile merkez odaklı arka plan temizleme fallback'i."""
        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Görsel OpenCV ile okunamadı: {image_path}")

        h, w = img.shape[:2]
        mask = np.zeros(img.shape[:2], np.uint8)
        bgd_model = np.zeros((1, 65), np.float64)
        fgd_model = np.zeros((1, 65), np.float64)

        rect = (max(1, int(w * 0.08)), max(1, int(h * 0.08)), max(2, int(w * 0.84)), max(2, int(h * 0.84)))
        try:
            cv2.grabCut(img, mask, rect, bgd_model, fgd_model, 4, cv2.GC_INIT_WITH_RECT)
            mask2 = np.where((mask == 2) | (mask == 0), 0, 1).astype("uint8")
        except Exception:
            mask2 = np.ones(img.shape[:2], dtype=np.uint8)

        img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        alpha = (mask2 * 255).astype(np.uint8)
        alpha = cv2.GaussianBlur(alpha, (5, 5), 0)

        rgba = np.dstack((img_rgb, alpha))
        pil_img = Image.fromarray(rgba)
        pil_img.save(output_path, "PNG")
        logger.info(f"[BG_REMOVE:FALLBACK] OpenCV GrabCut ile arka plan kaldırıldı: {output_path}")
        return output_path

    @classmethod
    def add_sticker_outline(
        cls,
        image_path: str,
        output_path: Optional[str] = None,
        outline_width: int = 8,
        outline_color_hex: str = "#FFFFFF",
        border_width: Optional[int] = None,
        border_color: Optional[str] = None,
        shadow: bool = True,
        **kwargs
    ) -> str:
        """
        Şeffaf PNG görselin etrafına CapCut / Canva tarzı beyaz çıkartma (sticker) konturu ve gölgesi ekler.
        """
        if border_width is not None:
            outline_width = border_width
        if border_color is not None:
            outline_color_hex = border_color
        outline_width = max(1, int(outline_width))

        if not output_path:
            dir_name = os.path.dirname(image_path)
            base_name = os.path.splitext(os.path.basename(image_path))[0]
            output_path = os.path.join(dir_name, f"{base_name}_sticker.png")

        cache_key = cls._get_cache_key(
            "add_sticker_outline",
            image_path,
            {"w": outline_width, "col": outline_color_hex, "shadow": bool(shadow)},
        )
        cached = cls._try_load_cached(cache_key, output_path)
        if cached:
            return cached

        src = Image.open(image_path).convert("RGBA")

        pad = outline_width * 3 + 20
        padded = Image.new("RGBA", (src.width + pad * 2, src.height + pad * 2), (0, 0, 0, 0))
        padded.paste(src, (pad, pad), src)

        alpha = np.array(padded.split()[3])
        r, g, b = _parse_hex_rgb(outline_color_hex, default=(255, 255, 255))

        kernel_size = outline_width * 2 + 1
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
        dilated_alpha = cv2.dilate(alpha, kernel, iterations=1)
        dilated_alpha = cv2.GaussianBlur(dilated_alpha, (3, 3), 0)

        outline_layer = Image.new("RGBA", padded.size, (r, g, b, 0))
        outline_layer.putalpha(Image.fromarray(dilated_alpha))

        result = Image.new("RGBA", padded.size, (0, 0, 0, 0))

        if shadow:
            shadow_alpha = cv2.dilate(alpha, kernel, iterations=1)
            shadow_img = Image.new("RGBA", padded.size, (0, 0, 0, 120))
            shadow_img.putalpha(Image.fromarray(shadow_alpha))
            shadow_img = shadow_img.filter(ImageFilter.GaussianBlur(max(1.0, outline_width * 0.8)))
            result.alpha_composite(shadow_img, (0, int(outline_width * 0.4)))

        result.alpha_composite(outline_layer)
        result.alpha_composite(padded)

        bbox = result.getbbox()
        if bbox:
            result = result.crop(bbox)

        result.save(output_path, "PNG")
        cls._save_to_cache(cache_key, output_path)
        logger.info(f"[STICKER] Sticker konturu oluşturuldu: {output_path}")
        return output_path

    @classmethod
    def apply_chroma_key(
        cls,
        image_path: str,
        output_path: Optional[str] = None,
        key_color_hex: str = "#00FF00",
        similarity: float = 0.35,
        smoothness: float = 0.1
    ) -> str:
        """
        Belirtilen renk tonunu (yeşil ekran / chroma key) görselden şeffaflaştırır.
        """
        if not output_path:
            dir_name = os.path.dirname(image_path)
            base_name = os.path.splitext(os.path.basename(image_path))[0]
            output_path = os.path.join(dir_name, f"{base_name}_chroma.png")

        cache_key = cls._get_cache_key(
            "apply_chroma_key",
            image_path,
            {"color": key_color_hex, "sim": round(float(similarity), 3), "smooth": round(float(smoothness), 3)},
        )
        cached = cls._try_load_cached(cache_key, output_path)
        if cached:
            return cached

        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Görsel açılamadı: {image_path}")

        kr, kg, kb = _parse_hex_rgb(key_color_hex, default=(0, 255, 0))
        key_bgr = np.array([kb, kg, kr], dtype=np.uint8)

        img_lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
        key_lab = cv2.cvtColor(np.uint8([[key_bgr]]), cv2.COLOR_BGR2LAB)[0][0]

        diff = np.linalg.norm(img_lab.astype(np.float32) - key_lab.astype(np.float32), axis=2)
        max_dist = 255.0

        threshold = float(similarity) * max_dist
        softness = max(1.0, float(smoothness) * max_dist)

        alpha = np.clip((diff - threshold) / softness, 0.0, 1.0) * 255.0
        alpha = alpha.astype(np.uint8)

        img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        rgba = np.dstack((img_rgb, alpha))
        pil_img = Image.fromarray(rgba)
        pil_img.save(output_path, "PNG")
        cls._save_to_cache(cache_key, output_path)
        logger.info(f"[CHROMA_KEY] Chroma key uygulandı: {key_color_hex} -> {output_path}")
        return output_path

    @classmethod
    def apply_shape_mask(
        cls,
        image_path: str,
        output_path: Optional[str] = None,
        shape: str = "circle",
        corner_radius: int = 32,
        feather: int = 0,
        **kwargs
    ) -> str:
        """
        Görseli dairesel avatar, yuvarlatılmış kart, yıldız, kalp, altıgen veya elmas
        maskesi haline getirir; opsiyonel feather (kenar yumuşatma) uygular.
        Desteklenen şekiller: "circle", "rounded", "star", "heart", "hexagon", "diamond".
        """
        shape_clean = (shape or "circle").lower().strip()
        feather = int(kwargs.get("maskFeather") if kwargs.get("maskFeather") is not None else feather)

        if not output_path:
            dir_name = os.path.dirname(image_path)
            base_name = os.path.splitext(os.path.basename(image_path))[0]
            output_path = os.path.join(dir_name, f"{base_name}_{shape_clean}.png")

        cache_key = cls._get_cache_key(
            "apply_shape_mask",
            image_path,
            {"shape": shape_clean, "radius": int(corner_radius), "feather": int(feather)},
        )
        cached = cls._try_load_cached(cache_key, output_path)
        if cached:
            return cached

        src = Image.open(image_path).convert("RGBA")
        w, h = src.size

        # 4x süper-örnekleme ile kusursuz antialiased kenar maskesi
        scale = 4
        mw, mh = w * scale, h * scale
        cx, cy = mw / 2.0, mh / 2.0
        min_dim = min(mw, mh)

        mask = Image.new("L", (mw, mh), 0)
        draw = ImageDraw.Draw(mask)

        if shape_clean == "circle":
            left = (mw - min_dim) // 2
            top = (mh - min_dim) // 2
            draw.ellipse((left, top, left + min_dim, top + min_dim), fill=255)

        elif shape_clean == "rounded":
            draw.rounded_rectangle((0, 0, mw, mh), radius=max(1, int(corner_radius) * scale), fill=255)

        elif shape_clean == "diamond":
            pts = [(cx, 0), (mw, cy), (cx, mh), (0, cy)]
            draw.polygon(pts, fill=255)

        elif shape_clean == "hexagon":
            r = min_dim * 0.48
            pts = [
                (
                    cx + r * math.cos(math.radians(60 * i - 30)),
                    cy + r * math.sin(math.radians(60 * i - 30)),
                )
                for i in range(6)
            ]
            draw.polygon(pts, fill=255)

        elif shape_clean == "star":
            outer_r = min_dim * 0.48
            inner_r = outer_r * 0.40
            pts = []
            for i in range(10):
                r = outer_r if i % 2 == 0 else inner_r
                ang = math.radians(i * 36 - 90)
                pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
            draw.polygon(pts, fill=255)

        elif shape_clean == "heart":
            pts = []
            scale_h = (min_dim * 0.45) / 16.0
            for i in range(120):
                t = (2.0 * math.pi * i) / 120.0
                hx = 16.0 * (math.sin(t) ** 3)
                hy = -(
                    13.0 * math.cos(t)
                    - 5.0 * math.cos(2.0 * t)
                    - 2.0 * math.cos(3.0 * t)
                    - math.cos(4.0 * t)
                )
                pts.append((cx + hx * scale_h, cy + (hy + 2.0) * scale_h))
            draw.polygon(pts, fill=255)

        else:
            draw.rectangle((0, 0, mw, mh), fill=255)

        mask = mask.resize((w, h), Image.Resampling.LANCZOS)
        if feather > 0:
            mask = mask.filter(ImageFilter.GaussianBlur(radius=float(feather)))

        orig_alpha = src.split()[3]
        mask_np = np.array(mask, dtype=np.float32) / 255.0
        orig_np = np.array(orig_alpha, dtype=np.float32) / 255.0
        combined_alpha = Image.fromarray(np.clip(mask_np * orig_np * 255.0, 0, 255).astype(np.uint8))

        src.putalpha(combined_alpha)
        src.save(output_path, "PNG")
        cls._save_to_cache(cache_key, output_path)
        logger.info(f"[SHAPE_MASK] Şekil maskesi uygulandı: {shape_clean} (feather={feather}) -> {output_path}")
        return output_path

    @classmethod
    def apply_photoshop_adjustments(
        cls,
        image_path: str,
        output_path: Optional[str] = None,
        brightness: float = 0.0,
        contrast: float = 0.0,
        saturation: float = 0.0,
        warmth: float = 0.0,
        hue: float = 0.0,
        blur: float = 0.0,
        sharpen: float = 0.0,
        opacity: float = 100.0,
        flip_h: bool = False,
        flip_v: bool = False,
        drop_shadow: bool = False,
        shadow_color: str = "#000000",
        shadow_blur: int = 10,
        **kwargs
    ) -> str:
        """
        Görsel katmanına Photoshop düzeyinde renk, ışık, keskinlik, bulanıklık,
        aynalama (flip), opaklık ve derinlik gölgesi (drop shadow) ayarlarını uygular.
        """
        if not os.path.isfile(image_path):
            raise FileNotFoundError(f"Görsel bulunamadı: {image_path}")

        flip_h = bool(kwargs.get("flipH") if kwargs.get("flipH") is not None else flip_h)
        flip_v = bool(kwargs.get("flipV") if kwargs.get("flipV") is not None else flip_v)
        drop_shadow = bool(kwargs.get("dropShadow") if kwargs.get("dropShadow") is not None else drop_shadow)
        shadow_color = kwargs.get("shadowColor") or shadow_color or "#000000"
        shadow_blur = int(float(kwargs.get("shadowBlur") if kwargs.get("shadowBlur") is not None else shadow_blur))

        if not output_path:
            dir_name = os.path.dirname(image_path)
            base_name = os.path.splitext(os.path.basename(image_path))[0]
            output_path = os.path.join(dir_name, f"{base_name}_ps.png")

        params_sig = {
            "brightness": round(float(brightness), 2),
            "contrast": round(float(contrast), 2),
            "saturation": round(float(saturation), 2),
            "warmth": round(float(warmth), 2),
            "hue": round(float(hue), 2),
            "blur": round(float(blur), 2),
            "sharpen": round(float(sharpen), 2),
            "opacity": round(float(opacity), 2),
            "flip_h": flip_h,
            "flip_v": flip_v,
            "drop_shadow": drop_shadow,
            "shadow_color": shadow_color,
            "shadow_blur": shadow_blur,
        }
        cache_key = cls._get_cache_key("apply_photoshop_adjustments", image_path, params_sig)
        cached = cls._try_load_cached(cache_key, output_path)
        if cached:
            return cached

        img = Image.open(image_path).convert("RGBA")

        # 1. Yatay / Dikey Çevirme (Flip H / V)
        if flip_h:
            img = ImageOps.mirror(img)
        if flip_v:
            img = ImageOps.flip(img)

        r_ch, g_ch, b_ch, a_ch = img.split()
        rgb_img = Image.merge("RGB", (r_ch, g_ch, b_ch))

        # 2. Parlaklık (Brightness: -100 .. +100)
        if abs(float(brightness)) > 0.1:
            factor = max(0.05, 1.0 + (float(brightness) / 100.0))
            rgb_img = ImageEnhance.Brightness(rgb_img).enhance(factor)

        # 3. Kontrast (Contrast: -100 .. +100)
        if abs(float(contrast)) > 0.1:
            factor = max(0.05, 1.0 + (float(contrast) / 100.0))
            rgb_img = ImageEnhance.Contrast(rgb_img).enhance(factor)

        # 4. Doygunluk (Saturation: -100 .. +100)
        if abs(float(saturation)) > 0.1:
            factor = max(0.0, 1.0 + (float(saturation) / 100.0))
            rgb_img = ImageEnhance.Color(rgb_img).enhance(factor)

        # 5. Keskinleştirme (Sharpen: 0 .. 100)
        if float(sharpen) > 0.1:
            factor = 1.0 + (float(sharpen) / 25.0)
            rgb_img = ImageEnhance.Sharpness(rgb_img).enhance(factor)

        # 6. Sıcaklık (Warmth: -100 .. +100) ve Ton (Hue: -180 .. +180)
        if abs(float(warmth)) > 0.1 or abs(float(hue)) > 0.1:
            rgb_np = np.array(rgb_img, dtype=np.float32)
            if abs(float(warmth)) > 0.1:
                shift = float(warmth) * 0.65
                rgb_np[:, :, 0] = np.clip(rgb_np[:, :, 0] + shift, 0, 255)
                rgb_np[:, :, 2] = np.clip(rgb_np[:, :, 2] - shift, 0, 255)

            rgb_u8 = rgb_np.astype(np.uint8)
            if abs(float(hue)) > 0.1:
                hsv = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2HSV).astype(np.int32)
                hsv[:, :, 0] = (hsv[:, :, 0] + int(round(float(hue) / 2.0))) % 180
                rgb_u8 = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)

            rgb_img = Image.fromarray(rgb_u8, "RGB")

        # 7. Bulanıklık (Gaussian Blur: 0 .. 100)
        if float(blur) > 0.1:
            rgb_img = rgb_img.filter(ImageFilter.GaussianBlur(radius=float(blur) * 0.5))

        # 8. Opaklık (Opacity: 0 .. 100)
        if float(opacity) < 99.9:
            op_scale = max(0.0, min(1.0, float(opacity) / 100.0))
            a_np = (np.array(a_ch, dtype=np.float32) * op_scale).astype(np.uint8)
            a_ch = Image.fromarray(a_np)

        r_new, g_new, b_new = rgb_img.split()
        result = Image.merge("RGBA", (r_new, g_new, b_new, a_ch))

        # 9. Katman Gölgesi (Drop Shadow)
        if drop_shadow:
            s_blur = max(1, int(shadow_blur))
            pad = s_blur * 2 + 12
            padded = Image.new("RGBA", (result.width + pad * 2, result.height + pad * 2), (0, 0, 0, 0))
            sr, sg, sb = _parse_hex_rgb(shadow_color, default=(0, 0, 0))
            sh_layer = Image.new("RGBA", padded.size, (sr, sg, sb, 0))

            alpha_padded = Image.new("L", padded.size, 0)
            alpha_padded.paste(a_ch, (pad + int(s_blur * 0.35), pad + int(s_blur * 0.45)))
            alpha_blurred = alpha_padded.filter(ImageFilter.GaussianBlur(radius=float(s_blur)))
            sh_alpha = (np.array(alpha_blurred, dtype=np.float32) * 0.72).astype(np.uint8)
            sh_layer.putalpha(Image.fromarray(sh_alpha))

            padded = Image.alpha_composite(padded, sh_layer)
            padded.alpha_composite(result, (pad, pad))
            result = padded

        result.save(output_path, "PNG")
        cls._save_to_cache(cache_key, output_path)
        logger.info(f"[PS_ADJUST] Photoshop katman ayarları uygulandı: {output_path}")
        return output_path

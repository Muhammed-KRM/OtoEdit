"""
video_merger.py — OtoEdit Proje Başlangıcı Çoklu Video Parçası Birleştirme Motoru.

Kullanıcının proje başlangıcında yükleyip sıraladığı 2+ video parçasını denetler:
1. Tüm parçaların kodek, profil, çözünürlük, SAR, FPS, rotasyon/displaymatrix,
   renk uzayı (SDR/HDR) ve ses akışı %100 eşleşiyorsa saniyeler içinde kayıpsız
   FFmpeg concat stream-copy (`-c copy -fflags +genpts -movflags +faststart`) uygular.
2. Herhangi bir uyuşmazlık varsa bellek şişirmeden parçaları tek tek hedef tuvale
   (VideoFormati / 1. parça boyutları) ve 48kHz stereo PCM sese normalize edip ara `.mkv`
   dosyalarına çevirir, ardından canlı SignalR ilerlemesiyle kanonik MP4 üretir.
"""
from dataclasses import dataclass
import json
import os
import subprocess
import tempfile
import shutil
from typing import Callable, List, Optional, Tuple

from utils.constants import VideoFormat
from utils.logger import get_logger

logger = get_logger(__name__)


@dataclass(frozen=True)
class PartSpec:
    path: str
    codec: str = ""
    profile: str = ""
    pix_fmt: str = ""
    width: int = 0
    height: int = 0
    sar: str = "1:1"
    rotation: int = 0
    color_transfer: str = ""
    fps: float = 30.0
    duration: float = 0.0
    has_audio: bool = False
    audio_codec: str = ""
    audio_sample_rate: int = 0
    audio_channels: int = 0


class VideoMerger:
    """Proje başlangıcındaki çoklu video parçalarını birleştirir."""

    @staticmethod
    def probe_part(video_path: str) -> PartSpec:
        """Bir video parçasının akış özelliklerini ffprobe ile okur."""
        res = subprocess.run(
            ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", video_path],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if res.returncode != 0:
            raise RuntimeError(f"ffprobe hatası ({video_path}): {res.stderr[-300:]}")

        data = json.loads(res.stdout or "{}")
        streams = data.get("streams", []) or []
        fmt = data.get("format", {}) or {}
        dur = 0.0
        try:
            dur = float(fmt.get("duration") or 0.0)
        except Exception:
            dur = 0.0

        v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
        if not v_stream:
            raise RuntimeError(f"Video akışı bulunamadı: {video_path}")
        a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

        w = int(v_stream.get("width") or 0)
        h = int(v_stream.get("height") or 0)
        sar = str(v_stream.get("sample_aspect_ratio") or "1:1")
        if sar in ("0:1", "N/A", ""):
            sar = "1:1"

        rotation = 0
        tags = v_stream.get("tags") or {}
        if "rotate" in tags:
            try:
                rotation = int(float(tags["rotate"])) % 360
            except Exception:
                rotation = 0
        for sd in v_stream.get("side_data_list") or []:
            if "rotation" in sd:
                try:
                    rotation = int(float(sd["rotation"])) % 360
                except Exception:
                    pass

        fps = 30.0
        rate_str = v_stream.get("r_frame_rate") or v_stream.get("avg_frame_rate") or "30/1"
        if "/" in str(rate_str):
            num, den = str(rate_str).split("/", 1)
            try:
                if float(den or 1) > 0:
                    fps = round(float(num) / float(den), 3)
            except Exception:
                fps = 30.0

        if dur <= 0.0:
            try:
                dur = float(v_stream.get("duration") or 0.0)
            except Exception:
                dur = 0.0

        return PartSpec(
            path=video_path,
            codec=str(v_stream.get("codec_name") or "").lower(),
            profile=str(v_stream.get("profile") or "").lower(),
            pix_fmt=str(v_stream.get("pix_fmt") or "").lower(),
            width=w,
            height=h,
            sar=sar,
            rotation=rotation,
            color_transfer=str(v_stream.get("color_transfer") or "").lower(),
            fps=fps,
            duration=max(0.0, dur),
            has_audio=a_stream is not None,
            audio_codec=str(a_stream.get("codec_name") or "").lower() if a_stream else "",
            audio_sample_rate=int(a_stream.get("sample_rate") or 0) if a_stream else 0,
            audio_channels=int(a_stream.get("channels") or 0) if a_stream else 0,
        )

    @staticmethod
    def can_stream_copy(specs: List[PartSpec]) -> bool:
        """Yalnızca tüm teknik özellikler %100 eşleşiyorsa kayıpsız concat stream-copy izni verir."""
        if not specs or len(specs) < 2:
            return False

        ref = specs[0]
        if ref.codec not in ("h264", "hevc"):
            return False
        if ref.pix_fmt != "yuv420p":
            return False
        hdr_transfers = {"smpte2084", "arib-std-b67"}
        if ref.color_transfer in hdr_transfers:
            return False
        if ref.width <= 0 or ref.height <= 0:
            return False

        for s in specs[1:]:
            if (
                s.codec != ref.codec
                or s.profile != ref.profile
                or s.pix_fmt != ref.pix_fmt
                or s.width != ref.width
                or s.height != ref.height
                or s.sar != ref.sar
                or s.rotation != ref.rotation
                or s.color_transfer in hdr_transfers
                or s.color_transfer != ref.color_transfer
                or abs(s.fps - ref.fps) > 0.15
                or s.has_audio != ref.has_audio
            ):
                return False
            if ref.has_audio and (
                s.audio_codec != ref.audio_codec
                or s.audio_sample_rate != ref.audio_sample_rate
                or s.audio_channels != ref.audio_channels
            ):
                return False

        return True

    @staticmethod
    def resolve_target_canvas(specs: List[PartSpec], target_format: int) -> Tuple[int, int, float]:
        """Hedef çıktı genişlik, yükseklik ve FPS değerini belirler."""
        first = specs[0] if specs else PartSpec(path="", width=1920, height=1080, fps=30.0)
        eff_fps = first.fps if 23.0 <= first.fps <= 60.5 else 30.0

        if target_format == VideoFormat.DIKEY_9_16:
            return (1080, 1920, eff_fps)
        if target_format == VideoFormat.KARE_1_1:
            return (1080, 1080, eff_fps)

        # Varsayılan Yatay 16:9 veya ilk parçanın doğal yönelimi
        rot_w, rot_h = (first.height, first.width) if first.rotation in (90, 270) else (first.width, first.height)
        if rot_w <= 0 or rot_h <= 0:
            return (1920, 1080, eff_fps)
        if rot_w % 2 != 0:
            rot_w += 1
        if rot_h % 2 != 0:
            rot_h += 1
        return (rot_w, rot_h, eff_fps)

    @staticmethod
    def build_normalize_command(
        part_path: str,
        spec: PartSpec,
        out_mkv: str,
        target_w: int,
        target_h: int,
        target_fps: float,
        use_nvenc: bool = True,
    ) -> List[str]:
        """Tek bir video parçasını standart H.264/PCM ara MKV biçimine normalize eden FFmpeg komutunu üretir."""
        cmd: List[str] = ["ffmpeg", "-y", "-i", part_path]
        if not spec.has_audio:
            dur_arg = max(0.1, spec.duration) if spec.duration > 0 else None
            if dur_arg is not None:
                cmd += ["-f", "lavfi", "-t", f"{dur_arg:.3f}", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"]
            else:
                cmd += ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"]

        vf = (
            f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
            f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black,"
            f"setsar=1,fps={target_fps:.3f},format=yuv420p"
        )
        cmd += ["-vf", vf]

        if not spec.has_audio:
            cmd += ["-map", "0:v:0", "-map", "1:a:0", "-shortest"]
        else:
            af_chain = "aresample=48000:async=1,aformat=sample_fmts=s16:channel_layouts=stereo"
            if part_path:
                from render.audio_mixer import AudioMixer
                pan_flt = AudioMixer.detect_single_ear_pan_filter(part_path)
                if pan_flt:
                    af_chain = f"{af_chain},{pan_flt}"
            cmd += ["-af", af_chain]

        if use_nvenc:
            cmd += ["-c:v", "h264_nvenc", "-preset", "p2", "-b:v", "12M", "-pix_fmt", "yuv420p"]
        else:
            cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p"]

        cmd += [
            "-c:a", "pcm_s16le",
            "-fps_mode", "cfr",
            "-avoid_negative_ts", "make_zero",
            "-progress", "pipe:1",
            "-nostats",
            out_mkv,
        ]
        return cmd

    @staticmethod
    def _run_ffmpeg_with_progress(
        cmd: List[str],
        total_duration_sec: float,
        on_ratio: Optional[Callable[[float], None]] = None,
        timeout: int = 3600,
    ) -> Tuple[int, str]:
        """FFmpeg çalıştırıp `-progress pipe:1` üzerinden 0.0..1.0 oranlı ilerleme yayar."""
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        last_pct_sent = -1.0
        try:
            if proc.stdout:
                for line in proc.stdout:
                    line = line.strip()
                    if line.startswith("out_time_us=") or line.startswith("out_time_ms="):
                        try:
                            val = int(line.split("=", 1)[1])
                            cur_sec = val / 1_000_000.0
                            ratio = max(0.0, min(1.0, cur_sec / max(0.1, total_duration_sec)))
                            if on_ratio and ratio - last_pct_sent >= 0.02:
                                last_pct_sent = ratio
                                on_ratio(ratio)
                        except Exception:
                            pass
            _, stderr_text = proc.communicate(timeout=timeout)
            return (proc.returncode, stderr_text or "")
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.communicate()
            return (-1, "FFmpeg timeout")

    def merge(
        self,
        part_paths: List[str],
        output_path: str,
        target_format: int = 0,
        temp_dir: Optional[str] = None,
        on_progress: Optional[Callable[[int, str], None]] = None,
    ) -> str:
        """
        Verilen yerel video parçalarını sırasıyla birleştirip `output_path` dosyasına yazar.
        on_progress(percent: 0..100, message: str) callback'i ile canlı SignalR ilerlemesi sağlar.
        """
        if not part_paths or len(part_paths) < 2:
            raise ValueError("Birleştirme için en az 2 parça gereklidir.")

        def emit(pct: int, msg: str):
            if on_progress:
                on_progress(max(0, min(100, int(pct))), msg)

        os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
        work_dir = temp_dir or tempfile.mkdtemp(prefix="otoedit_merge_")
        os.makedirs(work_dir, exist_ok=True)

        try:
            emit(5, f"Video parçaları inceleniyor ({len(part_paths)} dosya)...")
            specs = [self.probe_part(p) for p in part_paths]
            total_dur = max(0.5, sum(max(0.1, s.duration) for s in specs))

            # Yol A: Hızlı Kayıpsız Concat
            if self.can_stream_copy(specs):
                emit(15, "Parça formatları birebir eşleşiyor — kayıpsız hızlı birleştirme başlatılıyor...")
                concat_txt = os.path.join(work_dir, "fast_concat.txt")
                with open(concat_txt, "w", encoding="utf-8") as f:
                    for s in specs:
                        safe_p = os.path.abspath(s.path).replace("\\", "/")
                        f.write(f"file '{safe_p}'\n")

                fast_cmd = [
                    "ffmpeg", "-y",
                    "-f", "concat", "-safe", "0", "-i", concat_txt,
                    "-c", "copy", "-fflags", "+genpts", "-movflags", "+faststart",
                    "-progress", "pipe:1", "-nostats",
                    output_path,
                ]
                rc, err = self._run_ffmpeg_with_progress(
                    fast_cmd,
                    total_dur,
                    on_ratio=lambda r: emit(15 + int(r * 80), f"Kayıpsız birleştiriliyor (%{int(r * 100)})..."),
                )
                if rc == 0 and os.path.isfile(output_path) and os.path.getsize(output_path) > 1024:
                    emit(98, "Kayıpsız video birleştirme tamamlandı!")
                    return output_path
                logger.warning(f"Kayıpsız birleştirme başarısız (rc={rc}), normalizasyon yoluna geçiliyor: {err[-250:]}")

            # Yol B: Sıralı Normalizasyon + Concat
            target_w, target_h, target_fps = self.resolve_target_canvas(specs, target_format)
            emit(12, f"Farklı formatlar tespit edildi ({target_w}x{target_h}@{target_fps:.0f}fps'e eşitleniyor)...")
            norm_files: List[str] = []
            part_count = len(specs)

            for idx, spec in enumerate(specs):
                part_base = 12 + int((idx / part_count) * 63)
                part_span = max(5, int(63 / part_count))
                emit(part_base, f"Parça {idx + 1}/{part_count} dönüştürülüyor...")
                norm_mkv = os.path.join(work_dir, f"norm_{idx:03d}.mkv")

                nvenc_cmd = self.build_normalize_command(spec.path, spec, norm_mkv, target_w, target_h, target_fps, use_nvenc=True)
                rc, err = self._run_ffmpeg_with_progress(
                    nvenc_cmd,
                    max(0.5, spec.duration),
                    on_ratio=lambda r, pb=part_base, ps=part_span, i=idx: emit(
                        pb + int(r * ps), f"Parça {i + 1}/{part_count} hazırlanıyor (%{int(r * 100)})..."
                    ),
                )
                if rc != 0 or not os.path.isfile(norm_mkv) or os.path.getsize(norm_mkv) <= 1024:
                    cpu_cmd = self.build_normalize_command(spec.path, spec, norm_mkv, target_w, target_h, target_fps, use_nvenc=False)
                    rc2, err2 = self._run_ffmpeg_with_progress(
                        cpu_cmd,
                        max(0.5, spec.duration),
                        on_ratio=lambda r, pb=part_base, ps=part_span, i=idx: emit(
                            pb + int(r * ps), f"Parça {i + 1}/{part_count} işleniyor (%{int(r * 100)})..."
                        ),
                    )
                    if rc2 != 0 or not os.path.isfile(norm_mkv) or os.path.getsize(norm_mkv) <= 1024:
                        raise RuntimeError(f"Parça {idx + 1} normalize edilemedi: {err2[-300:]}")

                norm_files.append(norm_mkv)

            norm_concat_txt = os.path.join(work_dir, "norm_concat.txt")
            with open(norm_concat_txt, "w", encoding="utf-8") as f:
                for np_file in norm_files:
                    safe_p = os.path.abspath(np_file).replace("\\", "/")
                    f.write(f"file '{safe_p}'\n")

            emit(78, "Normalize parçalar tek videoda birleştiriliyor...")
            final_cmd = [
                "ffmpeg", "-y",
                "-f", "concat", "-safe", "0", "-i", norm_concat_txt,
                "-c:v", "copy",
                "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                "-movflags", "+faststart",
                "-progress", "pipe:1", "-nostats",
                output_path,
            ]
            rc_f, err_f = self._run_ffmpeg_with_progress(
                final_cmd,
                total_dur,
                on_ratio=lambda r: emit(78 + int(r * 20), f"Son video paketleniyor (%{int(r * 100)})..."),
            )
            if rc_f != 0 or not os.path.isfile(output_path) or os.path.getsize(output_path) <= 1024:
                raise RuntimeError(f"Normalize parçalar birleştirilemedi: {err_f[-300:]}")

            emit(98, "Video birleştirme tamamlandı!")
            return output_path
        finally:
            if temp_dir is None and os.path.isdir(work_dir):
                shutil.rmtree(work_dir, ignore_errors=True)

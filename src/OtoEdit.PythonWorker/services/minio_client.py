import os
from pathlib import Path
try:
    import importlib
    minio_mod = importlib.import_module("minio")
    Minio = minio_mod.Minio
    S3Error = importlib.import_module("minio.error").S3Error
except Exception:
    Minio = None
    class S3Error(Exception):
        pass

from config import Config
from utils.logger import get_logger

logger = get_logger(__name__)


class MinioClient:
    """MinIO S3 dosya indirme ve yükleme operasyonlarını yönetir."""

    def __init__(self):
        self.endpoint = Config.MINIO_ENDPOINT.replace("http://", "").replace("https://", "")
        self.bucket_name = Config.MINIO_BUCKET_NAME
        self.client = Minio(
            self.endpoint,
            access_key=Config.MINIO_ACCESS_KEY,
            secret_key=Config.MINIO_SECRET_KEY,
            secure=Config.MINIO_SECURE
        )
        self._ensure_bucket()

    def _ensure_bucket(self):
        """Hedef bucket yoksa oluşturur."""
        try:
            if not self.client.bucket_exists(self.bucket_name):
                self.client.make_bucket(self.bucket_name)
                logger.info(f"MinIO bucket oluşturuldu: {self.bucket_name}")
        except Exception as e:
            logger.warning(f"MinIO bucket kontrolünde uyarı: {e}")

    def download_file(self, object_key: str, local_path: str | None = None) -> str:
        """MinIO'dan belirtilen nesneyi düşük bellek iziyle (streaming + page-cache tahliyesi) yerel geçici dizine indirir."""
        Config.ensure_directories()
        if not local_path:
            filename = Path(object_key).name
            local_path = str(Config.TEMP_DIR / filename)

        os.makedirs(os.path.dirname(os.path.abspath(local_path)), exist_ok=True)

        remote_size: int | None = None
        try:
            st = self.client.stat_object(self.bucket_name, object_key)
            remote_size = getattr(st, "size", None)
        except Exception:
            remote_size = None

        if os.path.exists(local_path):
            local_size = os.path.getsize(local_path)
            if (remote_size is not None and local_size == remote_size and local_size > 0) or (
                remote_size is None and local_size > 1024 * 1024
            ):
                logger.info(f"⚡ Dosya zaten yerel diskte tam boyutta mevcut ({local_size / (1024*1024):.1f} MB), indirme atlandı: {local_path}")
                return local_path

        part_path = f"{local_path}.part"
        resp = None
        try:
            logger.info(f"MinIO akışlı indirme başlıyor: {object_key} -> {local_path}")
            resp = self.client.get_object(self.bucket_name, object_key)
            chunk_size = 4 * 1024 * 1024  # 4 MB sabit bellek penceresi
            written = 0
            fadv_flag = getattr(os, "POSIX_FADV_DONTNEED", None)
            posix_fadvise = getattr(os, "posix_fadvise", None)

            with open(part_path, "wb") as out_f:
                fd = out_f.fileno()
                while True:
                    chunk = resp.read(chunk_size)
                    if not chunk:
                        break
                    out_f.write(chunk)
                    written += len(chunk)
                    # Her 32 MB'ta işletim sistemi sayfa önbelleğini boşalt (7-10 GB videolarda ENOMEM önlemi)
                    if posix_fadvise is not None and fadv_flag is not None and (written % (32 * 1024 * 1024) < chunk_size):
                        out_f.flush()
                        try:
                            posix_fadvise(fd, 0, 0, fadv_flag)
                        except Exception:
                            pass
                out_f.flush()
                if posix_fadvise is not None and fadv_flag is not None:
                    try:
                        posix_fadvise(fd, 0, 0, fadv_flag)
                    except Exception:
                        pass

            os.replace(part_path, local_path)
            logger.info(f"MinIO indirme tamamlandı ({written / (1024*1024):.1f} MB): {local_path}")
            return local_path
        except Exception as e:
            if os.path.exists(part_path):
                try:
                    os.remove(part_path)
                except Exception:
                    pass
            logger.error(f"MinIO indirme hatası ({object_key}): {e}")
            raise
        finally:
            if resp is not None:
                try:
                    resp.close()
                    resp.release_conn()
                except Exception:
                    pass

    def download_video(self, project_id: str, video_id: str, object_key: str | None = None) -> str:
        """Video dosyasını indirir (uzantı .mp4, .mov, .mkv vb. ne olursa olsun MinIO'dan otomatik bulur)."""
        if not object_key:
            prefix = f"videos/{project_id}/{video_id}" if video_id else f"videos/{project_id}/"
            try:
                objs = [
                    o for o in self.client.list_objects(self.bucket_name, prefix=prefix)
                    if not str(o.object_name).endswith("_proxy.mp4") and "/parts/" not in str(o.object_name)
                ]
                if not objs and video_id:
                    objs = [
                        o for o in self.client.list_objects(self.bucket_name, prefix=f"videos/{project_id}/")
                        if not str(o.object_name).endswith("_proxy.mp4") and "/parts/" not in str(o.object_name)
                    ]
                if objs:
                    object_key = objs[0].object_name
                    logger.info(f"MinIO'da kaynak video nesnesi bulundu: {object_key}")
            except Exception as e:
                logger.warning(f"MinIO nesne arama uyarısı ({prefix}): {e}")
            if not object_key:
                object_key = f"videos/{project_id}/{video_id}.mp4"
        return self.download_file(object_key)

    def upload_file(self, local_path: str, object_key: str, content_type: str = "application/octet-stream") -> str:
        """Yerel bir dosyayı MinIO S3 bucket'ına yükler."""
        if not os.path.exists(local_path):
            raise FileNotFoundError(f"Yüklenecek dosya bulunamadı: {local_path}")

        try:
            logger.info(f"MinIO yükleme başlıyor: {local_path} -> {object_key}")
            self.client.fput_object(
                self.bucket_name,
                object_key,
                local_path,
                content_type=content_type
            )
            logger.info(f"MinIO yükleme tamamlandı: {object_key}")
            return object_key
        except S3Error as e:
            logger.error(f"MinIO yükleme hatası ({object_key}): {e}")
            raise

    def upload_clean_audio(self, project_id: str, video_id: str, local_audio_path: str) -> str:
        """Temizlenmiş ses dosyasını yükler."""
        ext = Path(local_audio_path).suffix or ".mp3"
        content_type = "audio/mpeg" if ext == ".mp3" else "audio/wav"
        object_key = f"audio/{project_id}/{video_id}_clean{ext}"
        return self.upload_file(local_audio_path, object_key, content_type=content_type)

    def upload_render_output(self, project_id: str, render_job_id: str, local_video_path: str) -> str:
        """Render edilen nihai video dosyasını yükler."""
        object_key = f"renders/{project_id}/{render_job_id}.mp4"
        return self.upload_file(local_video_path, object_key, content_type="video/mp4")

    def upload_preview_proxy(self, project_id: str, video_id: str, local_proxy_path: str) -> str:
        """Editör anlık sarma (fast-seek GOP=12) önizleme vekil videosunu yükler."""
        object_key = f"videos/{project_id}/{video_id}_proxy.mp4"
        return self.upload_file(local_proxy_path, object_key, content_type="video/mp4")

    def delete_object(self, object_key: str) -> None:
        """MinIO nesnesini güvenli şekilde siler (geçici parça temizliği vb.)."""
        try:
            self.client.remove_object(self.bucket_name, object_key)
        except Exception as e:
            logger.warning(f"MinIO nesne silme uyarısı ({object_key}): {e}")

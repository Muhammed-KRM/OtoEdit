# DOK4 — Adım Adım Teknik Geliştirme Planı: Hibrit Sıfır-Hata Auto-Jumpcut Motoru (Jump-Cut v4)

> **4'lü Dokümantasyon Seti Navigasyonu:**
> - [DOK1 — Hedef ve Gereksinimler (Biz Ne Yapmak İstiyoruz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK1_HEDEF_VE_GEREKSINIMLER.md)
> - [DOK2 — Mevcut Kod Debug ve Akış Raporu (Şu Anki Sistem Nasıl Çalışıyor?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)
> - [DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması (Başkaları Nasıl Yapmış?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)
> - **[DOK4 — Adım Adım Geliştirme Planı (Nasıl Geliştireceğiz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)** *(Şu an buradasınız)*

---

## 1. Faz Sırası ve Bağımlılık Diyagramı

[DOK1](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK1_HEDEF_VE_GEREKSINIMLER.md)'deki kabul kriterlerini (`KK-01`..`KK-05`) karşılamak, [DOK2](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)'de belgelenen 6 kök nedeni ortadan kaldırmak ve [DOK3](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)'te seçilen hazır açık kaynak bileşenleri sıfır regresyon riskiyle entegre etmek için geliştirme **5 sıralı fazda** yürütülecektir:

```mermaid
flowchart LR
    F1["Faz 1: Altyapı & Config<br/>requirements.txt + config.py<br/>(stable-ts + v4 bayrakları)"] --> F2["Faz 2: AudioAnalysis v2<br/>audio_analysis.py<br/>(32ms Silero vad_probs + 10ms hf_rms & zcr)"]
    F2 --> F3["Faz 3: HybridWordAligner<br/>hybrid_word_aligner.py + transcriber.py<br/>(stable-ts adjust_by_silence + CTC/Onset Snap)"]
    F2 --> F4["Faz 4: Jump-Cut v4 & Seam Fusion<br/>silence_detector.py + retake_detector.py<br/>(Üçlü Kilit + 55ms Giriş / 145ms Cümle Sonu)"]
    F3 --> F4
    F4 --> F5["Faz 5: Test & Canlı Video Kıyaslaması<br/>Birim Testleri + Özgür İrade 3 v3 vs v4 Raporu"]
```

---

## 2. Kullanılacak Teknolojiler ve Değişecek / Eklenecek Dosyalar

### 2.1. Teknoloji ve Hazır Kütüphane Seçimi
1. **`stable-ts>=2.17.0` (`stable_whisper`):** `WhisperResult` + `adjust_by_silence(vad=True)` ile harici STT kelimelerinin (Gemini / Groq) sessizlik ve VAD sınırlarına göre sıkılaştırılması. Konteynerdeki mevcut `faster-whisper` ile tam uyumludur.
2. **Dahili `SileroVADModel` (`faster_whisper.vad.get_vad_model` — ONNX):** Sıfır ek kurulumla `32 ms` çözünürlüklü sinirsel konuşma olasılık dizisi (`vad_probs: np.ndarray`) üretimi (nefes vs. kısık konuşma ayrımı).
3. **Opsiyonel `ctc-forced-aligner` (ONNX Modu — İsteğe Bağlı Ek Kilit):** Ortamda mevcutsa uzun duraklama komşusu kelimelerde `MMS-300M` karakter bazlı Viterbi doğrulaması; mevcut değilse sistem otomatik olarak `stable-ts` + `Silero VAD` + `HF-Spectral` üçlüsüyle çalışır.
4. **NumPy Vektörel Yüksek Frekans & ZCR Analizi:** `2.5–7.5 kHz` ötümsüz ünsüz enerjisi (`hf_rms_envelope`) ve sıfır geçiş oranı (`zcr_envelope`).

### 2.2. Dosya Değişiklik Haritası

| Dosya | İşlem Türü | Amacı ve Çözdüğü Kök Neden |
| :--- | :--- | :--- |
| [requirements.txt](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/requirements.txt) | Güncelleme | `stable-ts>=2.17.0` paketinin eklenmesi. |
| [config.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/config.py) | Güncelleme | `JUMPCUT_ENGINE="v4"` (varsayılan `v4`, geri dönüş `v3`) ve `JUMPCUT_V4_*` ince ayar parametrelerinin eklenmesi. |
| [audio_analysis.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/audio_analysis.py) | Güncelleme | `AudioAnalysis` veri sınıfına `vad_probs` (`32 ms`), `hf_rms_envelope` (`10 ms`) ve `zcr_envelope` (`10 ms`) dizilerinin ve yardımcı sorgu metotlarının eklenmesi ([DOK2 — Kök Neden 2 & 4](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)). |
| `src/OtoEdit.PythonWorker/pipeline/hybrid_word_aligner.py` | **Yeni Dosya** | `stable-ts` (`WhisperResult.adjust_by_silence`) + tüm kelimeler için (kısa `<= 0.65s` dahil!) çift yönlü VAD/akustik fonem başlangıç kilidi + Türkçe yerel spektral kuyruk takipçisi ([DOK2 — Kök Neden 1, 4, 5](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)). |
| [transcriber.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/transcriber.py) | Güncelleme | `clean_and_trim_words` içinde `JUMPCUT_ENGINE=="v4"` iken `HybridWordAligner` kullanılması ve `WordTimestamp` yuvarlamasının `round(..., 3)` (`1 ms` hassasiyet) yapılması ([DOK2 — Kök Neden 1 & 6](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)). |
| [silence_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/silence_detector.py) | Güncelleme | `detect_v4()` metodunun eklenmesi: **Üçlü Kilit Cümle Sonu Koruması**, **`55 ms` Sıkı Klip Girişi**, **`145 ms` Cümle Sonu Sönümlenme Payı**, **Nefes Filtreleme (`vad_probs`)** ve **Retake-Silence Seam Fusion** ([DOK2 — Kök Neden 2, 3, 6](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)). |
| [analysis_consumer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/consumers/analysis_consumer.py) | Güncelleme | `silence_detector.detect(...)` çağrısının yapılandırılan motora (`v4` / `v3`) yönlendirilmesi ve ham ses zarfının (`local_video_path` `analysis`) her aşamada referans alınması. |
| `src/OtoEdit.PythonWorker/tests/test_jumpcut_v4.py` | **Yeni Dosya** | Kısa kelime başı boşluğu, cümle önü nefes, kısık cümle sonu ötümsüz ünsüz (`-ş, -s, -k, -t`) ve retake sonrası artık boşluk senaryolarını doğrulayan sentetik + gerçek dalga formu birim testleri. |

---

## 3. Eklenecek Veri Yapıları, Konfigürasyonlar ve Fonksiyon İmzaları

### 3.1. Faz 1 — `config.py` Parametre Tanımları

[config.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/config.py#L89-L97) içerisine eklenecek tümü ortam değişkeniyle ezilebilir parametreler:

```python
    # Jump-Cut v4 (Hibrit Sıfır-Hata Kesim Motoru) Parametreleri
    JUMPCUT_ENGINE = os.getenv("JUMPCUT_ENGINE", "v4")  # "v4" (yeni hibrit) | "v3" (eski kararlı yedek) | "v2"
    JUMPCUT_V4_MIN_SENTENCE_GAP_MS = int(os.getenv("JUMPCUT_V4_MIN_SENTENCE_GAP_MS", "600"))
    JUMPCUT_V4_MIN_CLAUSE_GAP_MS = int(os.getenv("JUMPCUT_V4_MIN_CLAUSE_GAP_MS", "420"))
    JUMPCUT_V4_LEAD_MS = int(os.getenv("JUMPCUT_V4_LEAD_MS", "55"))               # Klip başı sıkı atak payı (55ms)
    JUMPCUT_V4_CLAUSE_TRAIL_MS = int(os.getenv("JUMPCUT_V4_CLAUSE_TRAIL_MS", "65")) # Cümle içi duraklama çıkış payı (65ms)
    JUMPCUT_V4_SENTENCE_TRAIL_MS = int(os.getenv("JUMPCUT_V4_SENTENCE_TRAIL_MS", "145")) # Cümle sonu doğal sönümlenme (145ms)
    JUMPCUT_V4_VAD_ONSET_PROB = float(os.getenv("JUMPCUT_V4_VAD_ONSET_PROB", "0.32"))    # Konuşma başlangıcı VAD eşiği (nefesleri eler)
    JUMPCUT_V4_VAD_TAIL_PROB = float(os.getenv("JUMPCUT_V4_VAD_TAIL_PROB", "0.16"))      # Cümle sonu kısık hece koruma VAD eşiği
    JUMPCUT_V4_RETAKE_SEAM_MERGE = os.getenv("JUMPCUT_V4_RETAKE_SEAM_MERGE", "true").lower() in ("true", "1", "yes")
```

### 3.2. Faz 2 — `AudioAnalysis` Genişletmesi (`audio_analysis.py`)

[audio_analysis.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/audio_analysis.py#L30-L39) içindeki `AudioAnalysis` veri sınıfına eklenecek alanlar ve metotlar:

```python
@dataclass
class AudioAnalysis:
    duration: float
    speech_regions: List[SpeechRegion]
    rms_envelope: np.ndarray       # 10ms adımlı geniş bant RMS (100 Hz)
    peaks: List[float] = field(default_factory=list)
    rms_hop_ms: float = 10.0
    sample_rate: int = 16000
    pcm_samples: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.float32), repr=False)
    # --- YENİ (Jump-Cut v4) ---
    vad_probs: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.float32), repr=False)  # 32ms Silero olasılığı [0..1]
    vad_hop_ms: float = 32.0
    hf_rms_envelope: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.float32), repr=False) # 10ms pre-emphasized HF (2.5-7.5kHz)
    zcr_envelope: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.float32), repr=False)    # 10ms Sıfır Geçiş Oranı

    def get_vad_prob_at(self, time_sec: float) -> float: ...
    def get_max_vad_prob_in(self, start_sec: float, end_sec: float) -> float: ...
```

**Nasıl Hesaplanacak (`AudioAnalyzer.analyze` içinde):**
1. **32 ms Silero VAD Olasılık Dizisi:** `faster_whisper.vad.get_vad_model()` doğrudan `audio` dizisi üzerinde bir kez çalıştırılır (`get_speech_timestamps` zaten içeride aynı çağrıyı yapmaktadır; `vad_probs = get_vad_model()(audio)` alınıp hem `speech_regions` üretiminde hem `AudioAnalysis.vad_probs` alanında kullanılır — **ek maliyet: `0.00 sn`!**).
2. **10 ms Yüksek Frekans (`hf_rms_envelope`) ve `zcr_envelope`:**
   - Pre-emphasis yüksek geçiren filtre: `hp = audio[1:] - 0.96 * audio[:-1]` (`2.5–7.5 kHz` sızıcı/patlayıcı enerjisini öne çıkarır, düşük frekanslı oda uğultusunu bastırır).
   - `160` örnekli (`10 ms`) matrise yeniden şekillendirilip `hf_rms_envelope = np.sqrt(np.mean(hp_frames ** 2, axis=1))` ve `zcr_envelope = np.mean(np.abs(np.diff(np.signbit(frames), axis=1)), axis=1)` vektörel olarak hesaplanır (`22 dk` video için **`< 0.15 sn`**).

---

### 3.3. Faz 3 — `HybridWordAligner` Modülü (`pipeline/hybrid_word_aligner.py`)

Bu modül [DOK2 — Kök Neden 1, 4 ve 5](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)'i ortadan kaldırır:

```python
class HybridWordAligner:
    """
    1. Aşama: stable-ts (WhisperResult.adjust_by_silence) ile harici STT kelimelerini
       Silero VAD ve ses dalgası kuantizasyonuna göre hizalar (Whisper erken başlama hatasını temizler).
    2. Aşama: Kısa (<= 0.65s) veya uzun fark etmeksizin DURAKLAMA SONRASI İLK KELİMELERDE
       (gap_before >= 0.25s) başlangıcı gerçek vokal/ünsüz atağına (vad_probs >= 0.32 veya plosive burst)
       ileri doğru iter (Leading Dead-Air Elimination).
    3. Aşama: DURAKLAMA ÖNCESİ SON KELİMELERDE (gap_after >= 0.25s) yerel cümle enerjisi
       (son 1.2s local prosodic window) + vad_probs >= 0.16 + hf_rms_envelope ile Türkçe
       ötümsüz ünsüzleri (-ş, -s, -k, -t, -p, -ç) ve kısık son heceleri sonuna kadar uzatır.
    """

    @classmethod
    def align_and_refine_words(
        cls,
        words: List[Word],
        analysis: AudioAnalysis,
        audio_path: Optional[str] = None,
    ) -> List[Word]: ...
```

**Kritik Algoritmik Detaylar (`HybridWordAligner`):**
1. **`stable-ts` Entegrasyonu:**
   - `analysis.pcm_samples` (`16 kHz float32` **ham ses** — `noisereduce` tarafından son hecesi yutulmamış orijinal ses!) doğrudan `torch.from_numpy` veya `np.ndarray` olarak `stable_whisper.WhisperResult` nesnesinin `.adjust_by_silence(audio=analysis.pcm_samples, vad=True, min_word_dur=0.08)` metoduna verilir (disk I/O gerektirmez!).
2. **Kısa Kelimeler Dahil İleri Yönlü Onset Kilidi (`_snap_word_onset_forward`):**
   - `word_refiner.py`'deki `LONG_WORD_SEC = 0.65` ve `min(new_ws, ws)` yasağı kaldırılır!
   - Kendisinden önce `>= 0.22 sn` boşluk bulunan **her kelimede** (`"Ve"`, `"Ama"`, `"Bu"`, `"Şimdi"` dahil), eğer kelimenin ilk diliminde hem `vad_probs < 0.22` hem `rms < local_onset_thresh` hem de `hf_rms < local_hf_thresh` ise (yani Whisper boşluğu kelimenin içine katmışsa veya önde ayrık bir nefes varsa), kelime başlangıcı `ws` gerçek fonasyonun başladığı ilk kareye (`plosive closure` için `25 ms` geri pay bırakarak) **ileri doğru** taşınır (`ws < we - 0.06` korunarak).
3. **Yerel Cümle Sonu Spektral Kuyruk Kilidi (`_extend_sentence_tail_locally`):**
   - Kendisinden sonra `>= 0.25 sn` boşluk bulunan her kelimede, global video medyanı yerine `[max(0, ws - 1.2), we]` aralığındaki **yerel konuşma enerjisi (`local_med_rms`)** ve `[we, min(total, next_ws)]` içindeki en sessiz `%20` dilimin **yerel gürültü tabanı (`local_noise_rms`, `local_noise_hf`)** ölçülür.
   - Kelime içindeki `/k, t, p, ç/` ünsüz kapanmaları (`<= 240 ms` sessizlik + ardından `vad_probs >= 0.18` veya `rms >= local_noise_rms * 2.5`) köprülenir; böylece kısık söylenen son heceler asla kopmaz!
   - Ardından ses hem `rms <= local_noise_rms * 1.8`, hem `hf_rms <= local_noise_hf * 2.0` (`-ş, -s, -k, -t` bitti!), hem de `vad_probs < 0.16` olana kadar kuyruk uzatılır.

---

### 3.4. Faz 4 — `SilenceDetector.detect_v4()` ve Retake Dikiş Birleştirme (`silence_detector.py`)

`SilenceDetector.detect()` içinde `self.engine == "v4"` olduğunda çalışacak yeni motorun tam kuralları:

1. **Üçlü Kilit Cümle Sonu Hesabı (*Triple-Lock End*):**
   Korunan kelime $w_i$ ile $w_{i+1}$ arasında duraklama varsa kesimin başlayabileceği en erken nokta:
   $$t_{\text{safe\_end}}(w_i) = \max\Big(w_i.\text{end},\; t_{\text{vad\_end}}(w_i),\; t_{\text{hf\_spectral\_end}}(w_i)\Big)$$
   Üzerine bağlama göre çıkış payı eklenir:
   - **Cümle Sonu** (`w_i` noktalama `.?!:` ile bitiyorsa VEYA `gap >= 1.10s` VEYA `w_{i+1}` büyük harfle başlıyorsa):
     $$\text{pad\_trail} = 0.145\text{ sn } (145\text{ ms})$$
   - **Cümle Ortası Takılma/Duraksama** (`0.42s <= gap < 1.10s` ve noktalama yok):
     $$\text{pad\_trail} = 0.065\text{ sn } (65\text{ ms})$$

2. **Sıkı ve Nefes-Arındırılmış Klip Girişi (*Breath-Free Tight Attack*):**
   Sonraki kelime $w_{i+1}$'in gerçek fonasyon başlangıcı $t_{\text{safe\_start}}(w_{i+1})$ bulunur (`vad_probs >= 0.32` olan ilk vokal çerçevesinin hemen önündeki ünsüz patlaması dahil, ancak önünde `>= 80 ms` boşlukla ayrılmış `vad_probs < 0.18` nefes adacıkları **hariç**!).
   Kesimin bitiş noktası:
   $$c_{\text{end}} = t_{\text{safe\_start}}(w_{i+1}) - 0.055\text{ sn } (55\text{ ms})$$
   Böylece her yeni klip standart olarak tam **`55 ms`** mikro-girişle başlar; ne ilk harf yenir ne de başta boşluk kalır!

3. **Retake-Silence Seam Fusion ([DOK2 — Kök Neden 3](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md) Çözümü):**
   `rt_intervals` (Retake kesimleri) ile bir sonraki korunan kelimenin başlangıcı $t_{\text{safe\_start}}(w_{\text{next}})$ arasındaki boşluk kontrol edilir:
   - Eğer bir retake kesimi `rte` noktasında bitiyor ve sonraki korunan kelime `rte`'den `0.08s – 0.45s` sonra başlıyorsa (yani `MIN_GAP` altında kaldığı için normalde sahipsiz kalacak bir ölü boşluk varsa), `[rte, t_safe_start(w_next) - 0.055]` aralığı otomatik olarak `silence` kesimiyle kapatılır!
   - Benzer şekilde retake kesiminin solunda önceki korunan kelimenin `t_safe_end + pad_trail` noktası ile `rts` arasında sahipsiz boşluk varsa o da kapatılır.

4. **Milisaniye Hassasiyeti ve Sıfır Tık Kenar Oturtma:**
   - `round(c_start, 2)` yerine **`round(c_start, 3)` (`1 ms` çözünürlük)** kullanılır (`CutItem` ve `WordTimestamp` içinde).
   - Kenar minimum araması yalnızca sessizliğin **içine doğru** ve dar pencerede (`search_window_sec = 0.020`) uygulanır.

---

## 4. Adım Adım Uygulama ve Doğrulama Planı

### Uygulama Adımları
1. **Adım 1:** `requirements.txt` dosyasına `stable-ts>=2.17.0` eklenmesi, çalışan `otoedit-dev-worker` konteynerine kurulması ve `config.py` içine `JUMPCUT_V4_*` ayarlarının tanımlanması.
2. **Adım 2:** `audio_analysis.py` içinde `vad_probs` (`32 ms`), `hf_rms_envelope` (`10 ms`) ve `zcr_envelope` (`10 ms`) hesaplamalarının eklenmesi ve hız/doğruluk kontrolü.
3. **Adım 3:** `pipeline/hybrid_word_aligner.py` modülünün yazılıp `transcriber.py` içine entegre edilmesi (`v3` uyumluluğu korunarak).
4. **Adım 4:** `silence_detector.py` içine `detect_v4` (Üçlü Kilit + Nefes Ayıklama + `55ms/145ms` Asimetrik Kadans + Retake Dikiş Birleştirme) eklenmesi ve `analysis_consumer.py` bağlantısının yapılması.
5. **Adım 5:** `tests/test_jumpcut_v4.py` birim testlerinin çalıştırılması ve ardından gerçek **Özgür İrade 3** (`faf11068-62be-4ee8-afab-38b2794ae785`) videosunun gerçek sesi üzerinde **`v3` vs `v4` Karşılaştırmalı Akustik Denetim Betiği** çalıştırılması!

### Canlı Video Üzerinde Kantitatif Doğrulama (`v3` vs `v4` A/B Denetimi)
Kodu devreye aldığımızda **Özgür İrade 3** videosunun 460+ kesim noktasının tamamını tarayan otomatik bir kalite ölçüm betiği çalıştıracağız ve şu 4 metriği rakamlarla doğrulayacağız:
1. **Klip Başı Boşluk Dağılımı (`onset_lead_ms`):** `v3`'te `> 200 ms` boşluk kalan kaç klip vardı vs. `v4`'te kaç klip kaldı (Hedef: `0`).
2. **Cümle Sonu Kurtarılan Heceler (`tail_saved_ms`):** `v3`'ün erken kestiği kaç cümle sonunda `v4`'ün ek fonasyon/ünsüz enerjisi + `145 ms` sönümlenme payı kurtardığı (saniye ve kelime örnekleriyle).
3. **Retake Sonrası Kapatılan Sahipsiz Boşluklar:** Retake dikişlerinde temizlenen `150–400 ms` ölü boşluk sayısı.
4. **Sıfır Kelime Yutma Denetimi:** Korunan tüm kelimelerin `Silero VAD` ve akustik bütünlük kontrolü.

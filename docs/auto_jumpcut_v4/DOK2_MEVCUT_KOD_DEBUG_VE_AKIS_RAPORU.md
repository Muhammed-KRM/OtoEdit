# DOK2 — Mevcut Kod Debug ve Akış Raporu: Şu Anki Auto-Jumpcut Sistemi Nasıl Çalışıyor ve Neden Hata Yapıyor?

> **4'lü Dokümantasyon Seti Navigasyonu:**
> - [DOK1 — Hedef ve Gereksinimler (Biz Ne Yapmak İstiyoruz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK1_HEDEF_VE_GEREKSINIMLER.md)
> - **[DOK2 — Mevcut Kod Debug ve Akış Raporu (Şu Anki Sistem Nasıl Çalışıyor?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)** *(Şu an buradasınız)*
> - [DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması (Başkaları Nasıl Yapmış?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)
> - [DOK4 — Adım Adım Geliştirme Planı (Nasıl Geliştireceğiz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)

---

## 1. Uçtan Uca Mevcut Çağrı Zinciri ve Veri Akışı

Bir video yüklendiğinde kesim noktalarının (`cuts`) üretilip nihai videoya (`render`) dönüşmesine kadar çalışan tam fonksiyon zinciri aşağıdadır:

```mermaid
flowchart TD
    A["AnalysisConsumer._on_message()<br/>analysis_consumer.py:109"] --> B["AudioEnhancer.enhance(local_video_path)<br/>audio_enhancer.py:12 -> clean_audio_path (noisereduce)"]
    A --> C["AudioAnalyzer.analyze(local_video_path)<br/>audio_analysis.py:341 -> speech_regions + 10ms rms_envelope"]
    B --> D["Transcriber.transcribe(clean_audio_path, analysis)<br/>transcriber.py:37"]
    C --> D
    D --> E["AudioChunker.split() + STTEngineChain.transcribe_chunk()<br/>Gemini 3.5 / Groq Whisper -> List[Word]"]
    E --> F["Transcriber.clean_and_trim_words()<br/>transcriber.py:180 -> refine_word_boundaries() (1. Kez)"]
    F --> G["GapFiller.fill_gaps()<br/>gap_filler.py:165 (Eksik konuşma adalarını kurtarır)"]
    G --> H["Transcriber.clean_and_trim_words() (2. Kez)<br/>+ round(w.start, 2) / round(w.end, 2) (transcriber.py:134)"]
    H --> I["RetakeDetector.detect_retakes()<br/>retake_detector.py:51 -> TakeAligner + TranscriptVerifier"]
    I --> J["SilenceDetector.detect_v2() -> detect_v3()<br/>silence_detector.py:316 -> 102"]
    J --> K["EdlBuilder.build() -> PostgreSQL & Redis EDL JSON"]
    K --> L["VideoRenderer._cut_segments()<br/>video_renderer.py:967 (10ms afade ile FFmpeg kesimi)"]
```

---

## 2. Adım Adım Kod İncelemesi ve Değişken Atamaları

### Adım 1: Gürültü Temizleme ve Ham Ses Analizi Ayrışması
1. [analysis_consumer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/consumers/analysis_consumer.py#L228-L234) içinde `audio_enhancement=True` olduğunda [audio_enhancer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/audio_enhancer.py#L12-L47) çağrılır:
   - `nr.reduce_noise(y=samples, sr=rate, prop_decrease=0.6)` ile spektral gürültü azaltma uygulanır ve `clean_audio_path` (`*_clean.mp3`) üretilir.
2. Hemen ardından [analysis_consumer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/consumers/analysis_consumer.py#L247) satırında `analysis = self.audio_analyzer.analyze(local_video_path)` **orijinal ham video** üzerinde çalışır:
   - [audio_analysis.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/audio_analysis.py#L368-L378) içinde `faster_whisper.vad.get_speech_timestamps` çağrılırken `VadOptions(threshold=0.4, min_silence_duration_ms=500, speech_pad_ms=150)` verilir.
   - **Kritik Gözlem:** `get_speech_timestamps`, Silero VAD'ın ürettiği 32 ms'lik zengin sinirsel olasılık eğrisini (`0.00..1.00`) içeride kullanıp **çöpe atar**; dışarıya yalnızca her iki ucuna sabit `150 ms` eklenmiş kaba `SpeechRegion(start, end)` kutuları döner.
   - [audio_analysis.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/audio_analysis.py#L395-L399) ise `16 kHz` PCM verisini `160` örnekli (`10 ms`) dilimlere bölerek yalnızca **tek bantlı toplam genlik (`rms_envelope`)** hesaplar; frekans bandı veya sıfır geçiş oranı (`ZCR`) bilgisi tutulmaz.

### Adım 2: Transkripsiyon, `WordRefiner` ve `10 ms -> 2 Ondalık` Yuvarlama
1. [transcriber.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/transcriber.py#L89) parçaları sırasıyla [gemini_transcribe.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/stt/gemini_transcribe.py#L83) veya [groq_engine.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/stt/groq_engine.py#L36) (`whisper-large-v3-turbo`) motoruna gönderir. Not: Bu motorlara `local_video_path` değil, `noisereduce` uygulanmış `clean_audio_path` gönderilir!
2. Dönen kelimeler [transcriber.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/transcriber.py#L107) ve [transcriber.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/transcriber.py#L125) satırlarında iki kez `clean_and_trim_words()` -> [word_refiner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/word_refiner.py#L108) `refine_word_boundaries()` fonksiyonundan geçer.
3. Ardından [transcriber.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/transcriber.py#L131-L139) satırlarında:
   ```python
   WordTimestamp(word=w.word, start=round(w.start, 2), end=round(w.end, 2), ...)
   ```
   ile tüm kelime sınırları `10 ms` hassasiyetine yuvarlanır.

### Adım 3: Retake Kesimi ve `SilenceDetector.detect_v3()` Akışı
1. [analysis_consumer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/consumers/analysis_consumer.py#L311) içinde `retake_cuts = self.retake_detector.detect_retakes(...)` çalışır. [take_aligner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/take_aligner.py#L403-L405) içinde silinen tekrar kelimelerinin bitiş sınırı `c_end = min(r_anchor_start - 0.01, max(rw.end for rw in removed) + 0.02)` olarak atanır.
2. [analysis_consumer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/consumers/analysis_consumer.py#L326) içinde `self.silence_detector.detect_v2(...)` çağrılır; `transcript_words` dolu olduğu için [silence_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/silence_detector.py#L316-L322) doğrudan `self.detect_v3(...)` metoduna delege eder.
3. `detect_v3` ([silence_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/silence_detector.py#L152-L183)) korunan kelimelere tekrar `refine_word_boundaries` uygular, ardışık korunan kelimeler arasındaki `gap = w2_s - run_end` farkına bakar (`SENT_MIN_GAP` veya `MID_CLAUSE_MIN_GAP = 0.40s`), `cs = run_end + pad_trail` ve `ce = w2_s - pad_lead` ile aday sessizlikleri üretir, `_protect_speech_edges` ile RMS kontrolü yapar ve `rt_intervals` (retake kesimleri) ile çakışan bölgeleri `_subtract_intervals` ile çıkarır.

---

## 3. Tespit Edilen 6 Kesin Kök Neden (Tam Satır Numaralarıyla Hata Analizi)

Kullanıcının bildirdiği **"başlarında çok boşluk kalıyor bazen"** ve **"bazen de cümle tam bitmeden kesiyor"** hatalarının mevcut koddaki matematiksel sebepleri şunlardır:

### Kök Neden 1 (Klip Başı Boşluğu): `LONG_WORD_SEC = 0.65` Filtresi ve `min(new_ws, ws)` Tek Yönlü Kilidi
- **Konum:** [word_refiner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/word_refiner.py#L25), [word_refiner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/word_refiner.py#L138-L140) ve [word_refiner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/word_refiner.py#L303)
- **Mekanizma:**
  Whisper ve türevi modeller BPE token'larında boşluğu kelimenin önüne ekler (`" Şimdi"`, `" Ve"`, `" Ama"`). Bu yüzden bir duraklamadan sonra gelen ilk kelimenin `ws` (`start`) damgası, gerçek ses dalgası başlamadan **`200 ms – 550 ms` önce** başlar.
  Ancak `word_refiner.py` içindeki Aşama 1:
  ```python
  if (we - ws) <= LONG_WORD_SEC:  # LONG_WORD_SEC = 0.65 sn!
      stage1.append((ws, we))     # KÜME KIRPMASI TAMAMEN ATLANIYOR!
      continue
  ```
  ve Aşama 2 sonundaki 303. satır:
  ```python
  new_ws = min(new_ws, ws)  # Başlangıcı SADECE sola (daha erkene) çekebilir, ASLA sağa (gerçek sese) itemez!
  ```
- **Sonuç:** Konuşmacı `0.45 sn` sessizlikten sonra `"Ama"` (`0.22 sn` gerçek ses + `0.38 sn` Whisper ön-boşluğu = `0.60 sn <= 0.65 sn`) dediğinde, `word_refiner` kelimenin başındaki **`380 ms` ölü sessizliğe hiç dokunmaz**. Üstüne `silence_detector.py:228` bir de `60 ms` `pad_lead` ekler ve klip başında **~0.44 saniye tamamen sessiz boş bakışma** kalır!

### Kök Neden 2 (Klip Başı Boşluğu): `_protect_speech_edges` Fonksiyonunun Nefes Alışını Konuşma Sanması
- **Konum:** [silence_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/silence_detector.py#L453-L486)
- **Mekanizma:**
  `_protect_speech_edges` yalnızca tek boyutlu `rms[i0:i1] >= speech_thresh` koşuluna bakar. Konuşmacı cümleye girmeden `300 ms` önce yaka mikrofonuna yakın bir nefes aldığında (`110 ms` nefes + `190 ms` boşluk + konuşma), nefesin RMS enerjisi `speech_thresh` değerini aşar (`min_run = 0.08s`).
  482–485. satırlar:
  ```python
  for rs, re_ in reversed(speech):
      if new_e - re_ <= edge_zone and (e - (rs - pad_before)) <= max_edge_shift:
          new_e = min(new_e, rs - pad_before)  # max_edge_shift = 0.85 sn'ye kadar geri çeker!
  ```
- **Sonuç:** Kesim bitişi (`new_e`) kelimenin başından `350–500 ms` geriye, nefesin de öncesine çekilir. Klip konuşmayla değil, **nefes + boşluk** ile başlar.

### Kök Neden 3 (Klip Başı Boşluğu): Retake Kesimi Sonrası Kalan `< 0.40s` Sahipsiz Boşluklar (*Post-Retake Orphan Gap*)
- **Konum:** [take_aligner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/take_aligner.py#L403-L405) ve [silence_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/silence_detector.py#L258-L260)
- **Mekanizma:**
  Konuşmacı hatalı bir deneme yapıp `0.34 sn` durup doğru cümleye başladığında:
  - `TakeAligner` yalnızca hatalı kelimenin sonuna kadar keser (`c_end = rw.end + 0.02`).
  - Hatalı kelimenin bitişi ile yeni doğru cümlenin ilk kelimesi arasında kalan `0.32 sn` boşluk, `SilenceDetector` içinde ya retake çıkarıldıktan (`_subtract_intervals`) sonra `0.40 sn` (`MID_CLAUSE_MIN_GAP`) altında kaldığı için ya da önceki korunan kelimeyle birleşip bölündüğünde kenar payları yüzünden kesilmez.
- **Sonuç:** Retake birleşim noktasından hemen sonra başlayan yeni cümlenin başında `250–380 ms` duraksama kalır.

### Kök Neden 4 (Cümle Bitmeden Kesme): Global Medyan Eşiğinin Türkçe *Prosodic Declination* ve Ötümsüz Ünsüzleri Yutması
- **Konum:** [word_refiner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/word_refiner.py#L38-L70) (`compute_thresholds` ve `compute_zero_floor`)
- **Mekanizma:**
  ```python
  med_speech = float(np.median(np.concatenate(speech_vals)))
  high = max(0.012, floor_rms + 0.12 * (med_speech - floor_rms))
  low = max(0.0038, floor_rms + 0.035 * (med_speech - floor_rms))
  ```
  1. Eşikler **tüm videonun tek bir global medyanından** hesaplanır. Konuşmacı videonun genelinde gür konuşup bir cümlenin sonunda sesini doğal olarak alçalttığında (*Prosodic Declination*: `-15 dB` ila `-25 dB` düşüş), son kelimenin son hecesi global `low` ve `zero_floor` değerinin altına düşer.
  2. Türkçede kelime/cümle sonlarında çok sık geçen ötümsüz ünsüzlerin (`/s, ş, ç, t, k, p, f, h/` — örn. *"yapmış"*, *"olacak"*, *"diyebiliriz"*, *"bahsettik"*) enerjisi `3 kHz – 8 kHz` bandındadır; toplam `16 kHz` geniş bant `RMS` genlikleri neredeyse oda gürültüsü kadardır (`~0.0015–0.0030`). `rms_envelope` yüksek frekansa kör olduğu için bu harfleri "sessizlik" zanneder.

### Kök Neden 5 (Cümle Bitmeden Kesme): Uzun Kelime Küme Kırpmasının (`Stage 1`) Kısık Son Heceyi Koparması + `noisereduce` Etkisi
- **Konum:** [word_refiner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/word_refiner.py#L145-L181) ve [word_refiner.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/word_refiner.py#L247-L251)
- **Mekanizma:**
  - Önce `AudioEnhancer` içindeki `noisereduce(prop_decrease=0.6)` cümle sonundaki kısık heceyi bastırdığı için STT motoru `we` (`end`) zamanını zaten `80–150 ms` erken verebilir.
  - Eğer kelime `> 0.65 sn` ise (Türkçede ek almış cümle sonu yüklemlerinin çoğu `0.70–1.30 sn` sürer: *"değerlendirebiliyoruz"*, *"karşılaşmaktayız"*), `Stage 1` yüksek eşik (`high`) ile küme arar (`_speech_clusters(w_rms, high, hop_sec)`). Kelime içinde `/k, t, p, ç/` kapanması sonrası gelen kısık son hece `high` eşiğini geçemezse `Stage 1` kelimenin sonunu geri çeker (`new_we`).
  - `Stage 2` içindeki ünsüz köprüsü (satır 247) ise `np.sum(rem >= high * 0.85) >= 5` şartı aradığı için kısık son heceye köprü kuramaz ve `dips > 4` (`40 ms`) kuralıyla döngüden çıkarak **cümlenin son hecesini kesim bölgesinin içine terk eder!**

### Kök Neden 6 (Cümle Sonu Boğulma Hissi): Cümle Sonunda Yalnızca `35 ms` Kuyruk Payı (`pad_trail = 0.035`) ve `round(..., 2)` Yuvarlaması
- **Konum:** [silence_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/silence_detector.py#L226-L230) ve [silence_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/silence_detector.py#L273-L288)
- **Mekanizma:**
  ```python
  pad_trail = 0.035 if is_sent_end else 0.025
  cs = run_end + pad_trail
  ```
  Ardından 273. satırda `find_energy_minimum(..., direction="forward_only")` ve 287. satırda `round(c_start, 2)` uygulanır.
- **Sonuç:** Cümle sonunda bile konuşma bittikten yalnızca **`30–35 milisaniye`** sonra kesim girer. İnsan işitme sistemi (psikoakustik maskeleme ve oda akustik sönümlenmesi) tamamlanmış bir cümlenin ardından en az **`120–160 ms`** doğal nefes/oda sönümlenmesi duymadığında, harf kesilmemiş olsa bile cümleyi **"yarıda kesilmiş / yutulmuş"** olarak algılar.

---

## 4. Editör Ön Yüzü ("Kesim Payı Ayarla") İle Mevcut Etkileşim

[editor.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/editor/editor.component.ts#L7152-L7203) incelendiğinde:
- Ön yüz her `CutItem` üzerinde `baseStart` / `baseEnd` alanlarını saklayarak kullanıcının verdiği ofsetleri (`startOffsetMs`, `endOffsetMs`) tüm kesimlere topluca uygular.
- **Mevcut kısıt:** Eğer arka uçtan gelen kesimlerin bir kısmında `450 ms` başlangıç boşluğu varken diğer kısmında `50 ms` boşluk varsa, kullanıcının tek bir global kaydırıcıyla tüm kesimleri düzeltmesi **imkânsızdır** (boşlukluları düzeltmek için kaydırıcıyı açtığında düzgün kliplerin ilk harfini yutar!).
- Bu nedenle her kelimenin akustik sınırının arka uçta **tutarlı ve standart (`±20 ms` sapma içinde)** üretilmesi zorunludur.

# DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması: Profesyonel Auto-Jumpcut ve Zorunlu Hizalama Mimarileri

> **4'lü Dokümantasyon Seti Navigasyonu:**
> - [DOK1 — Hedef ve Gereksinimler (Biz Ne Yapmak İstiyoruz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK1_HEDEF_VE_GEREKSINIMLER.md)
> - [DOK2 — Mevcut Kod Debug ve Akış Raporu (Şu Anki Sistem Nasıl Çalışıyor?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)
> - **[DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması (Başkaları Nasıl Yapmış?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)** *(Şu an buradasınız)*
> - [DOK4 — Adım Adım Geliştirme Planı (Nasıl Geliştireceğiz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)

---

## 1. Endüstrideki Ticari ve Açık Kaynak Auto-Jumpcut Sistemlerinin Karşılaştırması

Otomatik sessizlik ve tekrar kesme (Auto-Jumpcut) problemi sektörde üç farklı teknolojik kuşakta çözülmüştür:

| Sistem / Ürün | Mimari Yaklaşım | Kelime Başı Boşluk (Attack) Çözümü | Cümle Sonu Koruma (Release) Çözümü | Zayıf Noktası |
| :--- | :--- | :--- | :--- | :--- |
| **TimeBolt / Recut / `auto-editor`** *(1. Kuşak: DSP / Genlik Kapısı)* | Çift eşikli **Histerezis** ($T_{\text{open}} > T_{\text{close}}$) + Asimetrik **Attack / Release** zarfı (`--margin 0.05s,0.15s`). | Ses $T_{\text{open}}$ eşiğini aştığı andan `40–60 ms` öncesinden kesimi bitirir; Whisper kaymasından etkilenmez. | Ses $T_{\text{close}}$ altına indikten sonra `120–180 ms` bekler (uzun Release). | Sert nefes alışlarını, öksürüğü ve masa tıkırtısını konuşma sanıp kesemez; fısıltı düzeyindeki cümle sonlarını yutabilir. |
| **Standart Whisper / Groq / Bulut STT Kesicileri** *(2. Kuşak: Ham STT Damgası)* | Autoregressive Cross-Attention DTW kelime zaman damgalarını (`word.start`, `word.end`) doğrudan kesim sınırı yapar. | Zayıf: BPE boşluk token'ı nedeniyle kelime başlarını `150–500 ms` erken başlatır (**Leading Silence Bleed**). | Zayıf: Uzun eklemeli Türkçe kelimelerde son alt-token kayar; kısık heceler kesilebilir. | Milisaniyelik jump-cut kurgusu için tek başına yetersizdir. |
| **Descript / Gling.ai / FireCut Pro / CrisperWhisper** *(3. Kuşak: Hibrit Zorunlu Hizalama + Sinirsel VAD)* | Metni büyük ASR modelinden alır; zaman damgalarını **CTC Zorunlu Hizalama** + **Çerçeve Bazlı VAD** + **Nefes Sınıflandırması** + **Bağlamsal Marj** ile yeniden hesaplar. | İlk fonemin akustik patlamasını `±20 ms` ile yakalar, önündeki nefesi ayıklayıp `~50 ms` sıkı giriş bırakır. | Son fonemin akustik bitişini ve cümle sonu noktalama bağlamını birleştirip `140–160 ms` doğal oda sönümlenmesi bırakır. | Tek bir kütüphane değil, 2–3 uzman katmanın orkestrasyonudur. |

---

## 2. Projeye Doğrudan Entegre Edilebilecek Açık Kaynak Kütüphanelerin Teknik Analizi

Sıfırdan sinyal işleme kodu yazmak yerine Python ekosisteminde doğrudan entegre edip özelleştirebileceğimiz **4 olgun açık kaynak kütüphane** incelenmiştir:

### 2.1. `stable-ts` (`jianfch/stable-ts` — MIT Lisansı)
- **Çalışma Prensibi:** Özellikle Whisper'ın kelime zaman damgası kaymalarını düzeltmek için geliştirilmiştir. İki kritik mod sunar:
  1. **Sıfır Yeniden-Transkripsiyon Modu (`WhisperResult` + `adjust_by_silence`):** Dışarıdan gelen herhangi bir kelime listesini (bizdeki **Gemini 3.5 Transcribe** veya **Groq Whisper** çıktısı) `WhisperResult` nesnesine sarar. Ses dalgasını kuantize eder (`q_levels=20`, `k_size=5`) ve **Silero VAD (`vad=True`)** maskesiyle kesiştirerek sessizliğin içine taşmış kelime başlangıçlarını gerçek ses sınırına iter, konuşma devam ederken erken kapanmış kelime sonlarını ise konuşma sonuna uzatır.
  2. **Akustik İyileştirme Modu (`refine` / `align`):** Halihazırda kurulu olan `faster-whisper` CTranslate2 motorunu kullanarak şüpheli bölgelerde token-ses hizalamasını iteratif olarak sıkılaştırır.
- **Avantajları:** Çok hafiftir, ek devasa bağımlılık istemez, Türkçe ve yabancı kelimelerde dil modeline takılmaz, tüm parametreleri (`vad_threshold`, `min_word_dur`, `q_levels`, ` nonspeech_error`) dışarıdan ayarlanabilir.

### 2.2. `ctc-forced-aligner` (`MahmoudAshraf97/ctc-forced-aligner` — MIT/BSD, Meta `MMS-300M-1130`)
- **Çalışma Prensibi:** Meta'nın **1.130 dilde** eğitilmiş `MMS-300M` akustik modelini kullanır. Bilinen metni (`transcript`) harflere ayırır (`uroman` normalizasyonu ile Türkçe `ç, ğ, ı, ö, ş, ü` + Arapça/İngilizce/Almanca özel isimleri tek çatıda destekler) ve `20 ms` çerçeve adımlı CTC emisyon matrisi üzerinde **Viterbi Trellis Decoding** çalıştırır:
  $$\hat{\pi} = \arg\max_{\pi \in \mathcal{B}^{-1}(Y)} \prod_{t=1}^{T} P(\pi_t \mid X_t)$$
  Burada $\mathcal{B}^{-1}(Y)$ hedef metin karakter dizisini üreten geçerli CTC yolları, $\epsilon$ (blank) token'ları ise kelimeler arası gerçek sessizliktir.
- **Avantajları:** Whisper'ın aksine dikkat (attention) bulanıklığı yoktur; `"Ve"`, `"Ama"`, `"Bu"` gibi tek heceli kelimelerin ilk harfini `±20 ms` doğrulukla sesin başladığı kareye çiviler. Üstelik **ONNX Runtime** (`AlignmentSingleton`) desteği sayesinde ağır PyTorch bağımlılığı olmadan dahi hızlı çalışabilir.
- **Dikkat Edilecek Kısıtı:** Eğer transkriptte ses dosyasında söylenen bir kelime eksikse, global Viterbi hizalaması komşu kelimelere kayabilir. Bu yüzden tüm 30 dakikalık videoyu tek parça sokmak yerine **cümle/ada bazlı pencereleme (Windowed Alignment)** ve `stable-ts` / `VAD` doğrulamasıyla birlikte kullanılmalıdır.

### 2.3. `WhisperX` (`m-bain/whisperX` — `mpoyraz/wav2vec2-xls-r-300m-cv7-turkish`)
- **Çalışma Prensibi:** Türkçe için HuggingFace üzerindeki `wav2vec2-xls-r-300m-cv7-turkish` modelini indirip segment bazlı CTC hizalaması yapar.
- **Neden Birincil Seçim Değil?**
  1. Konteynere `torch + torchaudio + transformers` (~3 GB) ek yük getirir.
  2. Yalnızca Türkçe karakter sözlüğüne sahip olduğu için videolarda sık geçen yabancı filozof/kavram isimlerinde (*Byung-Chul Han*, *Hildebrandt*, *Homo Deus*, *Bismillah*) karakter eşleşmesi düşebilir. `MMS-300M` (`ctc-forced-aligner`) ve `stable-ts` bu açıdan çok daha esnektir.

### 2.4. Çerçeve Bazlı `Silero VAD` (`faster_whisper.vad.get_vad_model`) + `auto-editor` Marj Matematiği
- **Çalışma Prensibi:** Konteynerimizde halihazırda kurulu olan `faster-whisper` paketi içinde `SileroVADModel` (`onnxruntime` tabanlı, ~2 MB) hazır bulunmaktadır!
  `model(audio_chunks)` doğrudan çağrıldığında her `512` örnek (`16 kHz`'de **`32 ms`**) için $p_{\text{speech}}(t) \in [0, 1]$ olasılık vektörü verir.
- **Kritik Üstünlüğü (Nefes vs. Fısıltı Ayrımı):**
  - Mikrofon önündeki sert bir nefes alışında geniş bant `RMS` yüksektir ama vokal kord harmonikleri olmadığı için $p_{\text{speech}}(t) \approx 0.03 - 0.15$ kalır!
  - Cümle sonundaki çok kısık bir Türkçe ekte (*"...yapabiliyoruz"*) ise `RMS` çok düşüktür ama formant yapısı korunduğu için $p_{\text{speech}}(t) \approx 0.45 - 0.92$ üretir!

---

## 3. Türkçe Fonetik ve Psikoakustik Literatür Bulguları

Türkçe konuşma videolarında "cümle tam bitmeden kesilme" sorununun tamamen sıfırlanması için literatürdeki iki dilbilimsel olgunun modele dahil edilmesi şarttır:

### 3.1. Cümle Sonu Enerji Çöküşü (*Prosodic Declination*)
Bildirim tümcelerinde akciğer alt-glottal basıncı cümle sonuna doğru azaldığından, cümle sonu hecesinin enerjisi $E_{\text{tail}}$ cümle başı enerjisine $E_{\text{head}}$ göre logaritmik olarak `15–25 dB` düşer:
$$20 \log_{10}\left(\frac{\text{RMS}_{\text{tail}}}{\text{RMS}_{\text{head}}}\right) \in [-25\text{ dB}, -12\text{ dB}]$$
**Çıkarım:** Global video medyanından hesaplanan sabit bir `low_thresh` ([DOK2 — Kök Neden 4](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)) matematiksel olarak yanlıştır. Sönümlenme eşiği **yalnızca o kelimenin/cümlenin son `1.2` saniyesindeki yerel konuşma enerjisi ve yerel gürültü tabanından (`local_noise_floor`)** hesaplanmalıdır.

### 3.2. Kelime Sonu Ötümsüzleşmesi (*Final Obstruent Devoicing*) ve Yüksek Frekanslı Sızıcılar
Türkçede kelime sonundaki `/b, c, d, g/` ünsüzleri ötümsüzleşerek `/p, ç, t, k/` olur; ayrıca eklerin büyük kısmı `/s, ş, z, r, k, t, m, n/` ile biter (*"-mış"*, *"-dir"*, *"-siniz"*, *"-acak"*, *"-mek"*).
- `/s, ş, f, h/` sızıcılarının ve `/p, t, k, ç/` patlama soluklarının (*aspiration*) enerjisinin **%85'i `2.500 Hz – 7.500 Hz` bandındadır** ve yüksek Sıfır Geçiş Oranı (`ZCR > 0.18`) üretir.
- Düşük frekanslı vokal enerjinin baskın olduğu standart `RMS` zarfında bu sesler görünmezdir.
- **Çıkarım:** `16 kHz` sinyale basit bir 1. dereceden yüksek geçiren fark filtresi ($y[n] = x[n] - 0.95 x[n-1]$ veya `2.5–7.5 kHz` FFT bandı) uygulanarak elde edilen `hf_rms_envelope` takip edildiğinde, cümle sonundaki `"ş"`, `"s"`, `"k"`, `"t"` harfleri oda gürültüsünden **4–10 kat daha belirgin** hale gelir!

---

## 4. Projemiz İçin Mimari Karar: Neden 3 Katmanlı Hibrit Motor?

Araştırma sonucunda tek bir araca körü körüne bağlanmak yerine, hazır kütüphanelerin en güçlü yanlarını birleştiren **3 Katmanlı Hibrit Mimari** seçilmiştir:

1. **Katman 1 — Hazır Kütüphane Hizalaması (`stable-ts` + Opsiyonel `ctc-forced-aligner` ONNX):**
   - Gemini/Groq'tan gelen kusursuz metni alır, `stable-ts` (`WhisperResult.adjust_by_silence(vad=True)`) ve sınır kelimelerde opsiyonel CTC zorunlu hizalama ile Whisper'ın `300–550 ms` başlangıç kaymasını temizler.
2. **Katman 2 — Konteyner İçi Hazır `Silero VAD` Olasılık Eğrisi (`32 ms`) + Türkçe Yüksek Frekans (`HF-RMS + ZCR`) Zarfı:**
   - Nefes alışlarını (`p_vad < 0.18`) konuşma başlangıcından ayırır; cümle sonundaki kısık heceleri ve ötümsüz ünsüzleri yerel adaptif eşikle yakalar.
3. **Katman 3 — `auto-editor` / `Descript` Tarzı Bağlama Duyarlı Asimetrik Marjlar + Üçlü Kilit + Retake Dikiş Birleştirme:**
   - Klip başında sıkı `55 ms` Attack + Retake sonrası artık boşluk süpürme; cümle sonunda ise **Üçlü Kilit (`max(Align, VAD, HF-Spectral)`) + `145 ms` doğal Release** uygular.

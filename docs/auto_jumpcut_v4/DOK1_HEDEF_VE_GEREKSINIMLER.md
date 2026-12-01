# DOK1 — Hedef ve Gereksinim Dokümanı: Hibrit Sıfır-Hata Auto-Jumpcut Motoru (Jump-Cut v4)

> **4'lü Dokümantasyon Seti Navigasyonu:**
> - **[DOK1 — Hedef ve Gereksinimler (Biz Ne Yapmak İstiyoruz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK1_HEDEF_VE_GEREKSINIMLER.md)** *(Şu an buradasınız)*
> - [DOK2 — Mevcut Kod Debug ve Akış Raporu (Şu Anki Sistem Nasıl Çalışıyor?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)
> - [DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması (Başkaları Nasıl Yapmış?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)
> - [DOK4 — Adım Adım Geliştirme Planı (Nasıl Geliştireceğiz?)](file:///d:/OtoEdit/OtoEdit/docs/auto_jumpcut_v4/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)

---

## 1. Yönetici Özeti ve Vizyon

OtoEdit'in mevcut otomatik sessizlik ve tekrar kesme hattı (`Jump-Cut v3` + `WordRefiner` + `TakeAligner`) genel kurgu akışında yüksek oranda başarılı çalışmakla birlikte, nihai render çıktılarında izleyici kulağının anında fark ettiği **iki kritik sınır hatası** üretmektedir:

1. **Klip Başlarında Gereksiz Ölü Boşluk Kalması (*Leading Dead-Air / Pre-Roll Drift*):** Bazı kesimlerden hemen sonra konuşmacı söze girmeden önce `250 ms – 650 ms` boyunca ekranda sessizce bekliyor veya derin nefes alıp boşluk bıraktıktan sonra konuşmaya başlıyor.
2. **Cümle Tam Bitmeden Erken Kesim (*Premature Sentence-End Cutoff*):** Özellikle konuşmacının cümle sonunda ses tonunu düşürdüğü (*Prosodic Declination*) veya kelimenin Türkçe ötümsüz ünsüzlerle (`-ş`, `-s`, `-k`, `-t`, `-p`, `-ç`, `-h`; örn. *"-mış"*, *"-tir"*, *"-acak"*, *"-iyoruz"*, *"-sınız"*) bittiği anlarda, son hece veya cümle sonu doğal yankısı bıçakla kesilmiş gibi yutuluyor.

**Bu geliştirmenin temel amacı:** Sıfırdan kırılgan sinyal kuralları icat etmek yerine, dünyada rüştünü ispatlamış açık kaynaklı hazır hizalama ve VAD kütüphanelerini (**`stable-ts` + `ctc-forced-aligner` (Meta MMS-300M ONNX) + Çerçeve Bazlı `Silero VAD` Olasılık Eğrisi**) Türkçe fonetik/spektral kuyruk koruyucusuyla birleştirerek **"Klip başında 0 gereksiz boşluk, cümle sonunda %0 kelime/hece yutma"** garantisi veren **Hibrit `Jump-Cut v4`** motorunu kurmaktır.

> [!IMPORTANT]
> Mevcut çalışan sistem (`dbd681a` commit'i olarak `origin/main` dalına yedeklenmiştir) silinmeyecektir. Yeni motor `JUMPCUT_ENGINE="v4"` yapılandırma bayrağıyla eklenecek; istenildiği an tek parametreyle `v3` ve `v4` çıktıları aynı video üzerinde yan yana kıyaslanabilecektir.

---

## 2. Çözülecek Somut Kullanıcı Problemleri

| Problem Kodu | Kullanıcının Gözlemlediği Hata | İzleyici Deneyimine Etkisi | Hedeflenen Yeni Davranış (`Jump-Cut v4`) |
| :--- | :--- | :--- | :--- |
| **P-01** | Klip başlarında bazen yarım saniyeye varan sessiz beklemeler kalıyor (özellikle `"Ve"`, `"Ama"`, `"Bu"`, `"Şimdi"`, `"Bir"` gibi kısa kelimelerle başlayan cümlelerde). | Kurgu hantal ve amatör hissettiriyor; jump-cut ritmi düşüyor. | Kısa veya uzun fark etmeksizin her kelimenin ilk gerçek fonem/ünsüz başlangıcı `±20 ms` hassasiyetle bulunacak ve kesim tam `50–55 ms` öncesinde bitecek. |
| **P-02** | Cümle başındaki sert nefes alışları bazen konuşma sanılıp klibin başında bırakılıyor (`nefes + 250 ms boşluk + konuşma`). | Kulaklıkla dinlerken rahatsız edici nefes patlamaları ve gecikmeli giriş oluşuyor. | Sinirsel `Silero VAD` kare olasılığı (`p_speech < 0.18`) ile nefes ve dudak sesleri gerçek fonasyondan ayrılacak; cümle önü ayrık nefes + boşluk kesilecek. |
| **P-03** | Bir `Retake` (hatalı tekrar) kesildikten hemen sonra yeni doğru cümlenin başında `200–390 ms` boşluk kalıyor. | Hatalı okuma silinse bile dikiş noktasında "takılma / duraksama" hissediliyor. | Retake kesimi ile sonraki korunan ilk kelimenin gerçek başlangıcı arasındaki tüm ölü boşluk (`< 0.40s` olsa bile) kesime dahil edilip dikiş sıfır boşlukla birleştirilecek (*Retake-Silence Seam Fusion*). |
| **P-04** | Konuşmacının sesinin alçaldığı cümle sonlarında son hece veya son harf (`-ş, -s, -k, -t`) tam bitmeden kesiliyor. | Cümle yarım kalmış, konuşmacının sözü ağzına tıkılmış gibi duyuluyor (en kritik kalite hatası). | **Üçlü Kilit Kuralı:** Kesim başlangıcı; `CTC/Stable-TS` bitişi, `Silero VAD` bitişi ve `Yüksek Frekans (2.5–7.5 kHz) + Yerel RMS` bitişinin **üçünün birden maksimumundan** önce başlayamayacak. |
| **P-05** | Son harf fiziksel olarak kurtarılsa bile `35 ms` sonra aniden kesildiği için cümle sonu "küt" diye kapanıyor. | Doğal konuşma kadansı bozuluyor; robotik/yapay kurgu hissi oluşuyor. | Cümle içi duraksamalarda sıkı (`65 ms`), **cümle sonlarında (`.?!` veya uzun durak) ise `140–160 ms` doğal akustik sönümlenme (Release)** payı bırakılacak. |

---

## 3. İş Paketleri (Work Packages)

### İP-1: Hazır Açık Kaynak Hizalama Katmanı Entegrasyonu (`HybridWordAligner`)
- `stable-ts` (`stable-whisper`) kütüphanesinin `WhisperResult` + `adjust_by_silence(vad=True)` ve `faster-whisper` tabanlı sınır sıkılaştırma yeteneklerinin mevcut STT zincirine ([transcriber.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/transcriber.py)) entegre edilmesi.
- Opsiyonel/hibrit ikinci kilit olarak `ctc-forced-aligner` (Meta `MMS-300M-1130` ONNX/PyTorch — Türkçe + Arapça/İngilizce/Almanca özel isim destekli) karakter bazlı Viterbi zorunlu hizalama adaptörünün eklenmesi.
- Mevcut Gemini 3.5 Transcribe ve Groq Whisper metin doğruluğunun ve hızının **%100 korunması** (yeniden transkripsiyon yapılmadan sadece zaman damgalarının ses dalgasına kilitlenmesi).

### İP-2: Yüksek Çözünürlüklü Çok-Bantlı Akustik ve Sinirsel VAD Analizi (`AudioAnalysis v2`)
- [audio_analysis.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/audio_analysis.py) içinde halihazırda çalışan Silero VAD modelinden yalnızca kaba kutuların değil, `32 ms` çözünürlüklü **ham konuşma olasılık dizisinin (`vad_probs: np.ndarray`)** çıkarılıp `AudioAnalysis` nesnesinde saklanması.
- Türkçe ötümsüz sızıcı/patlayıcı ünsüzleri (`/s, ş, ç, t, k, p, f, h/`) yakalamak için `10 ms` adımlı **Yüksek Frekans Enerji Zarfı (`hf_rms_envelope`: `2.5 kHz – 7.5 kHz`)** ve **Sıfır Geçiş Oranı (`zcr_envelope`)** dizilerinin tek geçişte (`vectorized NumPy FFT/diff`) hesaplanması (`22 dk` video için `< 0.4 sn` ek süre).
- STT ve hizalama motorlarının gürültü azaltıcı (`noisereduce`) tarafından kırpılmış ses yerine **orijinal dinamik aralıklı ses zarfına** göre son sınır doğrulaması yapmasının garanti altına alınması.

### İP-3: `Jump-Cut v4` Kesim Motoru, Üçlü Kilit ve Retake Dikiş Birleştirme (`SilenceDetector.detect_v4`)
- **Sıkı Klip Girişi (Tight Onset Snap):** Her korunan konuşma bloğunun ilk kelimesinde gerçek fonasyon başlangıcı (`p_vad >= 0.35` veya ünsüz patlaması) bulunarak kesim bitişinin `onset - 55 ms` noktasına kilitlenmesi.
- **Üçlü Kilit Cümle Sonu Koruması (Triple-Lock Offset Protection):** Cümle sonu kelimelerinde son sesin bittiği noktanın `max(aligner_end, vad_prob_end, local_spectral_end)` ile garantiye alınması ve cümle sonuna özel `145 ms` doğal sönümlenme (Release) payı verilmesi.
- **Retake-Silence Seam Fusion:** `RetakeDetector` / `TakeAligner` kesimleri ile bitişik korunan kelimeler arasındaki `< 0.40 sn` artık ölü boşlukların kesime katılarak klip başı boşluklarının sıfırlanması.

### İP-4: Yapılandırılabilirlik, Editör Uyumu ve Geriye Dönüş Güvenliği
- [config.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/config.py) üzerinden tüm eşiklerin (`JUMPCUT_ENGINE="v4"`, `JUMPCUT_V4_LEAD_MS=55`, `JUMPCUT_V4_CLAUSE_TRAIL_MS=65`, `JUMPCUT_V4_SENTENCE_TRAIL_MS=145`, `JUMPCUT_V4_MIN_CLAUSE_GAP_MS=420`, `JUMPCUT_V4_MIN_SENTENCE_GAP_MS=600`) dışarıdan kolayca değiştirilebilir olması.
- [editor.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/editor/editor.component.ts) içindeki **"Kesim Payı Ayarla"** (`cutStartOffsetMs`, `cutEndOffsetMs`, `baseStart`, `baseEnd`) özelliği ile %100 uyumlu çalışmaya devam etmesi.

---

## 4. Tasarım ve İş Kuralları (Değişmez İlkeler / Invariants)

1. **Değişmez Kural 1 — Sıfır Hece Yutma Garantisi (*Zero Syllable Truncation*):**
   Hiçbir otomatik `silence` kesimi; hizalayıcı kelimesi, `Silero VAD` (`p >= 0.20`) bölgesi veya kelimeye bitişik yerel yüksek frekans ünsüz enerjisi devam ederken başlayamaz. Şüphe durumunda sistem "kesmemeyi / 80 ms geç kesmeyi" tercih eder.
2. **Değişmez Kural 2 — Klip Başı Maksimum Boşluk Sınırı (*Tight Attack Ceiling*):**
   Bir `silence` veya `retake` kesiminden hemen sonra başlayan klipte, ilk duyulabilir konuşma fonemi/ünsüzü ile klip başlangıcı arasındaki sessizlik **en az `40 ms`, en fazla `85 ms`** olmalıdır (`300–600 ms` ölü beklemeler yasaktır).
3. **Değişmez Kural 3 — Bağlama Duyarlı Kadans (*Prosody-Aware Pacing*):**
   Cümle ortasındaki teknik takılma/duraksama kesimleri hızlı (`~65 ms` çıkış + `~50 ms` giriş = `~115 ms` toplam köprü), tamamlanmış cümle sonları (`.`, `!`, `?`, `:`) ise nefes alacak kadar doğal (`~145 ms` çıkış + `~55 ms` giriş = `~200 ms` toplam köprü) olmalıdır.
4. **Değişmez Kural 4 — Tık ve Patlama Sesi Yasağı (*Zero-Click Splicing*):**
   Tüm kesim kenarları yalnızca sessizliğin **içine** doğru (`15–25 ms` pencerede) sıfır geçiş / lokal minimum enerjisine oturtulmalı ve render aşamasındaki `10 ms` mikro-fade ([video_renderer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/render/video_renderer.py#L1014-L1020)) korunmalıdır.
5. **Değişmez Kural 5 — Güvenli Geri Dönüş (*Safe Rollback*):**
   `JUMPCUT_ENGINE="v3"` seçildiğinde sistem bugünkü `dbd681a` davranışını birebir üretmelidir; yeni kütüphanelerden herhangi biri ortamda yüklenemezse sistem çökmeden (`graceful fallback`) dahili çok-bantlı sinyal hizalayıcısına düşmelidir.

---

## 5. Kabul Kriterleri (Acceptance Criteria)

| Kriter ID | Ölçüt | Başarı Hedefi |
| :--- | :--- | :--- |
| **KK-01** | **Klip Başı Ölü Boşluk Testi (`Özgür İrade 3` - 22 dk gerçek video):** Kesim sonrası başlayan tüm kliplerde klip başı ile ilk akustik konuşma enerjisi arasındaki mesafe ölçümü. | Kliplerin **>= %99'unda** başlangıç boşluğu `40 ms – 90 ms` aralığında olmalı; `> 160 ms` ölü boşluk kalan klip sayısı **0** olmalı. |
| **KK-02** | **Cümle Sonu Kesilme Testi:** Nokta/soru/ünlem ile biten tüm cümlelerin son kelimesi sonrası bırakılan sönümlenme payı ve ünsüz bütünlüğü kontrolü. | Son hecesi veya son ünsüzü (`-ş, -s, -k, -t, -r, -z`) kesilen cümle sayısı **0** olmalı; cümle sonlarında `125 ms – 175 ms` doğal sönümlenme payı bulunmalı. |
| **KK-03** | **Retake Dikiş Testi:** `smart_retake` kesimlerinden hemen sonra başlayan korunan cümlelerin başlangıç boşluğu kontrolü. | Retake bitişi ile yeni cümlenin ilk kelimesi arasında kesilmeden unutulmuş `150 ms – 390 ms` artık boşluk sayısı **0** olmalı. |
| **KK-04** | **Performans Bütçesi:** 22 dakikalık (ham ~45 dk) bir videoda yeni hizalama + `Jump-Cut v4` analizinin toplam ek süresi. | GPU ortamında **<= 12 saniye**, yalnızca CPU ortamında **<= 35 saniye** ek analiz süresi. |
| **KK-05** | **Regresyon Testleri:** Mevcut birim ve entegrasyon testlerinin + yeni `Jump-Cut v4` sınır testlerinin durumu. | Tüm mevcut testler ve yeni eklenen akustik sınır testleri **%100 PASS** olmalı. |

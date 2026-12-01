# OtoEdit Devir Teslim Raporu ve Sonraki Faz Yol Haritası

**Tarih:** 2026-12-01  
**Aktif Çalışma Alanı:** `d:\OtoEdit\OtoEdit`  
**Önceki Kararlı Geri Dönüş Noktası (Baseline Commit):** `dbd681a`

---

## 1. Bu Oturumda Neler Yaptık? (Tamamlanan ve Doğrulanan İşler)

### 1.1. Jump-Cut v4 — Hibrit Sıfır-Hata Otomatik Kesim Motoru
Eski kesim motorunda yaşanan **"klip başlarında nefes/boşluk kalması"**, **"kelime başının/sonunun yutulması"**, **"retake kesimlerinde ötümsüz ünsüz sızıntısı (`felsefi` -> `f...`)"** ve **"kelime sonlarında yok denecek kadar cılız oda yankısı (mavi dip çubuklar) kalması"** sorunlarının tamamı kökten çözüldü:

- **4'lü Mimari Dokümantasyon Seti:** `docs/auto_jumpcut_v4/` altında hazırlandı:
  - `docs/auto_jumpcut_v4/DOK1_HEDEF_VE_GEREKSINIMLER.md`
  - `docs/auto_jumpcut_v4/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md`
  - `docs/auto_jumpcut_v4/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md`
  - `docs/auto_jumpcut_v4/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md`
- **Çok-Sensörlü Ses Analizi (`src/OtoEdit.PythonWorker/pipeline/audio_analysis.py`):**
  - `faster_whisper` içindeki `silero_vad_v6.onnx` modeliyle `32ms` çözünürlüklü `vad_probs` olasılık dizisi,
  - Türkçe ötümsüz ünsüzleri (`/ş, s, ç, t, k, p, f, h/`) yakalayan `10ms` çözünürlüklü ön-vurgulu (`y[n] = x[n] - 0.96*x[n-1]`) `hf_rms_envelope` ve `zcr_envelope` zarfları eklendi.
- **Hibrit Kelime Hizalayıcı (`src/OtoEdit.PythonWorker/pipeline/hybrid_word_aligner.py`):**
  - `_coarse_cluster_trim`: `> 0.65s` şişkin Whisper kelimelerinde gerçek konuşma kümesini seçer; eski `word_refiner` içindeki `-56 dB` (`zero_floor = 0.0015`) oda yankısı uzatmasını çalıştırmaz.
  - `AŞAMA 2` (İleri & Geri Onset Kilidi + Silero LSTM Isınma Koruması): `<= 0.65s` kısa kelimeler (`"Ve"`, `"Ama"`, `"Bu"`, `"için"`) dahil tüm kelimelerde ön nefesleri dışarıda bırakır; uzun sessizliklerden sonra (`16+ sn`) Silero VAD LSTM'in geç uyanması nedeniyle kelime başının (`"Arzu"`) kesilmesini `_is_contiguous_to_vad` ile engeller.
  - `AŞAMA 3A & 3B` (Yerel Prosodic Declination + Türkçe Ünsüz Kuyruk Kilidi + Geriye Doğru Cılız Yankı Kırpıcı): Kelimenin kendi tepe genliğine (`ref_speech_rms`) oranlı dinamik eşik sayesinde kısık cümle sonlarını ve ötümsüz ünsüzleri (`-ş, -s, -t, -k, -r`) `%100` korurken, gür kelimelerden sonra odada yankılanan `rms = 0.0012–0.0065` aralığındaki cılız mavi dip çubukları geriye doğru gerçek son harfe kadar kırpar.
  - `refine_retake_cuts`: İptal edilen retake kelimelerinin başındaki/sonundaki Whisper'ın kaçırdığı ötümsüz ünsüzleri (`"ffff-elsefi"`) korunan komşu kelime duvarına (`orig_e + 20ms`) çarpmadan sessizlik çukuruna genişleterek yutar.
- **Sessizlik Kesim Motoru v4 (`src/OtoEdit.PythonWorker/pipeline/silence_detector.py` & `config.py`):**
  - `JUMPCUT_ENGINE = "v4"`, `MIN_CLAUSE_GAP_MS = 240`, `MIN_SENTENCE_GAP_MS = 280`, `LEAD_MS = 35`, `CLAUSE_TRAIL_MS = 15`, `SENTENCE_TRAIL_MS = 25`.
  - Yapışık zaman damgalı (`w1.end == w2.start`) ölü boşlukları yakalayan ek akustik vadi tarayıcısı (Adım 2.5) eklendi.
  - `_protect_edges_v4`: Sağ kenarda `1.45s` geriye doğru kesintisiz konuşma yürüyüşü ve sol kenarda Whisper'ın transkriptte tamamen unuttuğu çok saniyelik cümleleri (`3371.7s–3374.9s` gibi) kesmeden cümle sonuna kadar koruyan `i1` yürüyüşü + global `p15` gürültü tabanı kilidi eklendi.

### 1.2. Tek Kulak Konuşma vs. Diğer Kulak Ses Efekti (Dual-Mono Pan Dengeleme)
- **Kök Neden:** Kablosuz yaka mikrofonunun (DJI Mic / Rode Wireless vb.) *Split Stereo* modunda tek vericiyle kayıt yapması sonucu konuşmanın yalnızca tek kanala (`FL: -15.4 dB`), boş alıcının ise diğer kanala (`FR: -73.9 dB`) yazılması; üzerine stereo SFX eklendiğinde bir kulaktan yalnızca efektlerin gelmesi.
- **Kalıcı Çözüm:** `AudioMixer.detect_single_ear_pan_filter` (`src/OtoEdit.PythonWorker/render/audio_mixer.py`) ile tek kanallı kayıtlar otomatik tespit edilip hem `video_renderer.py` hem de `analysis_consumer.py` (`_proxy.mp4`) içinde `pan=stereo|c0=c0|c1=c0` (veya `c1`) ile her iki kulağa eşitlendi (`FL = -17.84 dB`, `FR = -17.84 dB`).

### 1.3. Render'ın Yarıda (`13:34`) Kesilmesi Hatası (Mikrosaniye Boşluğu / `0.000s` Boş MKV)
- **Kök Neden:** 6 ondalıklı bir manuel kesim bitişi (`3210.568983`) ile 3 ondalıklı otomatik kesim başlangıcı (`3210.569`) arasındaki `17 mikrosaniyelik` farkın `VideoRenderer._get_keep_segments` içinde `(3210.569, 3210.569)` (`0.000s`, 0 kareli `seg_0299.mkv`) üretmesi ve FFmpeg `concat` birleştiricisinin 0 paketli dosyada EOF verip videoyu `814.8s` (`13:34`) noktasında sonlandırması.
- **Kalıcı Üçlü Koruma (`src/OtoEdit.PythonWorker/render/video_renderer.py` & `silence_detector.py`):**
  1. `_get_keep_segments`: `< 45ms` (1 video karesinden kısa) komşu kesim aralıklarını otomatik birleştirir ve `< 45ms` hiçbir korunan segment üretmez.
  2. `_cut_segments`: `< 40ms` segmentleri kesmez ve `ffprobe` kontrolünde `actual_dur < 0.030s` çıkan boş dosyaları `merge_concat.txt` listesine sokmaz.
  3. `SilenceDetector.detect_v4` (`snap_to_rt`): Otomatik sessizlik kesimlerini komşu manuel/retake kesimlerinin tam float değerine kenetler.
- **Birim Testleri:** `src/OtoEdit.PythonWorker/tests/test_jumpcut_v4.py` içindeki **9/9 test** başarıyla geçti.

### 1.4. Canlı Test Projesi Durumu (`Özgür İrade 3`)
- **Project ID:** `faf11068-62be-4ee8-afab-38b2794ae785`
- **PostgreSQL `edit_decision_lists`:** `versiyon = 73` (`744` kesim: `19` manuel, `121` retake, `604` v4 sessizlik; `139` katman, `8` geçiş, `128` SFX). Kırpılan kelime başı/sonu: `0 / 0`.
- **Tamamlanan Son Render:** MinIO `renders/faf11068-62be-4ee8-afab-38b2794ae785/581d3d2f-693f-466b-bf6c-0e62ff8bf30d.mp4` (`919.4 MB`, tam süre **`20:40` / `1240.14s`**, ses-görüntü tam senkron ve her iki kulak dengeli).

---

## 2. Şimdi Ne Yapıyorduk? (Sonraki Fazda Geliştirilecek 2 Yeni Özellik)

Bir sonraki oturumda OtoEdit'e doğrudan entegre edilecek **iki yeni üretken özellik** üzerinde çalışacağız. Büyük özellik geliştirmesine başlamadan önce çalışma alanı kurallarımız gereği (`GEMINI.md` Kural #2) gerekirse 4'lü dokümantasyon (`DOK1`–`DOK4`) veya kullanıcı yönlendirmesine göre tasarım netleştirmesi yapılacaktır.

### Özellik A: OtoEdit YouTube Açıklama, Bölüm (`Chapters`) ve Etiket Üreticisi
- **Amaç:** Kesilmiş nihai videonun sekans zaman çizgisini (`TimelineMapper.remap_transcript` + `keep_segments`) ve transkriptini analiz ederek tek tıkla kanalın yayın kimliğine birebir uygun YouTube açıklaması üretmek.
- **Zorunlu Yapısal Kriterler (Arayış Kanalı Standardı):**
  1. **Üst Etiket Satırı:** Videonun ana eksenini özetleyen 4 temel hashtag (örn. `#özgürirade #yapayzeka #kelam #felsefe`).
  2. **1. Paragraf (Çarpıcı Soru + Batı/Bilim/Modern Düşünce Hattı):** İzleyiciyi gündelik veya sarsıcı bir ikilemle yakalayan tek cümlelik derin açılış sorusu; hemen ardından *"Bu videoda, ..."* diyerek videoda geçen tüm deneyleri, düşünürleri ve kavramları akıcı, edebi ve akademik derinlikli bir dille özetleyen paragraf.
  3. **2. Paragraf (Hukuki/Felsefi Kriz + İslam Düşüncesi / Kelâm / Tasavvuf Sentezi ve Ahlaki İmtihan Sonucu):** Tartışmanın İslam düşünce tarihindeki karşılıklarını (Mevlânâ, Gazzâlî, İbn Rüşd, İbn Teymiyye, Eş'arî, Mâtürîdî, Bediüzzaman, Muhammed İkbal vb. — videoda hangileri geçiyorsa sadık kalarak) ve mutlak ilahi adalet / ahlaki imtihan vurgusunu birleştiren ikinci derin paragraf.
  4. **Kapanış Çağrısı (CTA):** Kanal adına özelleştirilebilir standart kapanış paragrafı (*"...videoyu beğenmeyi ve Arayış kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇"*).
  5. **Sabit Kanal / Kaynak Bağlantıları Bloğu:** Kullanıcının kanal/proje ayarlarında kaydedebileceği sabit bağlantılar (`Referans Eğitim YouTube Kanalı`, `Referans Eğitim Platformu` vb.).
  6. **Saniyesi Saniyesine Doğru `📌 Videonun Bölümleri:`:** Ham video zamanına göre **DEĞİL**, kesimler (`cuts`) ve geçişler (`xfade`) düşüldükten sonraki **nihai render sekans süresine** göre (`0:00` ile başlayan, ~15–22 bölümlü) otomatik hesaplanan zaman damgaları.
  7. **Alt SEO Etiket Bloğu:** 14–18 adet konuya ve düşünürlere özel hashtag.

### Özellik B: OtoEdit Düzenlenebilir Kapak (Thumbnail) Stüdyosu (Canva Benzeri Katmanlı Yapı)
Kullanıcının Canva'da kullandığı mevcut şablon ve görsel dil referans alınarak (`docs/youtube_aciklama_ve_kapak_referanslari/` altındaki 2 görsel):
- `docs/youtube_aciklama_ve_kapak_referanslari/kapak_ornek_1_ozgur_irade_2.jpg` (`BEYNİMİZ BİZDEN ÖNCE Mİ KARAR VERİYOR? / ÖZGÜR İRADE #2`)
- `docs/youtube_aciklama_ve_kapak_referanslari/kapak_ornek_2_canva_katman_yapisi.jpg` (`BENCE MANTIKSIZ! / MANTIK İLMİ NEDİR?` — Canva katman paneli açık halde)

**Tasarlanacak Kapak Stüdyosu Bileşenleri:**
1. **Videodan Otomatik En İyi Portre/Jest Karesi Seçimi + Arka Plan Silme (Sağdaki Konuşmacı Katmanı):**
   - Videonun korunan anlarından yüz netliği (blur skoru), yüz/bakış açısı, göz açıklığı ve el jesti (işaret parmağı, şakakta düşünme hareketi vb. MediaPipe / Face/Hand landmarks) puanlamasıyla en etkileyici 3–6 kareyi otomatik seçme (veya kullanıcının videonun istediği saniyesinden tek tıkla kare yakalaması).
   - Seçilen kareyi mevcut `BackgroundRemoverService` (`src/OtoEdit.PythonWorker/services/bg_remover.py`) ile otomatik dekupe edip (arka planı şeffaflaştırıp), cilt tonu/kontrast/keskinlik (`PS_ADJUST`) parlatmasıyla sağ tarafa **bağımsız bir katman** olarak koyma.
2. **AI Arka Plan Üretimi (Sol Metin Boşluklu Sinematik/Kavramsal Sahne):**
   - Videonun konusuna göre (örn. kukla ipleri + dijital beyin nöronları veya antik sütunlar + İslam/felsefe bilginleri silüetleri) sol tarafı metin okunabilirliği için koyu kontrastlı, sağ tarafı konuyu destekleyen yüksek çözünürlüklü arka plan üretimi (veya yeniden üret / değiştir seçeneği).
3. **Canva Tarzı Tam Düzenlenebilir Katman Editörü (`1920x1080` / `1280x720`):**
   - **Çerçeve Katmanları:** Dış sarı çerçeve + iç mavi/lacivert çerçeve (renk/kalınlık/aç-kapa düzenlenebilir).
   - **Eğik Ana Başlık Katmanları (`~ -5°` rotasyonlu bold tipografi):**
     - 1. Satır: Büyük beyaz kalın başlık (`BEYNİMİZ BİZDEN` / `BENCE`),
     - 2.–3. Satır: Büyük sarı (`#FFD600`) kalın vurgu başlığı (`ÖNCE Mİ KARAR VERİYOR?` / `MANTIKSIZ !`),
   - **Alt Şerit (Banner) Rozeti:** Eğik beyaz dikdörtgen şerit ve içindeki koyu kırmızı/bordo seri/konu alt başlığı (`ÖZGÜR İRADE #2` / `MANTIK İLMİ NEDİR?`).
   - **Tam Etkileşim:** Kullanıcı bu katmanların tamamını (arka plan, sağdaki dekupe insan, başlık satırları, beyaz şerit, çerçeve) ayrı ayrı seçip sürükleyebilmeli, büyütebilmeli, döndürebilmeli, metnini/fontunu/rengini değiştirebilmeli, başka bir video karesiyle değiştirebilmeli ve tek tıkla yüksek kaliteli `.png` / `.jpg` olarak indirebilmeli!

---

## 3. Referans YouTube Açıklama Örnekleri (Few-Shot Stil Kaynağı)

Yeni açıklama üretici modülün prompt ve şablon tasarımında doğrudan kullanılacak 3 onaylı referans metin:

### Örnek 1 (`Özgür İrade #1`)
```text
#özgürirade #determinizm #kelam #felsefe

Bir sabah uyanıp kahvenizi yudumlarken aldığınız o en sıradan karar, aslında 13,8 milyar yıl önceki Büyük Patlama anında çoktan belirlenmiş zorunlu bir emir mi; yoksa insan, kendi hikâyesinin ve ahlaki sorumluluğunun gerçek sahibi mi? Bu videoda, klasik fiziğin Laplace’ın Şeytanı ile kurduğu katı nedensel belirlenimcilikten Baruch Spinoza’nın Deus, sive Natura (Tanrı veya Doğa) geometrisine ve havaya fırlatılan taş metaforuna uzanıyor; "Sonuç Argümanı"nın yarattığı ahlaki çıkmazı Daniel Dennett’in bağdaşırcılığı, Harry Frankfurt’un sarsıcı mikroçip düşünce deneyi ve P.F. Strawson’ın "reaktif tutumlar" perspektifiyle mercek altına alıyoruz.

Batı felsefesini bölen bu gerilimin İslam düşünce tarihindeki çok daha yakıcı izdüşümlerini incelerken; insanı rüzgârdaki kuru bir yaprağa indirgeyen ve Emevîler döneminde siyasi bir istismar aracına dönüşen Cebriyye fatalizmi ile insanı kendi fiilinin bağımsız yaratıcısı (mûcid) ilan eden Mu'tezile (Kâdî Abdülcebbâr) arasındaki iki aşırı ucu tahlil ediyoruz. Bu büyük krizin karşısında Ehl-i Sünnet kelâmının kurduğu hakiki orta yolu; İmam Eş'arî’nin titreyen el örneği ve halk-kesb ayrımı, İmam Mâtürîdî’nin azm-i musammem, emr-i i'tibârî ve teklîf-i mâ lâ yutâkı reddeden dört basamaklı irade mimarisi, Bediüzzaman Said Nursi’nin daire-i esbâb, daire-i itikad ve şart-ı âdi (asansör ve kaptan) temsilleri üzerinden inşa ederek hayatın bir zorunluluk zindanı değil, her ruha özel takdir edilmiş bir ahlaki sınav sahnesi olduğunu ortaya koyuyoruz.

İnsanı hem kozmik dişliler arasında ezilen bir kukla olmaktan hem de sahte bir ilahlık iddiasından kurtaran bu derin tefekkür yolculuğunda videoyu beğenmeyi ve Arayış kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇

🔗 Referans ve Kaynak Bağlantıları:
👉 Referans Eğitim YouTube Kanalı: https://www.youtube.com/@rfrnscom
👉 Referans Eğitim Platformu: https://rfrns.com/

📌 Videonun Bölümleri:
0:00 Giriş: 13,8 Milyar Yıl Önce Belirlenen Kararlar ve Özgür İrade Sorunu
1:26 Klasik Fizik ve Laplace'ın Şeytanı: Nedensel Belirlenimcilik (Determinizm)
2:34 Baruch Spinoza'nın Katı Determinizmi: Deus, sive Natura ve Zorunluluğun Bilinci
4:05 Havaya Fırlatılan Taş Metaforu, Einstein ve Sub Specie Aeternitatis
4:53 Felsefenin Derin Çıkmazı: Sonuç Argümanı ve Ahlaki Sorumluluk Krizi
5:41 Bağdaşırcılık (Compatibilism) Hamlesi ve Daniel Dennett
6:21 Harry Frankfurt'un Mikroçip Deneyi ve "Alternatif İmkânlar İlkesi"nin Çöküşü
8:22 P.F. Strawson: Ahlaki Sözleşme ve Gündelik Hayatta "Reaktif Tutumlar"
9:21 İslam Düşüncesinde Büyük Kırılma: Cebriyye ve Rüzgârdaki Kuru Yaprak
10:37 Kaderin Siyasi İstismarı: Emevîler ve Toplumu Uyuşturan Fatalizm
11:25 Akli İsyan: Mu'tezile Ekolü, Kâdî Abdülcebbâr ve Husün-Kubuh İlkesi
12:36 Mu'tezile'nin Aşırı Ucu: İnsanın Kendi Fiilinin Yaratıcısı (Mûcid) Olması
13:37 Ehl-i Sünnet'in Orta Yolu: İmam Eş'arî, Titreyen El Örneği ve Halk-Kesb Ayrımı
15:10 İmam Mâtürîdî'nin Dengeli Sentezi ve İradenin Dört Basamağı (Azm-i Musammem)
17:27 Teklîf-i Mâ Lâ Yutâkın Reddi, İlm-i Zarûrî ve Emr-i İ'tibârî Tespiti
19:33 Bediüzzaman Said Nursi: Daire-i Esbâb, Daire-i İtikad ve Şart-ı Âdi Temsilleri
21:25 Cüz'î İrade ve Kadere İman Dengesi: Kibri Dizginlemek ve Bahaneden Kaçmak
22:26 Büyük Hesaplaşma: Zorunluluk Zindanı mı, Ahlaki Sınav Sahnesi mi?
24:15 Seçilmemiş Şartlar (Soru Kâğıdı), Cüz'î İrade (Cevaplar) ve Mutlak İlahi Adalet
26:35 Gelecek Bölümde Neler Var? (Libet, Sapolsky, Kuantum ve Doğu Bilgeliği)
28:35 Kapanış ve Referans Eğitim Platformu

#özgürirade #determinizm #kelam #felsefe #kader #spinoza #laplace #maturidi #eşari #mutezile #cebriyye #bediüzzaman #kaderrisalesi #islamfelsefesi #arayış #referanseğitim
```

### Örnek 2 (`Özgür İrade #2`)
```text
#özgürirade #nörobilim #kelam #felsefe

Bilim insanları kafatasınızı açıp siz henüz parmağınızı oynatmaya karar vermeden 7 saniye önce hangi butona basacağınızı ekranda görseydi; vicdan, erdem, sevap ve günah nereye giderdi, yoksa nörobilimin "özgür irade öldü" iddiası her ruha özel biçilen o kusursuz sınav kâğıdını okumaktan aciz materyalist bir yanılgı mıdır? Bu videoda, Benjamin Libet’in 1983’teki hazırlık potansiyeli deneyinden Chun Siong Soon ve John-Dylan Haynes’in kararları saniyeler öncesinden okuyan fMRI bulgularına, Robert Sapolsky ve Alex O'Connor gibi radikal deterministlerin insanı "freni patlamış bozuk bir arabaya" indirgeyen biyolojik karantina modeline ve Daniel Dennett’in iradesizlik inancının yarattığı ahlaki çöküş uyarısına uzanıyor; "beyin sizden önce karar veriyor" iddiasını Aaron Schurger’in stokastik nöral gürültü keşfi, bizzat Libet’in ortaya koyduğu free won't (bilinçli veto ve fren yetkisi) mekanizması ile John Conway ve Simon Kochen’in kuantum dünyasındaki Özgür İrade Teoremi perspektifiyle mercek altına alıyoruz.

Modern laboratuvar kılığına bürünmüş bu yeni Cebriyeciliğin İslam düşünce tarihindeki sarsıcı karşılıklarını incelerken; Mevlânâ Celâleddîn-i Rûmî’nin Mesnevî’deki bahçe hırsızı kıssası, pişmanlık ve haya duygusunun sunduğu vicdani şahitlik, elma temsili ve insan nefsinin başarıyı sahiplenip günahı biyolojisine yıkan çifte standardını tahlil ediyoruz. Fizik yasaları ve biyolojik kuşatma karşısında insanın hakiki failliğini kuran düşünce köprülerini; İbn Rüşd’ün içsel istidâd ile esbâb-ı hâriciyye uyumu, İmam Gazzâlî’nin İhyâu Ulûmi’d-Dîn’de havâtır ve meyil basamaklarıyla çözümlediği muhtârun fî sûreti mecbûr tespiti, İbn Teymiyye’nin "kaderi kaderle savuşturma" sorumluluğu ve Muhammed İkbal’in Hudî (dinamik benlik) metafiziği üzerinden inşa ederek; ıztırârî kader (sınav soruları), meyelân, şart-ı âdi (padişahın gemisi ve dümen temsili) ve zor şartlarda katlanan manevi katsayı ilkeleriyle hayatın mekanik bir eşitlik değil, mutlak ilahi adalet üzerine kurulu bir ahlaki imtihan olduğunu ortaya koyuyoruz.

İnsanı hem freni patlamış biyolojik bir makine olmaktan hem de suçunu hormonlarına ve genlerine yıkan tembel bir kadercilikten kurtaran bu derin tefekkür yolculuğunda videoyu beğenmeyi ve Arayış kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇

🔗 Referans ve Kaynak Bağlantıları:
👉 Referans Eğitim YouTube Kanalı: https://www.youtube.com/@rfrnscom
👉 Referans Eğitim Platformu: https://rfrns.com/

📌 Videonun Bölümleri:
0:00 Giriş: 7 Saniye Önceden Okunan Kararlar ve Biyolojik Determinizm İddiası
0:55 Benjamin Libet Deneyi (1983) ve Beyindeki "Hazırlık Potansiyeli"
1:24 Soon ve Haynes'in fMRI Deneyi (2008): Bilinçten Önceki Sinyaller
2:16 Robert Sapolsky, "Bozuk Araba" Metaforu ve Biyolojik Karantina Modeli
3:15 İradesizlik İnancının Ahlaki Yıkımı ve Daniel Dennett'in Tespiti
3:53 Nörobilimin Mutfağından İtiraz: Aaron Schurger ve Stokastik Nöral Gürültü
4:57 Libet'in Göz Ardı Edilen Kavramı: Free Won't (Bilinçli Veto / Fren Yetkisi)
5:52 Kuantum Mekaniği ve Conway–Kochen "Özgür İrade Teoremi"
6:42 Modern Cebriyecilik ve Mevlânâ'nın Mesnevî'sindeki Bahçe Hırsızı Kıssası
8:16 Vicdani Şahitlik (Pişmanlık ve Haya) ve Hâlî Hakikat Olarak Elma Temsili
9:28 Nefsin Ahlaki Çifte Standardı: Başarı Benim, Günah Hormonlarımın mı?
10:10 Doğa Yasaları ve İrade Uyumu: İbn Rüşd, İstidâd ve Esbâb-ı Hâriciyye
11:16 İmam Gazzâlî'de Kararın Anatomisi: Havâtır, Meyil ve Muhtârun fî Sûreti Mecbûr
12:30 İbn Teymiyye: Hakiki Fail İnsan ve "Kaderi Kaderle Savuşturmak"
13:17 Muhammed İkbal ve Hudî (Dinamik Benlik) Metafiziği
14:10 Iztırârî Kader (Sınav Kâğıdı) ve Cüz'î İrade (Ahlaki Cevaplar)
15:12 Padişahın Gemisi ve Dümen Temsili: Meyelân ve Şart-ı Âdi Sırrı
17:00 Mekanik Eşitlik Değil Mutlak İlahi Adalet: Zor Şartlar ve Manevi Katsayı
18:35 Gelecek Bölümde Neler Var? (Gözetim Algoritmaları, Zuboff, Girard ve Byung-Chul Han)
20:26 Kapanış ve Referans Eğitim Platformu

#özgürirade #nörobilim #determinizm #kelam #felsefe #kader #libet #sapolsky #kuantum #mevlana #gazali #ibnrüşd #muhammedikbal #islamfelsefesi #arayış #referanseğitim
```

### Örnek 3 (`Özgür İrade #3` — Bu Oturumda Üretilen Metin)
```text
#özgürirade #yapayzeka #kelam #felsefe

Elinizdeki akıllı telefonda aşağı doğru kaydırdığınız o video, tek tıkla satın aldığınız o ürün ya da bir anda kapıldığınız o siyasi öfke gerçekten sizin hür iradeniz miydi; yoksa Silikon Vadisi sunucularındaki bir algoritma, dün gece zihninize ektiği yapay bir arzunun meyvesini mi topluyor? Özgür İrade üçlememizin bu son bölümünde, Fransız düşünür René Girard’ın "romantik yalan" ve üçgensel (mimetik) arzu teorisinden Luke Burgess’in sosyal medya akışlarını devasa bir "mimetik reaktöre" benzettiği ince ve kalın arzular ayrımına, Jack Dorsey’in keşif algoritmalarının artık doğrudan özgür iradeyi hedef aldığı itirafından Shoshana Zuboff’un Gözetim Kapitalizmi Çağı’nda tanımladığı "davranışsal artı" ve Orwell’in Büyük Birader’ini aşan Big Other kuşatmasına uzanıyor; Karen Yeung’un kişiye özel görünmez "hiper dürtme" (hypernudge) kuramı, Daniel Susser’in örtük manipülasyonu, Brett Frischmann ve Evan Selinger’in "insanın makineleşmesi" tehlikesini ölçen Tersine Turing Testi, Byung-Chul Han’ın Psikopolitika’daki "kapısı açık hücre" metaforu, Tristan Harris’in "beyin sapına hücum" tespiti, Prof. Dr. Tülin Erdem’in çerçeveleme ve seçim mimarisi örnekleri ile psikolojideki "tercih körlüğü" deneylerini mercek altına alıyoruz.

İnsanı "hacklenebilir biyokimyasal bir algoritmaya" indirgeyen Yuval Noah Harari’nin Veriizm iddiasını ve bunun adalet sistemlerindeki tehlikeli yansımalarını; Mireille Hildebrandt’ın "Kod yasa mıdır?" sorusu, Philipp Hacker’ın dijital sözleşmelerdeki "rıza illüzyonu", Luciano Floridi’nin bilişsel yorgunluk analizi ve Prof. Dr. Zafer Zeytin’in yapay zekâ karşısında insanı hukuk öznesi kılan "kusur yeteneği" ilkeleriyle tahlil ediyoruz. "Teknoloji beynimizi hackledi, ben çaresiz bir kurbanım" diyerek sorumluluktan kaçan dijital Neo-Cebriyecilik tuzağına karşı Mevlânâ Celâleddîn-i Rûmî ve İbn Teymiyye’nin hakiki faillik çağrısını hatırlatıyor; cüz’î irademizi koruyacak üç sarsılmaz zihinsel kaleyi İmam Gazzâlî’nin havâtır kapısında nöbet ve bilinçli duraksama filtresi, Benjamin Libet’in free won’t (son 200 milisaniyedeki bilinçli veto) keşfiyle yankılanan İmam Mâtürîdî’nin kesb ve azm-i musammem öğretisi ("algoritma dürtüyü fısıldar fakat mühür senin elindedir") ve Muhammed İkbal’in geçmiş istatistikleri yıkan dinamik Hudî (benlik) metafiziği üzerinden inşa ederek, çağımızın dijital kuşatmasının her ruha özel takdir edilmiş bir sınav kâğıdı olduğunu ve ağırlaşan şartlarda korunan her vicdanlı tercihin mutlak ilahi adalet terazisinde manevi katsayısını katladığını ortaya koyuyoruz.

İnsanı hem algoritmaların otomatik pilotta çalışan bir veri nesnesi olmaktan hem de suçunu ekranlara ve kodlara yıkan dijital bir kadercilikten kurtaran bu derin tefekkür yolculuğunda videoyu beğenmeyi ve Arayış kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇

🔗 Referans ve Kaynak Bağlantıları:
👉 Referans Eğitim YouTube Kanalı: https://www.youtube.com/@rfrnscom
👉 Referans Eğitim Platformu: https://rfrns.com/

📌 Videonun Bölümleri:
0:00 Giriş: Ekranlardaki Seçimlerimiz Hür İrade mi, Algoritmik Kurgu mu?
0:44 René Girard, "Romantik Yalan" ve Üçgensel (Mimetik) Arzu
1:28 Luke Burgess: Keşfet Akışı, "Mimetik Reaktör" ve İnce–Kalın Arzular
2:15 Jack Dorsey'in İtirafı: İfade Özgürlüğünden Özgür İrade Krizine
3:04 Shoshana Zuboff, Gözetim Kapitalizmi ve Orwell'den Big Other'a Geçiş
4:28 Karen Yeung ("Hiper Dürtme") ve Daniel Susser'de Örtük Manipülasyon
6:03 Frischmann ve Selinger: İnsanın Makineleşmesi ve "Tersine Turing Testi"
7:08 Sürtünmesiz Tasarım Tuzağı, Otomatik Pilot ve Cüz'î İradenin Nefes Alanı
7:48 Byung-Chul Han ve Psikopolitika: Dijital Akıllı İktidar ve Kapısı Açık Hücre
9:16 Tristan Harris: "Beyin Sapına Hücum", Kertenkele Beyni ve Bildirim Kancaları
10:22 Seçim Mimarisi ve Çerçeveleme Etkisi: Prof. Dr. Tülin Erdem ve Organ Bağışı Deneyi
11:29 Reçel Deneyi ("Tercih Körlüğü"), Beyin-Bilgisayar Arayüzü ve Daralan Fren Süresi
13:05 Yuval Noah Harari, Homo Deus, Veriizm ve "Hacklenebilir İnsan" İddiası
13:55 Mireille Hildebrandt ("Kod Yasa mıdır?") ve Mahkemelerde Algoritmik Önyargı
14:46 Philipp Hacker ("Rıza İllüzyonu"), Luciano Floridi ve Prof. Dr. Zafer Zeytin ("Kusur Yeteneği")
16:09 Dijital Neo-Cebriyecilik Tuzağı, Mevlânâ ve İbn Teymiyye'de Hakiki Faillik
17:02 1. Zihinsel Kale: İmam Gazzâlî, Havâtır Kapısında Nöbet ve Bilinçli Duraksama
17:42 2. Zihinsel Kale: Benjamin Libet (Free Won't) ve İmam Mâtürîdî'de Kesb ile Azm-i Musammem
18:39 3. Zihinsel Kale: Muhammed İkbal, Dinamik Hudî (Benlik) ve Öngörülemez Ahlak Hamlesi
19:17 Üçlemenin Özeti: Çağımızın Sınav Kâğıdı, Manevi Katsayı ve Mutlak İlahi Adalet
20:16 Kapanış ve Referans Eğitim Platformu

#özgürirade #yapayzeka #algoritma #kelam #felsefe #kader #gözetimkapitalizmi #renegirard #zuboff #byungchulhan #harari #gazali #maturidi #muhammedikbal #islamfelsefesi #arayış #referanseğitim
```

---

## 4. Geliştirici İçin Önemli Altyapı Hatırlatmaları
1. **Redis EDL Önbelleği (`EdlManager.cs:45`):** `.NET API` proje EDL verisini `edl:{projectId}` anahtarıyla Redis'te önbelleğe alır. Doğrudan PostgreSQL üzerinden `edit_decision_lists` güncellendiğinde mutlaka `docker exec otoedit-dev-redis sh -c "redis-cli --scan --pattern '*<projectId>*' | xargs -r redis-cli DEL"` çalıştırılmalıdır.
2. **PythonWorker Kod Yenileme:** `otoedit-dev-worker` konteyneri `src/OtoEdit.PythonWorker` dizinini `/app` olarak bind-mount eder; consumer thread'leri sürekli çalıştığı için kod değişikliklerinden sonra `docker restart otoedit-dev-worker` yapılmalıdır.
3. **Mevcut Görsel/Arka Plan Altyapısı:** Yeni geliştirilecek Kapak (Thumbnail) Stüdyosu için `src/OtoEdit.PythonWorker/services/bg_remover.py` (`BackgroundRemoverService` — arka plan silme, sticker konturu, Photoshop renk/keskinlik ayarları) ve `src/OtoEdit.PythonWorker/render/pillow_graphics_engine.py` (`PillowGraphicsEngine` — yüksek çözünürlüklü tipografi/rozet üretimi) hazır durumdadır ve doğrudan genişletilebilir.

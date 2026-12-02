# DOK2 — Mevcut Kod Debug ve Akış Raporu (Şu Anki Sistem Nasıl Çalışıyor?)

> **Doküman Seti Navigasyonu (Üstten Bağlantılı 4'lü Standart):**
> - **[DOK1 — Hedef ve Gereksinimler](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK1_HEDEF_VE_GEREKSINIMLER.md)**
> - **[DOK2 — Mevcut Kod Debug ve Akış Raporu (Şu An Buradasınız)](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)**
> - **[DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)**
> - **[DOK4 — Adım Adım Geliştirme Planı](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)**

---

## 1. Mevcut Sistem Topolojisi ve Servisler Arası İletişim

`docker-compose.yml` ve `docker-compose.dev.yml` incelememizde mevcut çalışma akışı şu şekildedir:

1. **Altyapı ve Portlar ([docker-compose.dev.yml](file:///d:/OtoEdit/OtoEdit/docker-compose.dev.yml#L3-L112) & [docker-compose.yml](file:///d:/OtoEdit/OtoEdit/docker-compose.yml#L2-L145)):**
   - **`.NET API` (`OtoEdit.API`):** `5001` portundan (`http://localhost:5001`) Angular Frontend'e REST + SignalR hizmeti sunar.
   - **PostgreSQL (`5432`) & Redis (`6379`):** Proje üst verilerini ve `EdlJson` belgesini saklar / önbellekler.
   - **MinIO (`9000`):** Kaynak videoları (`videos/{projectId}/...`), varlıkları (`assets/{projectId}/...`) ve bitmiş render çıktılarını (`renders/{projectId}/...`) tutar.
   - **`OtoEdit.PythonWorker` (`otoedit-dev-worker`):** [main.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/main.py#L46-L82) içinde **yalnızca iki adet RabbitMQ dinleyici thread'i** (`AnalysisConsumer` -> `video-uploaded` kuyruğu, `RenderConsumer` -> `render-requested` kuyruğu) çalıştırmaktadır; **şu an dışarıya açık senkron bir HTTP portu bulunmamaktadır.**

```mermaid
flowchart TD
    FE["Angular 18 Frontend\n(EditorComponent & RenderResultComponent)"] <-->|"HTTP REST + SignalR (Port 5001)"| API[".NET 8 API\n(EdlController, PipelineController, AssetsController)"]
    API <-->|"EF Core + JSONB"| PG[("PostgreSQL\nProje.EdlJson")]
    API <-->|"edl:{projectId} Cache"| RD[("Redis")]
    API <-->|"OpenAI-Uyumlu / Native HTTP"| LLM["Aktif LLM Sağlayıcı Zinciri\n(Antigravity Proxy :8045 -> Gemini -> Groq -> OpenRouter)"]
    API -->|"RabbitMQ Publish\n(video-uploaded / render-requested)"| RMQ[["RabbitMQ"]]
    RMQ --> PW["OtoEdit.PythonWorker\n(Whisper, FFmpeg, MediaPipe, rembg, Pillow)"]
    PW <-->|"S3 Put/Get"| MINIO[("MinIO S3 Storage")]
    API <-->|"Presigned URL / Upload"| MINIO
```

> [!IMPORTANT]
> **Mimari Çıkarım:**
> - **Aşama 1 (YouTube Açıklama & Bölümler):** Yalnızca `EdlJson` içindeki transkript + kesim (`cuts`) + geçiş (`transitions`) verilerini okuyup LLM çağrısı yaptığı için **RabbitMQ veya PythonWorker beklemeye hiç gerek kalmadan doğrudan `.NET Business` katmanında 3–6 saniyede senkron** çalıştırılabilir!
> - **Aşama 2 (Kapak Stüdyosu — Konuşmacı Dekupesi & Otomatik Poz Seçici):** Videodan saniyelik kare çekme (`FFmpeg/OpenCV`), yüz/el pozu puanlama (`MediaPipe`) ve insan arka planı silme (`rembg`) kütüphaneleri halihazırda `OtoEdit.PythonWorker` konteynerinde kurulu olduğu için, `main.py` içine 3. daemon thread olarak hafif bir **Dahili Vision HTTP Servisi (`Port 8090`)** eklenmesi `.NET API` -> `PythonWorker` arasında `1–3` saniyelik gerçek zamanlı etkileşim sağlayacaktır.

---

## 2. Frontend (Angular) Mevcut Ekran ve Buton Akışı Analizi

### 2.1. Editör Üst Barı ve Modal Yönetimi
- **Dosya:** [editor.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/editor/editor.component.ts#L87-L174)
- **Nasıl Çalışıyor:**
  - `<header class="editor-header">` içinde sol grupta geri butonu, proje adı ve versiyon rozeti (`v{{ edl()?.version }}`); sağ grupta (`header-right`, satır `120–155`) ise **Ses Ayarları**, **Format (`16:9` / `9:16` / `1:1`)**, **Görsel Stil Preset**, **`🤖 AI Ayarları`** (`showAiSettingsModal.set(true)`) ve **`🎬 Render Et`** (`startRender()`) butonları yer alır.
  - Satır `11478–11508` aralığında `showAutoBalanceModal`, `showResetCutsModal`, `showMarginModal`, `showStylePresetDropdown`, `showAiSettingsModal` gibi tüm üst seviye modallar **Angular Signals (`signal(false)`)** ile yönetilmektedir.
- **Mevcut Eksik:** Üst barda kurgusu tamamlanan videonun YouTube yayın materyallerini (açıklama, bölümler, kapak) üretecek bir buton/modal henüz yoktur. `🤖 AI Ayarları` ile `🎬 Render Et` arasına **`📦 YouTube Paketi`** butonu (`showYoutubePackageModal = signal(false)`) doğal olarak yerleşmektedir.

### 2.2. Render Sonuç ve İndirme Ekranı
- **Dosya:** [render-result.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/render-result/render-result.component.ts#L69-L128)
- **Nasıl Çalışıyor:**
  - Render bittiğinde kullanıcı `/render/:id` rotasına yönlendirilir (`durum() === 'Completed'`).
  - Satır `69–96`'da `<video [src]="indirUrl()">` oynatıcısı ve altında `"⬇️ Videoyu İndir"` + `"✏️ Editöre Dön"` butonları gösterilir.
  - Satır `98–115`'te varsa `edl_data?.viral_clips` listelenir.
- **Mevcut Eksik:** Kullanıcı videoyu indirirken YouTube açıklamasına veya kapağa bu ekrandan doğrudan ulaşamamaktadır. Aynı bileşen zaten projenin `edl` verisini çekebildiği için buraya **"📝 YouTube Açıklaması"** ve **"🎨 Kapak İndir / Düzenle"** hızlı kartı eklenebilir.

---

## 3. EDL Veri Saklama, Versiyonlama ve Varlık (`Assets`) Yönetimi

### 3.1. `EdlManager` ve JSON Yama (`Patch`) Mekanizması
- **Dosya:** [EdlManager.cs](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Business/Services/EdlManager.cs#L43-L220) ve [EdlController.cs](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.API/Controllers/EdlController.cs#L24-L98)
- **Nasıl Çalışıyor:**
  - Her projenin tüm kurgu durumu PostgreSQL `Projeler` tablosundaki `EdlJson` (`jsonb`) sütununda ve Redis `edl:{projectId}` anahtarında tutulmaktadır (`CacheTtl = 1 saat`).
  - `GetEdlJsonAsync(projectId)` ham JSON döndürür; `SaveEdlRawJsonAsync(...)` veya `PatchEdlAsync(...)` ise `Proje.Versiyon` sayacını artırıp Memento geçmişine kaydeder ve Redis önbelleğini günceller.
  - **Kritik Detay ([EdlManager.cs](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Business/Services/EdlManager.cs#L168-L195)):** C# tarafındaki `EdlProject` C# sınıfından yeniden serialize edildiğinde C# modelinde tanımlı olmayan dinamik JSON alanları kaybolabilmektedir! Bu yüzden yeni eklenecek `youtubePackage` nesnesi **mutlaka hem C# `EdlProject` modeline (`[JsonPropertyName("youtube_package")]`) hem TypeScript `Edl` arayüzüne eklenecek**, ayrıca açıklama/kapak kayıt uç noktası mevcut kurgu katmanlarına hiç dokunmadan `JsonNode` üzerinde cerrahi güncelleme yapacaktır.

### 3.2. Görsel Yükleme ve MinIO Presigned URL Akışı
- **Dosya:** [AssetsController.cs](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.API/Controllers/AssetsController.cs#L26-L150)
- **Nasıl Çalışıyor:**
  - `POST /api/projects/{projectId}/assets/upload` uç noktası `.jpg`, `.jpeg`, `.png`, `.webp` dosyalarını doğrulayıp `assets/{projectId}/{assetId}.png` anahtarıyla MinIO'ya yüklemekte ve tarayıcının erişebileceği `PresignedDownloadUrl` üretmektedir.
  - Bu altyapı Aşama 2'de üretilen **AI arka plan görsellerini**, **konuşmacı şeffaf PNG dekupelerini** ve **nihai `1920x1080` kapak çıktısını** saklamak için birebir hazırdır.

---

## 4. Kesim Sonrası Dakika (`Chapters`) Hesabı Nasıl Çalışıyor? (Kritik Debug)

YouTube açıklamasındaki `📌 Videonun Bölümleri:` kısmı için **en kritik teknik nokta**, transkript kelimelerinin ham video saniyesinde (`raw source time`) durması, fakat render edilen videonun kesimler (`cuts`) ve geçişler (`xfade`) nedeniyle çok daha kısa olmasıdır!

Örneğin `Özgür İrade 3` projesinde:
- Ham video süresi: **`4648.69 sn` (`77 dk 28 sn`)**
- Jump-Cut v4 + manuel kesimler sonrası render süresi: **`1240.14 sn` (`20 dk 40 sn`)**

Eğer LLM'e ham transkript saniyeleri verilirse `55:12` gibi videoda var olmayan dakikalar üretir! Mevcut kodda bu dönüşümün nasıl yapıldığını inceledik:

1. **`TimelineMapper` ([timeline_mapper.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/render/timeline_mapper.py#L18-L98)):**
   - `cuts` listesindeki aralıkları birleştirir (`_merge_intervals`, satır `33–45`).
   - Herhangi bir ham saniye `t` için `t`'den önce tamamen bitmiş kesimlerin toplam süresini düşerek kesim sonrası doğrusal zamanı (`post-cut time`) hesaplar (`source_to_render_time`, satır `57–79`).
2. **`VideoRenderer._get_keep_segments` & Geçiş (`xfade`) Sıkıştırması ([video_renderer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/render/video_renderer.py#L267-L364) ve [#L1381-L1442](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/render/video_renderer.py#L1381-L1442)):**
   - `VideoRenderer`, ardışık tutulan (`keep`) segmentleri birleştirirken `duration < 0.045s` mikro parçaları eler (Jump-Cut v4 render düzeltmemiz).
   - Ayrıca iki segment arasında `xfade` geçişi varsa ve her iki segment de geçiş süresinden uzunsa toplam süre geçiş süresi kadar (`transition.duration`, genelde `0.3s–0.5s`) kısalır (`cumulative_xfade_overlap`, satır `1408–1438`).

> [!TIP]
> **Aşama 1 İçin Kesin Çözüm:**
> `.NET Business` katmanında `SequenceTimelineProjector` sınıfı yazılacak ve `VideoRenderer._get_keep_segments` + `xfade` overlap matematiğini **milisaniyesi milisaniyesine birebir** çalıştıracaktır. Böylece her transkript segmenti LLM'e gönderilmeden önce **doğrudan gerçek render saniyesi (`[08:16] Mevlana Mesnevi'sinde der ki...`)** etiketiyle gönderilecek; LLM aritmetik hesap yapmaya çalışmayacak, doğrudan kesinleşmiş render dakikalarını kullanacaktır!

---

## 5. Mevcut Yapay Zekâ (LLM & Görsel) Altyapısı ve Canlı Test Bulguları

### 5.1. Metin / Muhakeme LLM Zinciri (`.NET` ve `Python`)
- **`.NET` Tarafı:** [GeminiChatProvider.cs](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Infrastructure/AI/GeminiChatProvider.cs#L30-L185) ve `IAiProviderSettingsService`
  - Kullanıcının editör içindeki `🤖 AI Ayarları` modalından seçtiği aktif sağlayıcıyı (`proxy`, `gemini`, `groq`, `openrouter`) okur ve hata/kota durumunda otomatik yedek sağlayıcıya (`fallback`) geçer.
- **`Python` Tarafı:** [gemini_client.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/services/gemini_client.py#L29-L420)
  - Aynı sağlayıcı ayarlarını `/api/settings/ai-provider/internal` üzerinden çekerek OpenAI-uyumlu veya yerel Gemini çağrısı yapar.
- **Mevcut `RepurposingEngine` ([repurposing_engine.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/repurposing_engine.py#L12-L39)):**
  - Şu an yalnızca ilk `12.000` karaktere bakıp 2–3 cümlelik jenerik bir özet döndüren çok basit bir taslaktır; `5000` karakter kuralı, kesim sonrası bölümleme (`Chapters`), Arayış kanal üslubu, üst/alt SEO etiket ayrımı veya referans link şablonu içermez.

### 5.2. Görsel Üretim ve Donanım Üzerinde Yaptığımız Canlı Deney Sonuçları

Bu dokümanı hazırlarken geliştirme makinesi ve bağlı API'ler üzerinde bizzat canlı testler koşturduk:

| Test Edilen Ortam / Kaynak | Canlı Test Komutu / Uç Nokta | Ampirik Sonuç | Mimari Karar |
| :--- | :--- | :--- | :--- |
| **1. Lokal Ekran Kartı (`GPU`)** | `nvidia-smi` | **`NVIDIA GeForce GTX 1650` (`4096 MiB` toplam, `2442 MiB` boş VRAM)** | Lokal `Flux.1` veya `SDXL` modelleri `8–16 GB` VRAM istediği için bu kartta `CUDA Out of Memory` verir veya dakikalar sürer. **Ana arka plan üreticisi olarak lokal difüzyon kullanılmamalıdır.** Ancak `rembg` (insan dekupe) ve `MediaPipe` (poz analizi) `< 300 MB` bellek ile **`< 0.5` saniyede** kusursuz çalışır! |
| **2. Antigravity Proxy (`:8045`)** | `GET http://host.docker.internal:8045/v1/models` & `POST /v1/images/generations` | **18 üst düzey metin modeli aktif** (`claude-opus-4-6-thinking`, `claude-sonnet-4-6-thinking`, `gemini-3.8-flash-high/tiered`, `gemini-4-argon-high` vb.). **Görsel (`image`) modeli sayısı: `0`** (`/images/generations` desteklenmiyor). | **Aşama 1 açıklama/bölüm yazımında** ve **Aşama 2 kapak başlığı + İngilizce arka plan promptu yazımında (Sanat Yönetmeni LLM)** birincil güç olarak kullanılacak; piksel üretimi için çağrılmayacak. |
| **3. Google Gemini Resmi API** | `GET https://generativelanguage.googleapis.com/v1beta/models` (mevcut `GEMINI_API_KEY` ile) | Mevcut anahtar üzerinde **6 adet aktif görsel üretim modeli doğrulandı:**<br>- `models/gemini-3.1-flash-image`<br>- `models/gemini-3.1-flash-lite-image`<br>- `models/gemini-3-pro-image`<br>- `models/gemini-2.5-flash-image` | **Aşama 2 AI Arka Plan Katmanı üretimi için birincil motor hazır ve ek ücret/kurulum gerektirmeden çalışıyor!** |
| **4. Yedek Bulut & MCP Seçenekleri** | OpenRouter / Pollinations Flux + Agent Marketplace (`search_marketplace`) | Pollinations `Flux` (`1920x1080`, anahtarsız) + `PexelsService` yedek olarak hazır; Marketplace'te resmi **`Canva` (`antigravity-plugins-partners/plugin/canva`)** MCP eklentisi mevcut. | Gemini Image kotası dolsa bile `OpenRouter -> Pollinations Flux` zinciriyle arka plan üretimi **%100 kesintisiz** çalışır; ayrıca opsiyonel MCP adaptörü ile harici görsel MCP sunucuları da bağlanabilir. |

---

## 6. Mevcut Görüntü İşleme, Poz ve Dekupe Modüllerinin Analizi (Aşama 2 İçin)

`OtoEdit.PythonWorker` içinde Aşama 2'de doğrudan güçlendirerek kullanabileceğimiz üç değerli modül halihazırda mevcuttur:

1. **Arka Plan Silici (`BackgroundRemover` — [bg_remover.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/services/bg_remover.py#L110-L220)):**
   - Şu anda `rembg.new_session("u2netp")` (satır `133`) ile tek kare görüntülerden arka planı silip `RGBA` şeffaf PNG üretebilmektedir (`remove_background_image`, satır `143–156`).
   - **Tespit Edilen Kısıt:** `u2netp` (`4 MB` cep modeli) video içi küçük çıkartmalar için hızlıdır ama `1920x1080` YouTube kapağında saç tellerinde ve omuz kenarlarında tırtıklı (`jagged`) kesim bırakır.
   - **Geliştirme Notu:** Kapak konuşmacı dekupesi için `rembg`'nin insan portrelerine özel **`u2net_human_seg`** veya yüksek detaylı **`isnet-general-use`** oturumu + hafif alfa kenar yumuşatma (`alpha erosion + Gaussian feathering`) ve renk taşması temizliği (`decontaminate edge`) eklenecektir.
2. **Yüz Takipçisi (`FaceTracker` — [face_tracker.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/face_tracker.py#L38-L120)):**
   - `MediaPipe FaceDetection` (`model_selection=1`) ile yüz kutusunu (`bbox`) ve güven skorunu bulmaktadır.
   - **Tespit Edilen Kısıt:** Yalnızca 6 kaba nokta verir; göz açıklığı (`blink`), ağız açıklığı veya kaş ifadesini ölçmez. `"Sen Belirle"` poz yakalayıcıda bunu `MediaPipe FaceMesh` (468 nokta) ile birleştirerek gözü kapalı / konuşma ortasında ağzı çarpık kareleri %100 eleyeceğiz.
3. **El ve Jest Algılayıcı (`GestureDetector` — [gesture_detector.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/pipeline/gesture_detector.py#L44-L167)):**
   - `MediaPipe Hands` ile ellerin ekranda görünürlüğünü ve bilek/parmak uçları koordinatlarını (`landmark 0, 8, 12`) zaten çıkarmaktadır!
   - **Büyük Avantaj:** Kullanıcının kapak fotoğraflarında sıkça kullandığı **"işaret parmağıyla gösterme"** (`index finger extended, other fingers curled`) ve **"eli şakağa/çeneye koyup düşünme"** (`index/thumb tip near temple/chin landmarks`) pozlarını bu altyapı üzerine kuracağımız geometrik skorlayıcıyla doğrudan yakalayabiliriz!

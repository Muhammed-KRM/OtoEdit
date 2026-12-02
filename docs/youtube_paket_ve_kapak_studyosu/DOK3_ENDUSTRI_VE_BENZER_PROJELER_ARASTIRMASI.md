# DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması (Başkaları Nasıl Yapmış?)

> **Doküman Seti Navigasyonu (Üstten Bağlantılı 4'lü Standart):**
> - **[DOK1 — Hedef ve Gereksinimler](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK1_HEDEF_VE_GEREKSINIMLER.md)**
> - **[DOK2 — Mevcut Kod Debug ve Akış Raporu](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)**
> - **[DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması (Şu An Buradasınız)](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)**
> - **[DOK4 — Adım Adım Geliştirme Planı](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)**

---

## 1. AŞAMA 1 Araştırması: YouTube SEO Açıklama, Etiket ve Kurgu-Senkron Bölüm (`Chapters`) Sistemleri

### 1.1. YouTube Resmi Ayrıştırıcı (`Parser`) ve Keşfet Algoritması Kuralları

YouTube Studio ve arama/öneri motorunun açıklamaları nasıl ayrıştırdığı endüstri dokümantasyonu ve açık kaynak araçlarla incelendiğinde 5 kesin teknik kural öne çıkmaktadır:

1. **5.000 Karakter Sert Sınırı:** YouTube Data API v3 (`snippet.description`) boşluklar, satır sonları (`\n`) ve çok-baytlı UTF-8/UTF-16 emojiler (`📌`, `🔗`, `👉`, `👇`) dahil **tam 5.000 byte/karakter** sınırını aşan istekleri reddeder (YouTube Studio web arayüzü de kaydet butonunu kilitler). Güvenli üretim hedefi **`3.500 – 4.750` karakter**, sert üst güvenlik eşiği **`4.950` karakterdir**.
2. **Üstteki İlk 3 Etiket (`Above-Title Hashtags`) ve İlk 150 Karakter (`Above the Fold`):**
   - Açıklamada yer alan ilk 3 hashtag (konumdan bağımsız, ancak en üste yazıldığında hem düzenli görünür hem anında okunur) video başlığının üstünde tıklanabilir mavi kategori rozetleri olarak sergilenir.
   - İlk metin paragrafının açılış cümlesi (`120–160` karakter) Google ve YouTube arama sonuçlarında önizleme (`snippet`) olarak gösterilir; bu nedenle güçlü anahtar kelimeler içeren merak uyandırıcı soru cümlesi tıklama oranını (`CTR`) ciddi ölçüde artırır.
3. **Toplam Hashtag Tavanı (`Over-Tagging Penalty`):**
   - YouTube Yardım Merkezi kuralına göre bir açıklamada **60'tan fazla hashtag** varsa YouTube **tüm hashtag'leri tamamen yok sayar** ve videoyu spam şüphesiyle geri plana atabilir. VidIQ ve TubeBuddy verilerine göre optimum keşfet sinyali **toplam 12–20 adet yüksek alakalı hashtag** (üstte 3–4 ana kategori, en altta 12–16 özel kavram/düşünür etiketi) ile alınmaktadır.
4. **YouTube `Chapters` (Video Bölümleri) Aktivasyon Şartları:**
   - İlk zaman damgası **birebir `0:00`** (veya `00:00`) olmalıdır (`0:01` yazılırsa YouTube oynatıcı çubuğundaki bölüm çizgileri devreye girmez!).
   - En az **3 bölüm** bulunmalı ve zaman damgaları **kesin artan sırada (`strictly ascending`)** olmalıdır.
   - Her bölümün süresi **en az `10 saniye`** olmalıdır (`t_{i+1} - t_i >= 10s`).

### 1.2. Descript, Premiere Pro ve VidIQ Kurgu Sonrası Zaman Damgalarını Nasıl Çözüyor?

Sıradan YouTube özetleyiciler bitmiş MP4 dosyasını tekrar Whisper ile transkribe eder. Oysa **Descript** ve **DaVinci Resolve / Premiere Pro** gibi kurgu tabanlı (`NLE`) sistemler bunu yeniden STT çalıştırmadan çözer:

| Yaklaşım | Nasıl Çalışır? | Sorun / Avantaj |
| :--- | :--- | :--- |
| **Ham Transkripti LLM'e Verip "Kesimleri Düş" Demek** | LLM'e ham saniyeler ve kesim aralıkları metin olarak verilir. | **Başarısız:** LLM'ler yüzlerce kesimin kümülatif süresini toplarken aritmetik hata yapar; bölümler videoda 1–3 dakika kayar. |
| **Deterministik Sekans Projeksiyonu + Segment İndeksleme (Descript Modeli — Seçilen Yaklaşım)** | Önce kod tarafında her tutulan (`kept`) cümlenin **kesim ve `xfade` sonrası kesin render saniyesi** hesaplanır ve her cümleye `[S#14 | 02:16]` kimliği verilir. LLM ya doğrudan bu gerçek saniyeyi ya da `segmentIndex` değerini seçer; son metin üretilirken zaman damgası deterministik olarak kod tarafından basılır. | **%100 Sıfır Kayma Garantisi:** LLM yalnızca anlamsal konu geçişini ve zengin başlığı belirler; saniye hesabı matematiksel olarak kesindir ve `0:00` / `>= 10s` kuralları kod tarafından garanti edilir. |

---

## 2. AŞAMA 2 Araştırması: Yapay Zekâ Görsel Üretim Yöntemleri (Lokal vs. API vs. MCP)

Kullanıcımızın özellikle araştırılmasını istediği **Lokal Model**, **Bulut API**, **Proxy** ve **MCP (Model Context Protocol)** seçeneklerini hem sektördeki benzer projeler (**Pikzels**, **VidIQ Thumbnail Maker**, **Canva Magic Media**, **ComfyUI**) hem de kendi donanımımız (`GTX 1650 4 GB VRAM`) açısından karşılaştırdık:

### 2.1. Neden "Tek Parça AI Kapak" Değil de "AI Arka Plan + Katmanlı Kompozisyon"?

Sektörde ilk nesil AI kapak araçları (`DALL-E 3` veya `Midjourney` ile tek seferde tüm kapağı çizdirenler) şu 3 sebeple başarısız olmuştur:
1. **Türkçe Tipografi Bozulması:** Difüzyon modelleri `ÖZGÜR İRADE`, `MANTIK İLMİ NEDİR?`, `Ğ, Ş, İ` gibi Türkçe harflerde harf yutma veya font tutarsızlığı yaşar.
2. **Yüz Yabancılaşması (`Uncanny Valley`):** Konuşmacının yüzünü AI ile yeniden çizmek (`img2img` / `LoRA`) izleyiciye yapay görünür; gerçek videodan kesilmiş organik jest/mimik YouTube'da çok daha yüksek güven ve tıklama (`CTR`) sağlar.
3. **Sonradan Düzenlenememe:** Tek parça görselde *"yazıyı biraz sola kaydırayım, arka planı biraz daha bulanıklaştırayım"* dediğinizde tüm resmi baştan üretmek gerekir.

Bu nedenle **Canva Magic Studio**, **Photopea AI** ve **Polotno** gibi modern endüstri liderleri **Hibrit Katmanlı Mimari** kullanır: AI yalnızca **yazısız, sinematik konsept arka planı (`Layer 1`)** üretir; konuşmacı dekupesi, eğik şeritler, çerçeveler ve keskin vektörel metinler ayrı katmanlar halinde üstüne bindirilir.

### 2.2. Görsel Üretim Motorlarının Karşılaştırmalı Analizi

| Seçenek | Teknoloji / Örnek | Üretim Süresi | Kalite (`16:9` Konsept Arka Plan) | Avantajlar | Kısıtlar & Projemiz İçin Sonuç |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Lokal Difüzyon (Yerel GPU)** | `SDXL Turbo`, `Flux.1-schnell` (`diffusers` / `ComfyUI`) | `4 GB` VRAM'de çalışmaz / CPU offload ile `90–240 sn` | Yüksek (`Flux`), Orta (`SD 1.5`) | İnternetsiz ve ücretsiz çalışır. | Mevcut `GTX 1650 (4 GB VRAM)` kartta `SDXL/Flux` bellek aşımı (`OOM`) verir. **Birincil motor olamaz**; ancak ayarlara opsiyonel `Lokal ComfyUI / A1111 URL (http://localhost:7860)` kancası bırakılabilir. |
| **2. Google Gemini Native Image API** | `gemini-3.1-flash-image` / `gemini-2.5-flash-image` / `gemini-3-pro-image` | **`3 – 7 sn`** | **Çok Yüksek** (Nöron ağları, antik filozoflar, sembolik metaforlarda üstün kavramsal anlama) | Projede zaten tanımlı `GEMINI_API_KEY` ile **6 model şu an canlı çalışıyor**, ek kurulum gerektirmez, `16:9` en-boy oranını doğrudan destekler. | Günlük/dakikalık API kotası dolabilir -> **Birincil (`Primary`) Motor olarak seçildi.** |
| **3. OpenRouter / Pollinations Flux API** | `black-forest-labs/flux.1-schnell` / Pollinations `flux` (`1920x1080`) | **`4 – 9 sn`** | **Çok Yüksek** (Sinematik ışık ve alan derinliği) | OpenRouter anahtarıyla veya Pollinations üzerinden **sıfır API anahtarıyla** kesintisiz çalışır. | Yoğun saatlerde birkaç saniye ek bekleme olabilir -> **Kesintisiz Yedek (`Fallback`) Motor olarak seçildi.** |
| **4. Antigravity Proxy (`:8045`)** | `claude-sonnet-4-6` / `gemini-3.8-flash-high` | `1 – 3 sn` (Metin) | Görsel (`image`) uç noktası yok (`0` model) | Üst düzey edebi ve görsel yönetmenlik zekâsı var. | Piksel üretemez -> **Sanat Yönetmeni (`Art Director`) olarak kapak başlıklarını ve İngilizce arka plan promptunu üretmek için kullanılacak.** |
| **5. MCP (Model Context Protocol) Sunucuları** | **a)** IDE'de `Canva MCP` (`antigravity-plugins-partners/plugin/canva`)<br>**b)** Uygulama içi `MCP Image Client` (`Replicate/Fal/ComfyUI MCP`) | `5 – 12 sn` | Bağlanan MCP sunucusuna göre değişir | Standart protokol ile yarın yeni bir görsel servisi çıktığında kod değiştirmeden bağlanabilir; Canva MCP ile tasarımlar kullanıcının Canva hesabına da aktarılabilir. | Canva dış bir platformdur; OtoEdit'in kendi içinde bağımsız çalışması esastır -> **OtoEdit kendi yerleşik katman editörüne sahip olacak, ayrıca arka plan sağlayıcı listesine opsiyonel `MCP Görsel Sunucusu` adaptörü eklenecek.** |

---

## 3. Etkileşimli Katman Editörü (`Canvas Engine`) Karşılaştırması

Aşama 2'de Angular 18 (`Signals`) içinde Canva gibi her katmanı sürükleyip döndürebildiğimiz, arka plan bulanıklığını (`blur`) kaydırıcıyla değiştirebildiğimiz ve `1920x1080` çıktı alabildiğimiz tuval motoru için 3 büyük açık kaynak/endüstri kütüphanesini karşılaştırdık:

| Kriter | **Konva.js (`konva`)** 🏆 | **Fabric.js (`v6`)** | **Polotno SDK** |
| :--- | :--- | :--- | :--- |
| **Mimari & Angular 18 Uyumu** | Saf TypeScript `Stage -> Layer -> Group -> Shape/Text/Image` sahne grafiği; Angular `Signal` state'i ile sıfır çakışma ile çalışır (`~150 KB`). | Nesne tabanlı klasik Canvas sarmalayıcı; metin düzenlemede güçlü ancak filtre ve çoklu katman gruplamada daha ağır. | Canva klonu hazır UI ama **React (`MobX/BlueprintJS`)** bağımlıdır ve ticari lisans/filigran kısıtı vardır. |
| **Döndürme & Boyutlandırma (`Handles`)** | Yerleşik `Konva.Transformer` ile Canva'daki mor/mavi seçim çerçevesi, köşe ölçekleme ve döndürme tutamacı kutudan hazır çıkar. | Yerleşik kontrol noktaları vardır, özelleştirmesi orta zorluktadır. | Hazır gelir (ancak React gerektirir). |
| **Canlı Arka Plan Bulanıklığı (`Blur`)** | `Konva.Filters.Blur` + `blurRadius(0..40)` ve `Konva.Filters.Brighten / Contrast` doğrudan arka plan katmanında donanım hızlandırmalı çalışır. | `fabric.filters.Blur` WebGL bağlamı düşerse (GTX 1650 tarayıcı limiti) sorun çıkarabilir. | Konva tabanlıdır (Polotno da altyapıda Konva.js kullanır!). |
| **Eğik Şerit + Çok Renkli Konturlu Metin** | `Konva.Text` üzerinde `stroke`, `strokeWidth`, `fillAfterStrokeEnabled: true` (konturun harfin içini boğmaması için hayati özellik!) ve `shadowBlur` yerel olarak desteklenir. | `paintFirst: 'stroke'` destekler. | Destekler. |
| **`1920x1080` Yüksek Kalite Export** | Ekranda `960x540` önizlenirken `stage.toDataURL({ pixelRatio: 2 })` ile anında gerçek `1920x1080` keskin PNG/JPEG üretir! | `toDataURL({ multiplier: 2 })` destekler. | Destekler. |

> [!TIP]
> **Seçilen Teknoloji — `Konva.js`:** Canva benzeri tasarım editörlerinin (Polotno dahil) endüstri standardı çekirdeği olan **`Konva.js`**, lisans kısıtı olmaması, Angular 18 ile pürüzsüz çalışması, `fillAfterStrokeEnabled: true` sayesinde YouTube kapaklarındaki kalın dış konturlu sarı/beyaz başlıkları kusursuz çizmesi ve tek satırda canlı arka plan `Blur` filtresi sunması nedeniyle en doğru mühendislik seçimidir.

---

## 4. Literatür Araştırması: "Sen Belirle" Otomatik Poz Yakalayıcı & İnsan Dekupesi

### 4.1. Videodan En Etkileyici Kapak Karesini Seçme (Netflix AVA & Song et al. Modeli)

**Netflix AVA (*Automated Visuals Aesthetic*)** makalesi ve Yale/Yahoo araştırmacılarının (*Song et al., "To Click or Not To Click: Automatic Selection of Beautiful Thumbnails from Videos"*) çalışmaları, yüksek tıklama getiren insanlı kapak karelerinin rastgele değil, çok kriterli bir estetik/jest skoru ile seçildiğini göstermektedir.

Projemizdeki `MediaPipe FaceMesh + MediaPipe Hands + OpenCV` altyapısına uyarlayacağımız **Bileşik Poz Skoru ($S_{\text{pose}}$)** formülü:

$$S_{\text{pose}}(f) = w_1 \cdot Q_{\text{sharp}}(f) + w_2 \cdot Q_{\text{face}}(f) + w_3 \cdot Q_{\text{expr}}(f) + w_4 \cdot Q_{\text{gesture}}(f) - P_{\text{defect}}(f)$$

Burada her bir terimin matematiksel karşılığı:
1. **Netlik ve Hareket Bulanıklığı Filtresi ($Q_{\text{sharp}}$):** Yüz bölgesi (`face ROI`) üzerinde **Laplacian Varyansı** ($\text{Var}(\nabla^2 I)$) hesaplanır. Konuşmacı elini veya başını hızlı sallarken oluşan hareket bulanıklığı elenir.
2. **Göz Açıklığı ve Konuşma Ortası Ağız Kusuru Cezası ($P_{\text{defect}}$):**
   - **Göz Açıklık Oranı (`EAR - Eye Aspect Ratio`):** `EAR < 0.19` olan yarı-kapalı/kırpma anındaki kareler doğrudan elenir ($P_{\text{defect}} = \infty$).
   - **Ağız Açıklık Oranı (`MAR - Mouth Aspect Ratio`):** Konuşurken `"o / u / a"` harflerinde ağzın garip/aşırı açık yakalandığı kareler (`MAR > 0.42`) cezalandırılır; kararlı kapalı veya hafif doğal açık ifadeler ödüllendirilir.
3. **Bakış Açısı ve İfade Canlılığı ($Q_{\text{face}}, Q_{\text{expr}}$):**
   - Başın kameraya dönüklüğü (`yaw < 22°`, `pitch < 18°`) ve kaş-göz mesafesindeki odaklanma/merak ifadesi (`eyebrow raise delta`) yüksek puan alır.
4. **İkonik El ve Jest Bonusu ($Q_{\text{gesture}}$ — Arayış Kanal İmza Pozları!):**
   - Kullanıcımızın referans kapaklarında görülen iki imza jest `MediaPipe Hands` 21 eklem noktasıyla özel bonus alır:
     - **İşaret Parmağı Vurgusu (*Özgür İrade #2* pozu):** İşaret parmağı açık ($d(\text{wrist}, \text{index\_tip}) > 1.35 \cdot d(\text{wrist}, \text{middle\_tip})$) ve el göğüs/omuz hizasındaysa **+35 bonus puan**.
     - **Şakak / Çene Tefekkür Pozu (*Mantık İlmi Nedir?* pozu):** İşaret veya başparmak ucu şakak (`temple`) veya çene (`chin`) yüz noktalarına yakın mesafedeyse **+35 bonus puan**.
   - Adayların hep aynı saniyeden seçilmemesi için **Zaman İçi Maksimum Olmayan Bastırma (`Temporal NMS`, min `20 sn` aralık)** uygulanarak videonun farklı yerlerinden en iyi **5 farklı poz** kullanıcıya sunulur.

### 4.2. Portre Dekupe (`Human Matting`) Kalitesini Artırma

Mevcut `bg_remover.py` içindeki `u2netp` (`4.7 MB`, `320x320` giriş çözünürlüklü) yerine kapak stüdyosunda:
1. **`isnet-general-use` veya `u2net_human_seg` (`1024x1024` / insan odaklı segmentasyon):** Saç kıvrımları, sakal kenarı, gömlek yakası ve parmak aralarını çok daha keskin ayırır.
2. **Kenar Renk Arındırma (`Foreground Color Decontamination`) ve Alfa Yumuşatma:** Stüdyo arka planındaki mavi/gri fon renginin konuşmacının saç/omuz dış piksellerine sızmasını (`blue halo`) engellemek için 1–2 piksellik morfolojik kenar yumuşatma ve iç piksel rengi yayma (`inpaint/erode alpha border`) uygulanır. Böylece koyu veya ışıklı AI arka plan üstüne konduğunda konuşmacı sanki stüdyoda özel çekilmiş gibi temiz durur.

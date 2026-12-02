# DOK1 — Hedef ve Gereksinimler Dokümanı (Biz Ne Yapmak İstiyoruz?)

> **Doküman Seti Navigasyonu (Üstten Bağlantılı 4'lü Standart):**
> - **[DOK1 — Hedef ve Gereksinimler (Şu An Buradasınız)](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK1_HEDEF_VE_GEREKSINIMLER.md)**
> - **[DOK2 — Mevcut Kod Debug ve Akış Raporu](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)**
> - **[DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)**
> - **[DOK4 — Adım Adım Geliştirme Planı](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)**

---

## 1. Vizyon ve İki Aşamalı Yol Haritası

OtoEdit şu anda ham bir konuşma videosunu alıp Jump-Cut v4 sessizlik/retake temizliği, B-Roll yerleşimi, ses miksajı ve son MP4 render işlemlerini uçtan uca tamamlamaktadır. Ancak kurgusu biten bir videoyu YouTube'a yüklerken içerik üreticisinin (özellikle **Arayış** kanal formatında) her video için manuel yaptığı iki büyük iş yükü kalmaktadır:

1. **Videoya Özel SEO Uyumlu YouTube Açıklaması, Etiketler ve Saniyesi Saniyesine Bölümler (`Chapters`) Yazmak**
2. **Videonun Konusuna Uygun Arka Plan + Videodan Kesilmiş İlgi Çekici Konuşmacı Pozu + Çok Katmanlı Tipografi İçeren Kapak (`Thumbnail`) Tasarlamak**

Kullanıcı kararı doğrultusunda bu iki özellik **sıralı 2 aşama halinde** geliştirilecektir:

```mermaid
flowchart LR
    A["AŞAMA 1 (Önce Geliştirilecek)\nAkıllı YouTube Açıklama,\nEtiket & Saniyeli Bölüm Üreticisi"] --> B["Aşama 1 Test & Kullanıcı Onayı\n(5000 Karakter Kuralı + Kesim Sonrası Dakikalar)"]
    B --> C["AŞAMA 2 (Aşama 1 Bitince Başlayacak)\nKatmanlı Yapay Zekâ Kapak Stüdyosu\n& Otomatik Poz Yakalayıcı"]
```

> [!IMPORTANT]
> **Sıralı Geliştirme Kuralı:** Önce **Aşama 1** uçtan uca kodlanıp canlı bir proje üzerinde doğrulanacak ve tamamen bitirilecektir. **Aşama 2** kodlamasına yalnızca Aşama 1 tamamlandıktan sonra geçilecektir. Ancak her iki aşamanın veri modeli (`edl.youtubePackage`), menü yerleşimi ve teknik mimarisi baştan birbiriyle tam uyumlu tasarlanmıştır.

---

## 2. Menü ve Kullanıcı Deneyimi (Nereye Eklenecek?)

Kullanıcının hem kurgu sırasında hem de render bittikten hemen sonra tek tıkla ulaşabilmesi için özellik **iki noktaya** entegre edilecektir:

1. **Editör Üst Araç Çubuğu (`Editor Header`):**
   - [editor.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/editor/editor.component.ts#L120-L155) içindeki `"🎬 Render Et"` butonunun hemen soluna **`📦 YouTube Paketi`** butonu eklenecektir.
   - Tıklandığında tam ekran/geniş modal yapısında **YouTube Yayın Paketi Stüdyosu** açılır. Modal üstünde iki sekme yer alır:
     - **Sekme 1: `📝 Açıklama & Bölümler`** *(Aşama 1'de aktifleşir)*
     - **Sekme 2: `🎨 Kapak (Thumbnail) Stüdyosu`** *(Aşama 2'de aktifleşir)*
2. **Render Sonuç & İndirme Ekranı (`RenderResultComponent`):**
   - [render-result.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/render-result/render-result.component.ts#L69-L115) içindeki `"⬇️ Videoyu İndir"` alanının yanına/altına **"📝 YouTube Açıklamasını Üret / Kopyala"** ve *(Aşama 2'de)* **"🎨 Kapağı Düzenle / İndir"** kartı eklenecektir. Böylece video indirilirken açıklama tek tıkla panoya kopyalanıp doğrudan YouTube Studio'ya yapıştırılabilecektir.

---

## 3. AŞAMA 1 — Akıllı YouTube Açıklama, Etiket & Bölüm Üreticisi Gereksinimleri

### 3.1. Zorunlu 6 Parçalı Açıklama Formatı (Değişmez Şablon)

Üretilen her YouTube açıklaması, kullanıcının referans olarak verdiği [DEVIR_TESLIM_RAPORU.md](file:///d:/OtoEdit/OtoEdit/docs/DEVIR_TESLIM_RAPORU.md#L105-L263) içindeki `Özgür İrade #1`, `#2` ve `#3` örnekleriyle **birebir aynı yapısal sırada** üretilecektir:

| Sıra | Bölüm Adı | İçerik ve Tasarım Kuralları |
| :--- | :--- | :--- |
| **1** | **Üst Ana Etiketler (`Top Hashtags`)** | Açıklamanın **en ilk satırı**. Videonun YouTube başlığının üstünde görünecek ve izlenme/keşfet algoritmasını doğrudan tetikleyecek **3 ila 4 adet** ana kavramsal etiket (örn. `#özgürirade #nörobilim #kelam #felsefe`). Ardından 1 boş satır bırakılır. |
| **2** | **Derinlikli Video Özeti (`2 Paragraf`)** | **1. Paragraf:** İzleyiciyi yakalayan çarpıcı bir felsefi/bilimsel soru cümlesiyle açılır; hemen ardından `"Bu videoda, ..."` diyerek videodaki bilimsel deneyleri, düşünürleri, kavramları ve modern tartışmaları akıcı biçimde özetler.<br>**2. Paragraf:** Videonun ikinci eksenini (İslam düşüncesi, kelam/felsefe köprüleri, kıssalar, kavramsal tahliller ve ana sonuç fikri) videoda gerçekten konuşulan argümanlara %100 sadık kalarak sentezler. **Transkriptte geçmeyen hayali isim/deney uydurulması kesinlikle yasaktır.** |
| **3** | **Etkileşim & Yorum Çağrısı (`CTA`)** | Özetten sonra 1 boş satır bırakılarak videonun ruhuna uygun tek paragraflık kapanış ve yorum/abonelik çağrısı yazılır (örn. `"...bu derin tefekkür yolculuğunda videoyu beğenmeyi ve Arayış kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇"`). Kanal adı kullanıcı ayarlarından okunur (varsayılan: `Arayış`). |
| **4** | **Referans ve Kaynak Bağlantıları** | Sabit ve düzenlenebilir kanal şablon bloğu:<br>`🔗 Referans ve Kaynak Bağlantıları:`<br>`👉 Referans Eğitim YouTube Kanalı: https://www.youtube.com/@rfrnscom`<br>`👉 Referans Eğitim Platformu: https://rfrns.com/`<br>*(Kullanıcı isterse videoya özel ekstra kaynak linki de ekleyebilir veya kanal varsayılanlarını güncelleyebilir.)* |
| **5** | **📌 Videonun Bölümleri (`Chapters`)** | `📌 Videonun Bölümleri:` başlığı altında videoda kaçıncı dakikada ne konuşulduğunun ayrıntılı, merak uyandırıcı ve akademik/kavramsal doğruluğu yüksek listesi:<br>- İlk bölüm **zorunlu olarak `0:00`** ile başlar (`0:00 Giriş: ...`).<br>- Tüm dakikalar ham videoya göre değil, **kesimler (`cuts`), manuel silmeler ve geçiş (`xfade`) bindirmeleri düşüldükten sonraki nihai render zamanına (`post-cut sequence time`)** göre hesaplanır!<br>- İki bölüm arası süre en az **`10 saniye`**, toplam bölüm sayısı videonun uzunluğuna göre ideal olarak **`8–22` adet** (ortalama her `60–110` saniyede bir konu geçişi) olur.<br>- Saat aşımı yoksa `m:ss` / `mm:ss` (`0:00`, `8:16`, `18:35`), video 1 saati aşarsa `h:mm:ss` formatı kullanılır. |
| **6** | **Alt Genişletilmiş Etiketler (`Bottom Hashtags`)** | Bölümler listesinin hemen altında 1 boş satırdan sonra yer alan, videoda geçen düşünürleri, deneyleri ve alt kavramları kapsayan genişletilmiş keşfet etiketleri (örn. `#arayış #psikoloji #bilinç #kader #libetdeneyi #robertsapolsky #imamgazzali ...`). |

### 3.2. Kesin Karakter Sınırı ve SEO Kuralları

> [!CAUTION]
> **5000 Karakter Sert Sınırı (Hard Cap):**
> YouTube açıklama alanı maksimum **5000 karakter** kabul etmektedir. Sistemin ürettiği nihai metin (boşluklar, emojiler, linkler, satır sonları ve etiketler dahil) **kesinlikle `5000` karakteri geçemez** (güvenli hedef tavan: `3200 – 4600` karakter, sert kesme/sıkıştırma sınırı: `4950` karakter).

- **Otomatik Karakter Bütçesi Denetleyicisi (`CharacterBudgetGuard`):**
  1. LLM'e sabit kısımlar (Referans linkleri bloğu uzunluğu) düşüldükten sonra kalan karakter bütçesi açıkça verilir.
  2. LLM çıktısı birleştirildikten sonra toplam uzunluk `> 4950` karakter ise sistem metni ortadan kesmek (`substring`) yerine **akıllı kademeli sıkıştırma** uygular:
     - **Adım A:** Alt etiket listesindeki en düşük öncelikli etiketleri sondan eksiltir.
     - **Adım B:** Hâlâ `> 4950` ise bölüm başlıklarındaki parantez içi açıklamaları kısaltır.
     - **Adım C:** Hâlâ `> 4950` ise LLM ile yalnızca özet paragraflarını anlam bozulmadan `%15` sıkıştırır; dakikalar (`Chapters`) ve link bloğu asla bozulmaz.
- **YouTube Hashtag Politikası Dengesi:**
  - YouTube resmi dokümantasyonuna göre bir açıklamada **60'tan fazla** hashtag olursa YouTube tüm hashtag'leri yok sayar; ideal SEO performansı ise toplam **15–20 benzersiz hashtag** bandındadır.
  - Bu nedenle arayüzde varsayılan mod **"Önerilen SEO Dengesi (Üstte 4 + Altta 14 = Toplam 18 Etiket)"** olarak çalışacak, kullanıcı isterse etiket sayısını artırıp azaltabilecektir.

### 3.3. Aşama 1 Kullanıcı Kontrolleri ve Düzenleme Özellikleri

- **Tek Tıkla Üret / Yeniden Üret:** `"✨ Videoya Özel Açıklama Üret"` butonu.
- **Ekstra Yönerge Kutusu (Opsiyonel):** Kullanıcının *"Gelecek bölümde şu konudan bahsedeceğimizi son bölüme not düş"* veya *"Şu kitabı kaynak linklerine ekle"* diyebileceği opsiyonel not alanı.
- **Canlı Karakter Sayacı:** Sağ üstte anlık `3.842 / 5.000 karakter` göstergesi (`< 4500` yeşil, `4500–4999` sarı, `> 5000` kırmızı uyarı).
- **Bölüm Bazlı Düzenleme & Önizleme:**
  - Kullanıcı üretilen tam metni serbestçe düzenleyebilir,
  - Veya bölüm listesindeki herhangi bir satırın zamanına tıkladığında editör playhead'i o dakikaya zıplar (doğrulama kolaylığı),
  - `"📋 Tek Tıkla Kopyala"` ve `"💾 Projeye Kaydet"` butonları ile açıklama `EDL` içinde kalıcı saklanır.
- **Kanal Sabitleri Ayarı:** Kanal adı (`Arayış`) ve `🔗 Referans ve Kaynak Bağlantıları` satırları kullanıcı profil/kanal varsayılanı olarak kaydedilir; her yeni projede tekrar yazmak gerekmez.

---

## 4. AŞAMA 2 — Katmanlı Yapay Zekâ Kapak (Thumbnail) Stüdyosu Gereksinimleri

> [!WARNING]
> **En Kritik Tasarım Kuralı (Tek Parça Düz Görsel Üretilmeyecek!):**
> Kapak üretici kesinlikle yapay zekâdan üzerinde bozuk Türkçe yazılar olan tek parça (`flat`) bir resim istemeyecektir! Tıpkı kullanıcının Canva'da hazırladığı referans kapaklarda ([kapak_ornek_1_ozgur_irade_2.jpg](file:///d:/OtoEdit/OtoEdit/docs/youtube_aciklama_ve_kapak_referanslari/kapak_ornek_1_ozgur_irade_2.jpg) ve [kapak_ornek_2_canva_katman_yapisi.jpg](file:///d:/OtoEdit/OtoEdit/docs/youtube_aciklama_ve_kapak_referanslari/kapak_ornek_2_canva_katman_yapisi.jpg)) olduğu gibi **her öğe birbirinden bağımsız birer katman (`Layer`)** olarak üretilecek ve tuval üzerinde tek tek düzenlenebilecektir.

### 4.1. Kapak Format / Şablon Desteği ve Varsayılan "Arayış İmza Şablonu"

Sistem birden fazla kapak formatını (`Template`) destekleyecek şekilde genişletilebilir tasarlanacak; açılışta varsayılan olarak kullanıcının referans görsellerinden birebir modellenen **"Arayış İmza Kapak Şablonu (Canva 8-Katman Formatı)"** yüklenecektir (`1920x1080`, `16:9`):

| Katman Sırası (Alttan Üste) | Katman Adı (`Layer Type`) | Referans Görseldeki Karşılığı ve Davranışı |
| :--- | :--- | :--- |
| **Katman 1 (En Alt)** | **Yapay Zekâ Konsept Arka Plan (`ai_background`)** | Videonun konusuna göre AI tarafından üretilmiş **yazısız** sinematik/kavramsal görsel (örn. *Özgür İrade #2*'de kukla ipleri, nöron ağları ve ışıklı beyin; *Mantık İlmi*'nde antik sütunlar ve İslam/antik çağ filozofları). Üzerinde **ayarlanabilir bulanıklık (`Blur: 0–30px`)** ve **karartma/kontrast (`Brightness/Vignette`)** filtresi bulunur. |
| **Katman 2** | **Sağ Konuşmacı Dekupesi (`speaker_cutout`)** | Videodan alınmış, arka planı tamamen temizlenmiş (`şeffaf PNG`), sağ tarafa (`x ≈ %52–%96`) yerleştirilmiş konuşmacı katmanı. Konumu, boyutu, yatay aynalaması (`flip`), parlaklık/kontrastı ve dış kontur/gölgesi bağımsız ayarlanır. |
| **Katman 3** | **Eğik Beyaz Alt Şerit (`shape_banner`)** | Sol alt bölgede yaklaşık **`-4.5°` ile `-5.5°`** eğimli, dolgu rengi beyaz (`#FFFFFF`), hafif gölgeli dikdörtgen şerit katmanı. |
| **Katman 4** | **Şerit İçi Kırmızı/Bordo Alt Başlık (`text_badge`)** | Beyaz şeridin tam üzerinde aynı açıyla eğimli, kalın büyük harfli koyu kırmızı (`#8B1111` / `#9E1B1B`) alt başlık yazısı (örn. `ÖZGÜR İRADE #2` veya `MANTIK İLMİ NEDİR?`). |
| **Katman 5** | **Sarı Vurgulu Ana Başlık (`text_headline_accent`)** | Sol orta bölgede aynı açıyla eğimli, ekstra kalın (`Black/ExtraBold`), parlak sarı (`#FFD400`), güçlü siyah dış kontur ve düşen gölgeye sahip vurgu satırları (örn. `ÖNCE Mİ KARAR VERİYOR?` veya `MANTIKSIZ !`). |
| **Katman 6** | **Beyaz Üst Ana Başlık (`text_headline_primary`)** | Sarı başlığın hemen üstünde aynı açıyla eğimli, ekstra kalın beyaz (`#FFFFFF`) giriş satırı (örn. `BEYNİMİZ BİZDEN` veya `BENCE`). |
| **Katman 7** | **İç Lacivert/Mavi Çerçeve (`frame_inner`)** | Tuvalin dört kenarını dönen iç çerçeve katmanı (`#234E8E`, kalınlık ayarlanabilir). |
| **Katman 8 (En Üst)** | **Dış Sarı İmza Çerçevesi (`frame_outer`)** | Tuvalin en dış kenarını dönen ikonik sarı çerçeve katmanı (`#FFD400`, kalınlık ayarlanabilir). |

Ek olarak şablon seçicide şu hazır dizilimler de sunulacaktır:
- **Şablon 1 (Varsayılan):** *Arayış İmza Formatı (Sol Eğik Başlık + Sağ Konuşmacı + Çift Çerçeve)*
- **Şablon 2:** *Ters Arayış Formatı (Sol Konuşmacı + Sağ Eğik Başlık + Çift Çerçeve)*
- **Şablon 3:** *Merkezi Sinematik Kavram Formatı (Büyük Merkez Başlık + Alt Şerit + Sağ/Sol Portre)*

### 4.2. Konuşmacı Görseli İçin İki Seçim Modu (Manuel Sahne & "Sen Belirle")

Kullanıcı, Katman 2'deki (sağdaki) kendi görüntüsünü belirlemek için iki moddan istediğini kullanabilecektir:

1. **Mod A — Videodan Manuel Sahne Seçimi (`Sahneden Seç`):**
   - Kapak editörü içinde videonun istediğiniz saniyesine kaydırarak veya mevcut kurgu önizlemesindeki anlık kareyi kullanarak **`"📸 Bu Kareyi Kapağa Al"`** butonuna basılır.
   - Sistem o karedeki konuşmacıyı tespit eder, arka planı otomatik siler (`rembg` insan segmentasyonu + saç/omuz kenar yumuşatma) ve şeffaf katman olarak sağ tarafa yerleştirir.
2. **Mod B — Otomatik En İyi Poz Yakalayıcı (`✨ Sen Belirle`):**
   - Kullanıcı **`"✨ Sen Belirle"`** butonuna bastığında, görüntü işleme algoritmamız videonun kesilmemiş (`kept`) konuşma aralıklarını tarar ve **kapak olmaya en uygun 5–6 farklı pozu** puanlayarak aday galerisi halinde sunar; en yüksek puanlı pozu otomatik olarak kapağa yerleştirir.
   - **İlginç/Etkileyici Poz Kriterleri:**
     - Hareket bulanıklığı (`motion blur`) olmayan, netlik skoru yüksek kareler,
     - Gözlerin açık olduğu (`Eye Aspect Ratio`), ağzın yarı-açık ara geçişte yakalanıp kötü görünmediği kareler,
     - **Jest ve El Hareketi Bonusu:** Konuşmacının işaret parmağıyla izleyiciyi/yukarıyı gösterdiği (*Özgür İrade #2* kapağındaki gibi) veya elini şakağına/çenesine götürerek düşündüğü (*Mantık İlmi Nedir?* kapağındaki gibi) karelerin `MediaPipe Hands + Face` ile yüksek puan alması,
     - Baş açısının kameraya dönük ve yüz ifadesinin canlı (kaş kalkıklığı / odaklanmış bakış) olması.
   - Kullanıcı önerilen 5–6 aday poz arasında tek tıkla geçiş yapabilir veya bilgisayardan harici bir fotoğraf da yükleyebilir.

### 4.3. Tam Etkileşimli Katman Editörü Yetenekleri

Canva benzeri katman panelinde ve tuval (`Canvas`) üzerinde her bir katman için şu düzenlemeler yapılabilir olmalıdır:
- **Serbest Taşıma, Boyutlandırma ve Döndürme:** Fare ile sürükle-bırak, köşe tutamaçlarından büyüt/küçült, döndürme tutamacından açı değiştirme, hizalama kılavuz çizgileri (`snap guides`).
- **Katman Listesi (`Layers Panel`):** Katmanları yukarı/aşağı sıralama (`z-index`), gizleme/gösterme (`👁️`), kilitleme (`🔒`), silme, kopyalama ve yeni metin/şekil/görsel katmanı ekleme.
- **Metin Özellikleri:** Metin içeriğini düzenleme, AI'dan **5 alternatif çarpıcı kapak başlığı önerisi** alma (örn. *"BEYNİMİZ BİZDEN / ÖNCE Mİ KARAR VERİYOR?"*, *"KADER Mİ / NÖRONLAR MI?"*), font ailesi (`Montserrat ExtraBold`, `Public Sans`, `Anton`, `Oswald`, `Bebas Neue` — Türkçe karakter `Ğ, Ü, Ş, İ, Ö, Ç` tam destekli!), font boyutu, satır aralığı, harf aralığı, dolgu rengi, dış kontur (`stroke`) rengi/kalınlığı ve gölge (`drop shadow`).
- **Arka Plan & AI Kontrolleri:**
  - AI'nın videoya göre ürettiği İngilizce görsel istemini (`prompt`) görme/düzenleme ve `"🔄 Yeni Arka Plan Üret"` ile alternatif arka plan üretme,
  - **Arka Plan Bulanıklık (`Blur`) Sürgüsü:** Arka plan katmanının bulanıklığını `0px` (tam net) ile `30px` (yoğun alan derinliği) arasında canlı kaydırarak ayarlama,
  - Arka plan karartma/parlaklık/kontrast sürgüleri (öndeki beyaz ve sarı yazıların patlaması için).
- **Dışa Aktarma ve Kayıt:**
  - Katmanlı tasarım durumu (`JSON`) projeye kaydedilir; projeyi ertesi gün açtığınızda yazıları ve katmanları kaldığınız yerden düzenleyebilirsiniz.
  - `"⬇️ PNG İndir (1920x1080)"` ve `"⬇️ YouTube Uyumlu JPG İndir (< 2 MB)"` çıktıları tek tıkla alınır.

---

## 5. Kabul Kriterleri (Definition of Done)

### Aşama 1 Kabul Kriterleri
- [ ] Üretilen açıklama her zaman **Üst Etiketler -> 2 Paragraf Özet -> Yorum/Abone Çağrısı -> Referans Linkleri -> 📌 Videonun Bölümleri (`0:00` başlangıçlı) -> Alt Etiketler** sırasına %100 uyuyor mu?
- [ ] Üretilen toplam metin uzunluğu **her koşulda `<= 5000` karakter** kalıyor ve arayüzde canlı karakter sayacı doğru çalışıyor mu?
- [ ] `📌 Videonun Bölümleri:` listesindeki tüm zaman damgaları ham videoya göre değil, **kesimler ve geçişler sonrasındaki gerçek render videosu saniyesine** tam oturuyor mu?
- [ ] Açıklama hem Editör üst barından hem de Render Sonuç ekranından üretilip tek tıkla kopyalanabiliyor ve `EDL` içinde kalıcı saklanıyor mu?

### Aşama 2 Kabul Kriterleri
- [ ] Kapak tek parça düz görsel değil, en az **8 bağımsız katmandan** (AI arka plan, sağ konuşmacı dekupesi, eğik beyaz şerit, kırmızı alt başlık, sarı başlık, beyaz başlık, iç mavi çerçeve, dış sarı çerçeve) oluşuyor mu?
- [ ] Her katmanın yeri, boyutu, açısı, rengi, metni ve arka planın **bulanıklık (`blur`)** derecesi fareyle/kontrollerle anlık değiştirilebiliyor mu?
- [ ] Hem **manuel video karesinden** hem de **`"Sen Belirle"`** otomatik poz seçiciden konuşmacı arka planı temizlenmiş (`PNG`) olarak sağ katmana yerleştirilebiliyor mu?
- [ ] Tasarım `EDL` içine katmanlı olarak kaydedilip tekrar açılabiliyor ve `1920x1080` (`< 2 MB` YouTube limitine uygun) olarak indirilebiliyor mu?

# DOK4 — Adım Adım Geliştirme Planı (Nasıl Geliştireceğiz?)

> **Doküman Seti Navigasyonu (Üstten Bağlantılı 4'lü Standart):**
> - **[DOK1 — Hedef ve Gereksinimler](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK1_HEDEF_VE_GEREKSINIMLER.md)**
> - **[DOK2 — Mevcut Kod Debug ve Akış Raporu](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md)**
> - **[DOK3 — Endüstri, Benzer Projeler ve Literatür Araştırması](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md)**
> - **[DOK4 — Adım Adım Geliştirme Planı (Şu An Buradasınız)](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK4_ADIM_ADIM_GELISTIRME_PLANI.md)**

---

## 1. Faz Sırası ve Bağımlılık Diyagramı (Kesin 2 Aşamalı Mimari)

[DOK1](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK1_HEDEF_VE_GEREKSINIMLER.md) içinde belirlenen sıralı iş kuralı gereğince geliştirme iki bağımsız teslim aşamasına bölünmüştür. **Aşama 1 tamamen kodlanıp canlı bir video üzerinde doğrulanmadan Aşama 2 kodlamasına geçilmeyecektir.**

```mermaid
flowchart TD
    subgraph ASAMA_1 ["🟢 AŞAMA 1: Akıllı YouTube Açıklama, Etiket & Bölüm Üreticisi (ÖNCE GELİŞTİRİLECEK)"]
        F1_1["Faz 1.1: EDL Veri Modeli & Kanal Sabitleri\n(YoutubePackageModel + ChannelPreset)"]
        F1_2["Faz 1.2: Kesim/Geçiş Sonrası Zaman Projektörü\n(SequenceTimelineProjector - C#)"]
        F1_3["Faz 1.3: LLM Açıklama Motoru & 5000 Karakter Kalkanı\n(YoutubeDescriptionService + CharacterBudgetGuard)"]
        F1_4["Faz 1.4: Angular Yayın Paketi Modalı & Render Ekranı Entegrasyonu\n(Editor Üst Bar + RenderResult Kopyalama Kartı)"]
        F1_1 --> F1_2 --> F1_3 --> F1_4
    end

    CHECKPOINT{"✅ AŞAMA 1 DOĞRULAMA & ONAY\n(Özgür İrade 3 üzerinde canlı test:\n<=5000 karakter & 0:00 kesim sonrası dakikalar)"}
    F1_4 --> CHECKPOINT

    subgraph ASAMA_2 ["🟣 AŞAMA 2: Katmanlı Yapay Zekâ Kapak Stüdyosu & Poz Yakalayıcı (AŞAMA 1 BİTİNCE BAŞLAYACAK)"]
        F2_1["Faz 2.1: PythonWorker Vision HTTP Köprüsü (:8090)\n& Yüksek Kalite İnsan Dekupesi (u2net_human_seg / isnet)"]
        F2_2["Faz 2.2: Manuel Sahne Dekupesi & 'Sen Belirle' Poz Skorlayıcı\n(MediaPipe FaceMesh + Hands Jest Bonusu)"]
        F2_3["Faz 2.3: AI Arka Plan & Sanat Yönetmeni Zinciri\n(Proxy Başlık/Prompt -> Gemini Image -> Flux -> Opsiyonel MCP)"]
        F2_4["Faz 2.4: Angular + Konva.js 8-Katmanlı Kapak Editörü\n(Arayış İmza Şablonu, Blur Sürgüsü, Sürükle/Döndür/Renk/Font)"]
        F2_5["Faz 2.5: EDL Katman Kaydı & 1920x1080 (<2MB) PNG/JPG Export"]
        F2_1 --> F2_2
        F2_1 --> F2_3
        F2_2 --> F2_4
        F2_3 --> F2_4 --> F2_5
    end

    CHECKPOINT -->|"Kullanıcı Onayı Sonrası"| F2_1
```

---

## 2. Ortak Veri Yapıları (`EDL` Şeması ve Modeller)

[DOK2 Bölüm 3.1](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md#31-edlmanager-ve-json-yama-patch-mekanizmas%C4%B1) analizinde tespit ettiğimiz veri kaybı riskini önlemek için `EdlProject` kök nesnesine `youtube_package` alanı eklenecektir:

```json
{
  "youtube_package": {
    "description": {
      "top_hashtags": ["#özgürirade", "#nörobilim", "#kelam", "#felsefe"],
      "summary_paragraphs": [
        "Bilim insanları kafatasınızı açıp... Bu videoda, ...",
        "Modern laboratuvar kılığına bürünmüş bu yeni Cebriyeciliğin..."
      ],
      "cta_text": "İnsanı hem freni patlamış... Arayış kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇",
      "reference_links": [
        { "label": "Referans Eğitim YouTube Kanalı", "url": "https://www.youtube.com/@rfrnscom" },
        { "label": "Referans Eğitim Platformu", "url": "https://rfrns.com/" }
      ],
      "chapters": [
        { "time_sec": 0.0, "formatted_time": "0:00", "title": "Giriş: 7 Saniye Önceden Okunan Kararlar ve Biyolojik Determinizm İddiası" },
        { "time_sec": 55.0, "formatted_time": "0:55", "title": "Benjamin Libet Deneyi (1983) ve Beyindeki \"Hazırlık Potansiyeli\"" }
      ],
      "bottom_hashtags": ["#arayış", "#psikoloji", "#bilinç", "#kader"],
      "rendered_text": "#özgürirade #nörobilim ...\n\n...",
      "char_count": 3918,
      "generated_at_version": 73,
      "custom_instruction": ""
    },
    "cover_design": {
      "template_id": "arayis_signature_v1",
      "canvas_width": 1920,
      "canvas_height": 1080,
      "ai_prompt": "Dark cinematic conceptual background showing glowing neural networks...",
      "exported_asset_url": "assets/faf11.../cover_final.jpg",
      "layers": [
        {
          "id": "layer_bg",
          "type": "ai_background",
          "name": "AI Konsept Arka Plan",
          "x": 0, "y": 0, "width": 1920, "height": 1080, "rotation": 0,
          "blur_radius": 8, "brightness": -0.18, "contrast": 10,
          "image_url": "assets/faf11.../cover_bg_1.png",
          "visible": true, "locked": false, "z_index": 1
        },
        {
          "id": "layer_speaker",
          "type": "speaker_cutout",
          "name": "Konuşmacı (Sağ Portre)",
          "x": 980, "y": 95, "width": 890, "height": 985, "rotation": 0,
          "source_timestamp_sec": 412.4,
          "image_url": "assets/faf11.../speaker_cutout_412.png",
          "shadow_color": "#000000", "shadow_blur": 28, "shadow_opacity": 0.65,
          "visible": true, "locked": false, "z_index": 2
        },
        {
          "id": "layer_banner_rect",
          "type": "shape_rect",
          "name": "Beyaz Alt Şerit",
          "x": 145, "y": 690, "width": 910, "height": 96, "rotation": -4.8,
          "fill": "#FFFFFF", "corner_radius": 4,
          "visible": true, "locked": false, "z_index": 3
        },
        {
          "id": "layer_badge_text",
          "type": "text",
          "name": "Kırmızı Alt Başlık",
          "text": "ÖZGÜR İRADE #3",
          "x": 190, "y": 706, "width": 840, "rotation": -4.8,
          "font_family": "Montserrat", "font_weight": "900", "font_size": 58,
          "fill": "#8B1111", "stroke": "", "stroke_width": 0,
          "visible": true, "locked": false, "z_index": 4
        },
        {
          "id": "layer_headline_yellow",
          "type": "text",
          "name": "Sarı Ana Başlık",
          "text": "ÖNCE Mİ KARAR\nVERİYOR?",
          "x": 150, "y": 420, "width": 960, "rotation": -4.8,
          "font_family": "Montserrat", "font_weight": "900", "font_size": 112,
          "fill": "#FFD400", "stroke": "#000000", "stroke_width": 12,
          "visible": true, "locked": false, "z_index": 5
        },
        {
          "id": "layer_headline_white",
          "type": "text",
          "name": "Beyaz Üst Başlık",
          "text": "BEYNİMİZ BİZDEN",
          "x": 145, "y": 285, "width": 960, "rotation": -4.8,
          "font_family": "Montserrat", "font_weight": "900", "font_size": 108,
          "fill": "#FFFFFF", "stroke": "#000000", "stroke_width": 12,
          "visible": true, "locked": false, "z_index": 6
        },
        {
          "id": "layer_frame_inner",
          "type": "frame_border",
          "name": "İç Mavi Çerçeve",
          "inset": 34, "border_width": 22, "stroke": "#234E8E",
          "visible": true, "locked": true, "z_index": 7
        },
        {
          "id": "layer_frame_outer",
          "type": "frame_border",
          "name": "Dış Sarı Çerçeve",
          "inset": 0, "border_width": 34, "stroke": "#FFD400",
          "visible": true, "locked": true, "z_index": 8
        }
      ]
    }
  }
}
```

---

## 3. AŞAMA 1 — Teknik Uygulama Planı (Önce Geliştirilecek)

### Faz 1.1: Veri Modelleri ve Kanal Sabitleri Ayarı
- **Yeni / Değişecek Dosyalar:**
  1. `src/OtoEdit.Core/Models/YoutubePackageModels.cs` *(Yeni)*: `YoutubePackageData`, `YoutubeDescriptionData`, `YoutubeChapterItem`, `YoutubeReferenceLink`, `ChannelYoutubePreset`.
  2. `src/OtoEdit.Core/Models/EdlModels.cs` *(Güncelleme)*: `EdlProject` sınıfına `[JsonPropertyName("youtube_package")] public YoutubePackageData? YoutubePackage { get; set; }` eklenmesi.
  3. Kanal varsayılan şablonu (`channel_youtube_preset.json` / Redis + dosya kalıcılığı, tıpkı `AiProviderSettingsService` gibi):
     - Varsayılan `ChannelName = "Arayış"`
     - Varsayılan `ReferenceLinks`:
       - `Referans Eğitim YouTube Kanalı` -> `https://www.youtube.com/@rfrnscom`
       - `Referans Eğitim Platformu` -> `https://rfrns.com/`

### Faz 1.2: Kesim ve Geçiş Sonrası Zaman Projektörü (`SequenceTimelineProjector`)
- **Yeni Dosya:** `src/OtoEdit.Business/Services/SequenceTimelineProjector.cs`
- ** Referans:** [DOK2 Bölüm 4](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK2_MEVCUT_KOD_DEBUG_VE_AKIS_RAPORU.md#4-kesim-sonras%C4%B1-dakika-chapters-hesab%C4%B1-nas%C4%B1l-%C3%A7al%C4%B1%C5%9F%C4%B1yor-kritik-debug) ve [video_renderer.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/render/video_renderer.py#L267-L364)
- **Algoritma Adımları:**
  1. `EdlJson` içinden `duration`, `cuts` (aktif tüm sessizlik/retake/manuel kesimler) ve `transitions` okunur.
  2. Çakışan kesimler birleştirilir (`MergeIntervals`) ve `0..duration` aralığından çıkarılarak tutulan (`KeepSegments`) parçalar bulunur (`duration >= 0.045s` filtresiyle `VideoRenderer` ile %100 aynı!).
  3. Ardışık `KeepSegments` arasına düşen `xfade` geçiş süreleri (`overlap`) kümülatif olarak düşülerek her tutulan aralığın nihai render başlangıç saniyesi (`RenderStartSec`) hesaplanır.
  4. `transcript` içindeki kesilmemiş (`kept`) cümleler taranır, her cümleye gerçek render saniyesi (`[00:00]`, `[00:55]`, `[08:16]`...) atanır ve `ProjectedTranscriptLine` listesi oluşturulur.

### Faz 1.3: LLM Açıklama Motoru ve `5000` Karakter Bütçe Kalkanı
- **Yeni Dosyalar:**
  1. `src/OtoEdit.Core/Interfaces/IYoutubePackageService.cs`
  2. `src/OtoEdit.Business/Services/YoutubePackageService.cs`
  3. `src/OtoEdit.API/Controllers/YoutubePackageController.cs`
- **API Uç Noktaları:**
  - `POST /api/projects/{projectId}/youtube-package/generate-description`
    - İstek Gövdesi: `{ customInstruction?: string, maxHashtags?: number }`
    - Aktif AI sağlayıcı zincirini (`Antigravity Proxy -> Gemini -> Groq -> OpenRouter`) çağırır.
  - `PUT /api/projects/{projectId}/youtube-package/description`
    - Kullanıcının elle düzenlediği açıklamayı doğrular (`Length <= 5000`) ve `EdlJson.youtube_package.description` içine kaydeder.
  - `GET /api/settings/youtube-preset` & `PUT /api/settings/youtube-preset`
    - Kanal adı ve sabit referans linklerini okur/günceller.
- **Prompt Mühendisliği & Yapısal Çıktı (`Structured JSON`):**
  - Sistem isteminde (`System Prompt`) [DEVIR_TESLIM_RAPORU.md](file:///d:/OtoEdit/OtoEdit/docs/DEVIR_TESLIM_RAPORU.md#L105-L263) içindeki örnek açıklamaların edebi derinliği, soru cümlesiyle başlayan iki paragraflık entelektüel Arayış üslubu, **transkriptte olmayan hiçbir özel isim/deney uydurmama kuralı**, `0:00` başlangıçlı bölüm seçimi ve üst/alt SEO etiket stratejisi tanımlanır.
  - LLM `JSON` döner (`top_hashtags`, `summary_paragraphs`, `cta_text`, `chapters`, `bottom_hashtags`).
- **Deterministik Birleştirici ve `5000` Karakter Kalkanı (`AssembleAndEnforceLimit`):**
  1. İlk bölüm `0:00` değilse otomatik `0:00` yapılır; bölümler artan sıraya dizilir ve `< 10s` çakışan bölümler birleştirilir; son render süresini (`TotalRenderDurationSec - 5s`) aşan bölüm varsa kırpılır.
  2. 6 parça zorunlu şablonda birleştirilir (`FormatDescriptionText`).
  3. `text.Length > 4950` ise [DOK1 Bölüm 3.2](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK1_HEDEF_VE_GEREKSINIMLER.md#32-kesin-karakter-s%C4%B1n%C4%B1r%C4%B1-ve-seo-kurallar%C4%B1) içindeki 3 kademeli akıllı sıkıştırma çalıştırılarak çıktı **kesin olarak `<= 5000` karakter** garantisiyle teslim edilir.

### Faz 1.4: Angular Arayüz Entegrasyonu (Editör + Render Sonuç Ekranı)
- **Yeni / Değişecek Dosyalar:**
  1. `src/OtoEdit.Frontend/src/app/core/services/youtube-package.service.ts` *(Yeni)*
  2. `src/OtoEdit.Frontend/src/app/features/editor/components/youtube-package-modal/youtube-package-modal.component.ts` *(Yeni)*:
     - Üstte sekme çubuğu: **`📝 Açıklama & Bölümler`** | **`🎨 Kapak Stüdyosu (Aşama 2)`**
     - Sol panel: Kanal sabit linkleri düzenleyici, opsiyonel özel yönerge kutusu, `"✨ Videoya Özel Açıklama Üret"` butonu, bölüm (`Chapter`) listesi (dakikaya tıklayınca editörde o saniyeye gitme özelliği!).
     - Sağ panel: Tam açıklama metin editörü, sağ üstte canlı **`X / 5000 karakter`** rozeti, `"📋 Tek Tıkla Kopyala"` ve `"💾 Kaydet"` butonları.
  3. [editor.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/editor/editor.component.ts#L145-L155): Üst bara **`📦 YouTube Paketi`** butonu eklenmesi.
  4. [render-result.component.ts](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.Frontend/src/app/features/render-result/render-result.component.ts#L85-L115): Video indirme alanının altına hızlı **"📝 YouTube Açıklamasını Üret / Kopyala"** paneli eklenmesi.

### Aşama 1 Doğrulama Testleri
1. **Birim Testleri (`OtoEdit.Tests`):**
   - `SequenceTimelineProjectorTests`: Kesim (`cuts`) + `xfade` içeren örnek EDL üzerinde bölüm dakikalarının `VideoRenderer` ile saniyesi saniyesine eşleştiğinin testi.
   - `CharacterBudgetGuardTests`: `6200` karakterlik aşırı uzun LLM çıktısının `Chapters` ve referans linkleri bozulmadan `<= 4950` karaktere indirildiğinin testi.
2. **Canlı Proje Testi:** `Özgür İrade 3` (`faf11068-62be-4ee8-afab-38b2794ae785`) projesinde butona basılarak üretilen açıklamanın format, dakika ve `< 5000` karakter kontrolü.

---

## 4. AŞAMA 2 — Teknik Uygulama Planı (Aşama 1 Tamamlandıktan Sonra Geliştirilecek)

### Faz 2.1: `PythonWorker` Vision HTTP Köprüsü (`:8090`) ve Portre Dekupe Yükseltmesi
- **Değişecek / Yeni Dosyalar:**
  1. [docker-compose.dev.yml](file:///d:/OtoEdit/OtoEdit/docker-compose.dev.yml#L55-L65) & [docker-compose.yml](file:///d:/OtoEdit/OtoEdit/docker-compose.yml#L36-L46): `python-worker` servisine `ports: ["8090:8090"]` eklenmesi; `.NET API` yapılandırmasına `VisionWorker__BaseUrl=http://localhost:8090` (Docker içinde `http://python-worker:8090`) eklenmesi.
  2. `src/OtoEdit.PythonWorker/services/vision_http_server.py` *(Yeni)*: [main.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/main.py#L65-L80) içinde 3. daemon thread olarak kalkan, `X-Internal-Api-Key` doğrulamalı dahili HTTP sunucusu.
  3. [bg_remover.py](file:///d:/OtoEdit/OtoEdit/src/OtoEdit.PythonWorker/services/bg_remover.py#L125-L160) *(Güncelleme)*: Kapak portreleri için `remove_portrait_for_cover(pil_image)` metodu eklenmesi (`u2net_human_seg` / `isnet-general-use` oturumu + kenar renk taşması arındırma + `1.5px` yumuşak alfa geçişi + şeffaf boşlukları kırpan `auto-crop tight bbox`).

### Faz 2.2: Manuel Sahne Dekupesi & `"Sen Belirle"` Otomatik Poz Yakalayıcı
- **Yeni Dosya:** `src/OtoEdit.PythonWorker/pipeline/thumbnail_pose_picker.py`
- **Uç Noktalar (`vision_http_server.py` üzerinden `.NET API` aracılığıyla):**
  1. **Manuel Sahne Modu (`POST /internal/vision/cutout-at-timestamp`):**
     - Girdi: `{ project_id, video_object_key, source_timestamp_sec }`
     - İşlem: FFmpeg ile videonun tam o saniyesinden `1920x1080` kayıpsız kare çekilir -> konuşmacı tespit edilip `remove_portrait_for_cover` ile arka planı silinir -> `assets/{projectId}/cutout_{ms}.png` olarak MinIO'ya yüklenir -> şeffaf PNG URL'i döner (`~1.2 sn`).
  2. **`"Sen Belirle"` Otomatik Poz Modu (`POST /internal/vision/auto-best-poses`):**
     - Girdi: `{ project_id, video_object_key, keep_segments, top_k: 5 }`
     - İşlem: Tutulan konuşma aralıklarından her `2.5–4` saniyede bir hızlı anahtar kare örneklenir -> [DOK3 Bölüm 4.1](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK3_ENDUSTRI_VE_BENZER_PROJELER_ARASTIRMASI.md#41-videodan-en-etkileyici-kapak-karesini-se%C3%A7me-netflix-ava--song-et-al-modeli) içindeki $S_{\text{pose}}(f)$ formülüyle (Laplacian netlik + `MediaPipe FaceMesh` açık göz/doğal ağız + `MediaPipe Hands` işaret parmağı / şakakta düşünme jest bonusu + `20s` Temporal NMS) en yüksek puanlı **5 farklı poz** seçilir -> en iyi poz hemen dekupe edilip kapağa konur, diğer 4 aday tek tıkla seçilebilir önizleme kartı olarak döner (`~3–5 sn`).

### Faz 2.3: AI Arka Plan Üretici & Sanat Yönetmeni Zinciri
- **Yeni Dosya:** `src/OtoEdit.PythonWorker/services/cover_ai_generator.py` (veya `.NET` + `Python` hibrit servis)
- **Çalışma Akışı:**
  1. **Sanat Yönetmeni Adımı (`LLM`):** Videonun transkript özeti kullanılarak:
     - **5 adet alternatif çarpıcı kapak başlığı çifti** (Üst Beyaz Satır + Alt Sarı Satır + Kırmızı Şerit Alt Başlığı, örn. `BEYNİMİZ BİZDEN` / `ÖNCE Mİ KARAR VERİYOR?` / `ÖZGÜR İRADE #3`) üretilir.
     - Videonun temasına özel, **sağ tarafı konuşmacı için daha sade/karanlık bırakılmış (`composition with subject space on the right`) ve üzerinde kesinlikle yazı olmayan (`no text, no letters, no watermark`)** sinematik İngilizce görsel istemi (`prompt`) üretilir.
  2. **Piksel Üretim Zinciri (`Multi-Provider Fallback`):**
     - **1. Öncelik:** Google Gemini Resmi Görsel API (`models/gemini-3.1-flash-image` -> `models/gemini-2.5-flash-image`, `16:9`).
     - **2. Öncelik:** OpenRouter Görsel API (ayarlıysa) veya Pollinations `Flux` (`1920x1080`, `nologo=true`).
     - **3. Öncelik (Opsiyonel):** Harici `MCP Görsel Sunucusu` / `Lokal ComfyUI URL` (ayarlardan etkinleştirilirse).
  3. Üretilen `1920x1080` ham arka plan MinIO `assets/{projectId}/cover_bg_{ts}.png` olarak kaydedilir; bulanıklık (`blur`) piksellere kalıcı gömülmez, **editörde canlı katman filtresi** olarak uygulanır ki kullanıcı istediği an bulanıklığı açıp kısabilsin!

### Faz 2.4 & 2.5: Angular + `Konva.js` 8-Katmanlı Kapak Stüdyosu ve Export
- **Bağımlılık:** `src/OtoEdit.Frontend/package.json` içine `"konva": "^9.3.0"` eklenmesi + `index.html` Google Fonts (`Montserrat:wght@700;800;900`, `Public Sans:wght@700;800;900`, `Anton`, `Oswald`) yüklemesi.
- **Yeni Bileşen:** `src/OtoEdit.Frontend/src/app/features/editor/components/cover-studio/cover-studio.component.ts`
- **Editör Düzeni (3 Sütunlu Profesyonel Stüdyo):**
  - **Sol Panel (Kaynaklar & AI Üretim):**
    - Şablon Seçici (*Arayış İmza Şablonu*, *Ters Arayış*, *Merkezi Kavram*),
    - **AI Başlık Önerileri** (tıklayınca Beyaz + Sarı + Kırmızı metin katmanlarını anında günceller),
    - **AI Arka Plan Üretici** (Prompt kutusu + `"🎨 Arka Plan Üret"`),
    - **Konuşmacı Pozu Seçici:** **`"✨ Sen Belirle (Otomatik 5 Poz)"`** butonu + **Video Saniye Kaydırıcısı ile `"📸 Bu Sahneden Kes"`** + Bilgisayardan Görsel Yükle.
  - **Orta Panel (`Konva.Stage` 16:9 Etkileşimli Tuval):**
    - [DOK1 Bölüm 4.1](file:///d:/OtoEdit/OtoEdit/docs/youtube_paket_ve_kapak_studyosu/DOK1_HEDEF_VE_GEREKSINIMLER.md#41-kapak-format--%C5%9Fablon-deste%C4%9Fi-ve-varsay%C4%B1lan-aray%C4%B1%C5%9F-i%CC%87mza-%C5%9Fablonu) tablosundaki **8 bağımsız katman** (`Konva.Image`, `Konva.Rect`, `Konva.Text`, `Konva.Group`) ve seçili katman etrafında döndürme/boyutlandırma tutamaçları (`Konva.Transformer`).
  - **Sağ Panel (Katman Listesi & Seçili Katman Özellikleri):**
    - Üstte sürükle-bırak sıralamalı, gizle/kilitle ikonlu **Katmanlar (`Layers`)** listesi (Canva'daki katman panelinin birebir karşılığı),
    - Altta seçili katmana göre dinamik ayarlar:
      - *Arka Plan seçiliyse:* **Bulanıklık (`Blur: 0–30px`)**, Karartma (`Brightness`), Kontrast sürgüleri.
      - *Metin seçiliyse:* Yazı kutusu, Font ailesi, Boyut, Renk seçici (`#FFFFFF`, `#FFD400`, `#8B1111` hızlı paletli), Dış kontur kalınlığı/rengi, Gölge, Eğim açısı (`-4.8°`).
      - *Konuşmacı seçiliyse:* Ölçek, Yatay çevir (`Flip`), Kontur/Gölge şiddeti, Parlaklık.
- **Kayıt ve İndirme:**
  - `"💾 Tasarımı Kaydet"`: Katman JSON durumunu `PUT /api/projects/{projectId}/youtube-package/cover` ile `EDL` içine kaydeder.
  - `"⬇️ YouTube Kapağı İndir (JPG < 2MB / PNG)"`: `stage.toDataURL({ pixelRatio: 2, mimeType: 'image/jpeg', quality: 0.92 })` ile tam `1920x1080` yüksek keskinlikte çıktıyı üretir, dosya boyutu `> 1.95 MB` ise kaliteyi otomatik `0.88`'e ayarlayarak YouTube'un `2 MB` kapak limitine %100 uyumlu indirir ve MinIO'ya da yedekler.

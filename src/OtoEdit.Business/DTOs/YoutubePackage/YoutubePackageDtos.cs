using System.Text.Json.Serialization;

namespace OtoEdit.Business.DTOs.YoutubePackage;

public class YoutubeReferenceLinkDto
{
    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    [JsonPropertyName("url")]
    public string Url { get; set; } = string.Empty;
}

public class YoutubeChapterDto
{
    [JsonPropertyName("timeSec")]
    public double TimeSec { get; set; }

    [JsonPropertyName("sourceTimeSec")]
    public double SourceTimeSec { get; set; }

    [JsonPropertyName("formattedTime")]
    public string FormattedTime { get; set; } = "0:00";

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;
}

public class YoutubeDescriptionDto
{
    [JsonPropertyName("topHashtags")]
    public List<string> TopHashtags { get; set; } = new();

    [JsonPropertyName("summaryParagraphs")]
    public List<string> SummaryParagraphs { get; set; } = new();

    [JsonPropertyName("ctaText")]
    public string CtaText { get; set; } = string.Empty;

    [JsonPropertyName("referenceLinks")]
    public List<YoutubeReferenceLinkDto> ReferenceLinks { get; set; } = new();

    [JsonPropertyName("chapters")]
    public List<YoutubeChapterDto> Chapters { get; set; } = new();

    [JsonPropertyName("bottomHashtags")]
    public List<string> BottomHashtags { get; set; } = new();

    [JsonPropertyName("renderedText")]
    public string RenderedText { get; set; } = string.Empty;

    [JsonPropertyName("charCount")]
    public int CharCount { get; set; }

    [JsonPropertyName("maxCharLimit")]
    public int MaxCharLimit { get; set; } = 5000;

    [JsonPropertyName("totalRenderDurationSec")]
    public double TotalRenderDurationSec { get; set; }

    [JsonPropertyName("providerUsed")]
    public string? ProviderUsed { get; set; }

    [JsonPropertyName("generatedAtUtc")]
    public DateTime? GeneratedAtUtc { get; set; }

    [JsonPropertyName("edlVersion")]
    public int EdlVersion { get; set; }

    [JsonPropertyName("customInstruction")]
    public string? CustomInstruction { get; set; }
}

public class CoverHeadlineSuggestionDto
{
    [JsonPropertyName("videoTitle")]
    public string? VideoTitle { get; set; }

    [JsonPropertyName("angleTag")]
    public string? AngleTag { get; set; }

    [JsonPropertyName("topWhiteLine")]
    public string TopWhiteLine { get; set; } = string.Empty;

    [JsonPropertyName("middleYellowLine")]
    public string MiddleYellowLine { get; set; } = string.Empty;

    [JsonPropertyName("bottomRedBadge")]
    public string BottomRedBadge { get; set; } = string.Empty;

    [JsonPropertyName("backgroundPrompt")]
    public string? BackgroundPrompt { get; set; }

    [JsonPropertyName("visualRationale")]
    public string? VisualRationale { get; set; }
}

public class GenerateCoverConceptRequestDto
{
    [JsonPropertyName("customHint")]
    public string? CustomHint { get; set; }

    [JsonPropertyName("videoTitle")]
    public string? VideoTitle { get; set; }
}

public class HarmonizePortraitRequestDto
{
    [JsonPropertyName("portraitAssetKey")]
    public string PortraitAssetKey { get; set; } = string.Empty;

    [JsonPropertyName("backgroundAssetKey")]
    public string BackgroundAssetKey { get; set; } = string.Empty;

    [JsonPropertyName("rimSide")]
    public string RimSide { get; set; } = "left";

    [JsonPropertyName("rimColorHex")]
    public string? RimColorHex { get; set; }

    [JsonPropertyName("rimStrength")]
    public double RimStrength { get; set; } = 0.55;

    [JsonPropertyName("colorMatchStrength")]
    public double ColorMatchStrength { get; set; } = 0.45;
}

public class AiCompositePortraitRequestDto
{
    [JsonPropertyName("backgroundAssetKey")]
    public string BackgroundAssetKey { get; set; } = string.Empty;

    [JsonPropertyName("portraitAssetKey")]
    public string PortraitAssetKey { get; set; } = string.Empty;

    [JsonPropertyName("speakerSide")]
    public string SpeakerSide { get; set; } = "right";

    [JsonPropertyName("customInstruction")]
    public string? CustomInstruction { get; set; }
}

public class AiCompositePortraitResultDto
{
    [JsonPropertyName("assetKey")]
    public string AssetKey { get; set; } = string.Empty;

    [JsonPropertyName("providerUsed")]
    public string ProviderUsed { get; set; } = string.Empty;

    [JsonPropertyName("width")]
    public int Width { get; set; } = 1920;

    [JsonPropertyName("height")]
    public int Height { get; set; } = 1080;
}

public class GenerateFreeformImageRequestDto
{
    [JsonPropertyName("prompt")]
    public string Prompt { get; set; } = string.Empty;

    [JsonPropertyName("aspectRatio")]
    public string AspectRatio { get; set; } = "16:9";

    [JsonPropertyName("stylePreset")]
    public string StylePreset { get; set; } = "editorial_cinema";

    [JsonPropertyName("includeText")]
    public bool IncludeText { get; set; }

    [JsonPropertyName("textOverlayInstruction")]
    public string? TextOverlayInstruction { get; set; }

    [JsonPropertyName("projectId")]
    public string? ProjectId { get; set; }
}

public class FreeformImageResultDto
{
    [JsonPropertyName("assetKey")]
    public string AssetKey { get; set; } = string.Empty;

    [JsonPropertyName("width")]
    public int Width { get; set; }

    [JsonPropertyName("height")]
    public int Height { get; set; }

    [JsonPropertyName("promptUsed")]
    public string PromptUsed { get; set; } = string.Empty;

    [JsonPropertyName("providerUsed")]
    public string ProviderUsed { get; set; } = string.Empty;

    [JsonPropertyName("projectScope")]
    public string ProjectScope { get; set; } = "photo-studio";
}

public class CoverEraseStrokeDto
{
    [JsonPropertyName("points")]
    public List<double> Points { get; set; } = new();

    [JsonPropertyName("size")]
    public double Size { get; set; } = 36;

    [JsonPropertyName("hardness")]
    public double Hardness { get; set; } = 0.6;
}

public class CoverConceptResultDto
{
    [JsonPropertyName("headlines")]
    public List<CoverHeadlineSuggestionDto> Headlines { get; set; } = new();

    [JsonPropertyName("backgroundPrompt")]
    public string BackgroundPrompt { get; set; } = string.Empty;

    [JsonPropertyName("providerUsed")]
    public string ProviderUsed { get; set; } = string.Empty;
}

public class GenerateCoverBackgroundRequestDto
{
    [JsonPropertyName("prompt")]
    public string Prompt { get; set; } = string.Empty;
}

public class CoverBackgroundResultDto
{
    [JsonPropertyName("assetKey")]
    public string AssetKey { get; set; } = string.Empty;

    [JsonPropertyName("promptUsed")]
    public string PromptUsed { get; set; } = string.Empty;

    [JsonPropertyName("providerUsed")]
    public string ProviderUsed { get; set; } = string.Empty;
}

public class CutoutFrameRequestDto
{
    [JsonPropertyName("timestampSec")]
    public double TimestampSec { get; set; }

    [JsonPropertyName("useNanoBananaEnhance")]
    public bool UseNanoBananaEnhance { get; set; }
}

public class CutoutAssetRequestDto
{
    [JsonPropertyName("sourceAssetKey")]
    public string SourceAssetKey { get; set; } = string.Empty;
}

public class SpeakerCutoutResultDto
{
    [JsonPropertyName("assetKey")]
    public string AssetKey { get; set; } = string.Empty;

    [JsonPropertyName("width")]
    public int Width { get; set; }

    [JsonPropertyName("height")]
    public int Height { get; set; }

    [JsonPropertyName("timestampSec")]
    public double TimestampSec { get; set; }

    [JsonPropertyName("score")]
    public int? Score { get; set; }

    [JsonPropertyName("reason")]
    public string? Reason { get; set; }

    [JsonPropertyName("engine")]
    public string Engine { get; set; } = "birefnet-portrait";
}

public class PoseCandidateDto
{
    [JsonPropertyName("rank")]
    public int Rank { get; set; }

    [JsonPropertyName("timestampSec")]
    public double TimestampSec { get; set; }

    [JsonPropertyName("score")]
    public int Score { get; set; }

    [JsonPropertyName("reason")]
    public string Reason { get; set; } = string.Empty;

    [JsonPropertyName("hasHandGesture")]
    public bool HasHandGesture { get; set; }

    [JsonPropertyName("previewAssetKey")]
    public string PreviewAssetKey { get; set; } = string.Empty;

    [JsonPropertyName("cutoutAssetKey")]
    public string? CutoutAssetKey { get; set; }

    [JsonPropertyName("cutoutWidth")]
    public int CutoutWidth { get; set; }

    [JsonPropertyName("cutoutHeight")]
    public int CutoutHeight { get; set; }
}

public class AutoBestPosesResultDto
{
    [JsonPropertyName("bestCutout")]
    public SpeakerCutoutResultDto? BestCutout { get; set; }

    [JsonPropertyName("candidates")]
    public List<PoseCandidateDto> Candidates { get; set; } = new();

    [JsonPropertyName("sampledCount")]
    public int SampledCount { get; set; }
}

public class CoverLayerDto
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    /// <summary>
    /// ai_background | speaker_cutout | shape_rect | text | frame_border | image
    /// </summary>
    [JsonPropertyName("type")]
    public string Type { get; set; } = "text";

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("x")]
    public double X { get; set; }

    [JsonPropertyName("y")]
    public double Y { get; set; }

    [JsonPropertyName("width")]
    public double Width { get; set; }

    [JsonPropertyName("height")]
    public double Height { get; set; }

    [JsonPropertyName("scaleX")]
    public double ScaleX { get; set; } = 1.0;

    [JsonPropertyName("scaleY")]
    public double ScaleY { get; set; } = 1.0;

    [JsonPropertyName("rotation")]
    public double Rotation { get; set; }

    [JsonPropertyName("skewX")]
    public double SkewX { get; set; }

    [JsonPropertyName("opacity")]
    public double Opacity { get; set; } = 1.0;

    [JsonPropertyName("visible")]
    public bool Visible { get; set; } = true;

    [JsonPropertyName("locked")]
    public bool Locked { get; set; }

    [JsonPropertyName("zIndex")]
    public int ZIndex { get; set; }

    // Görsel / Dekupe Katman Özellikleri
    [JsonPropertyName("assetKey")]
    public string? AssetKey { get; set; }

    [JsonPropertyName("flipX")]
    public bool FlipX { get; set; }

    [JsonPropertyName("sourceTimestampSec")]
    public double? SourceTimestampSec { get; set; }

    [JsonPropertyName("blurRadius")]
    public double BlurRadius { get; set; }

    [JsonPropertyName("brightness")]
    public double Brightness { get; set; }

    [JsonPropertyName("contrast")]
    public double Contrast { get; set; }

    // Metin ve Şekil Katman Özellikleri
    [JsonPropertyName("text")]
    public string? Text { get; set; }

    [JsonPropertyName("fontFamily")]
    public string? FontFamily { get; set; }

    [JsonPropertyName("fontWeight")]
    public string? FontWeight { get; set; }

    [JsonPropertyName("fontSize")]
    public double FontSize { get; set; } = 72;

    [JsonPropertyName("lineHeight")]
    public double LineHeight { get; set; } = 1.05;

    [JsonPropertyName("letterSpacing")]
    public double LetterSpacing { get; set; }

    [JsonPropertyName("align")]
    public string? Align { get; set; }

    [JsonPropertyName("fill")]
    public string? Fill { get; set; }

    [JsonPropertyName("stroke")]
    public string? Stroke { get; set; }

    [JsonPropertyName("strokeWidth")]
    public double StrokeWidth { get; set; }

    [JsonPropertyName("cornerRadius")]
    public double CornerRadius { get; set; }

    // Çerçeve Katman Özellikleri
    [JsonPropertyName("inset")]
    public double Inset { get; set; }

    [JsonPropertyName("borderWidth")]
    public double BorderWidth { get; set; }

    // Gölge Özellikleri
    [JsonPropertyName("shadowColor")]
    public string? ShadowColor { get; set; }

    [JsonPropertyName("shadowBlur")]
    public double ShadowBlur { get; set; }

    [JsonPropertyName("shadowOffsetX")]
    public double ShadowOffsetX { get; set; }

    [JsonPropertyName("shadowOffsetY")]
    public double ShadowOffsetY { get; set; }

    [JsonPropertyName("shadowOpacity")]
    public double ShadowOpacity { get; set; } = 0.6;

    // Photoshop Katman Stili, Karışım Modu & Renk Düzenleme (Non-destructive)
    [JsonPropertyName("blendMode")]
    public string? BlendMode { get; set; }

    [JsonPropertyName("saturation")]
    public double Saturation { get; set; }

    [JsonPropertyName("hue")]
    public double Hue { get; set; }

    [JsonPropertyName("warmth")]
    public double Warmth { get; set; }

    [JsonPropertyName("sharpen")]
    public double Sharpen { get; set; }

    [JsonPropertyName("rimGlowColor")]
    public string? RimGlowColor { get; set; }

    [JsonPropertyName("rimGlowBlur")]
    public double RimGlowBlur { get; set; }

    [JsonPropertyName("rimGlowOpacity")]
    public double RimGlowOpacity { get; set; }

    [JsonPropertyName("gradientColor1")]
    public string? GradientColor1 { get; set; }

    [JsonPropertyName("gradientColor2")]
    public string? GradientColor2 { get; set; }

    [JsonPropertyName("gradientAngle")]
    public double GradientAngle { get; set; }

    [JsonPropertyName("shapeKind")]
    public string? ShapeKind { get; set; }

    [JsonPropertyName("points")]
    public List<double>? Points { get; set; }

    [JsonPropertyName("eraseStrokes")]
    public List<CoverEraseStrokeDto>? EraseStrokes { get; set; }

    [JsonPropertyName("baseAssetKey")]
    public string? BaseAssetKey { get; set; }
}

public class CoverDesignDto
{
    [JsonPropertyName("templateId")]
    public string TemplateId { get; set; } = "arayis_signature_v1";

    [JsonPropertyName("videoTitle")]
    public string? VideoTitle { get; set; }

    [JsonPropertyName("canvasWidth")]
    public int CanvasWidth { get; set; } = 1920;

    [JsonPropertyName("canvasHeight")]
    public int CanvasHeight { get; set; } = 1080;

    [JsonPropertyName("aiPrompt")]
    public string? AiPrompt { get; set; }

    [JsonPropertyName("headlineSuggestions")]
    public List<CoverHeadlineSuggestionDto>? HeadlineSuggestions { get; set; }

    [JsonPropertyName("poseCandidates")]
    public List<PoseCandidateDto>? PoseCandidates { get; set; }

    [JsonPropertyName("layers")]
    public List<CoverLayerDto> Layers { get; set; } = new();

    [JsonPropertyName("updatedAtUtc")]
    public DateTime? UpdatedAtUtc { get; set; }
}

public class YoutubePackageDto
{
    [JsonPropertyName("description")]
    public YoutubeDescriptionDto? Description { get; set; }

    [JsonPropertyName("coverDesign")]
    public CoverDesignDto? CoverDesign { get; set; }
}

public class GenerateYoutubeDescriptionRequestDto
{
    [JsonPropertyName("customInstruction")]
    public string? CustomInstruction { get; set; }

    [JsonPropertyName("topHashtagCount")]
    public int TopHashtagCount { get; set; } = 4;

    [JsonPropertyName("bottomHashtagCount")]
    public int BottomHashtagCount { get; set; } = 16;

    [JsonPropertyName("overrideProvider")]
    public string? OverrideProvider { get; set; }

    [JsonPropertyName("referenceLinksOverride")]
    public List<YoutubeReferenceLinkDto>? ReferenceLinksOverride { get; set; }

    [JsonPropertyName("videoTitleOverride")]
    public string? VideoTitleOverride { get; set; }
}

public class SaveYoutubeDescriptionRequestDto
{
    [JsonPropertyName("renderedText")]
    public string RenderedText { get; set; } = string.Empty;

    [JsonPropertyName("topHashtags")]
    public List<string>? TopHashtags { get; set; }

    [JsonPropertyName("summaryParagraphs")]
    public List<string>? SummaryParagraphs { get; set; }

    [JsonPropertyName("ctaText")]
    public string? CtaText { get; set; }

    [JsonPropertyName("referenceLinks")]
    public List<YoutubeReferenceLinkDto>? ReferenceLinks { get; set; }

    [JsonPropertyName("chapters")]
    public List<YoutubeChapterDto>? Chapters { get; set; }

    [JsonPropertyName("bottomHashtags")]
    public List<string>? BottomHashtags { get; set; }

    [JsonPropertyName("customInstruction")]
    public string? CustomInstruction { get; set; }
}

public class ChannelYoutubePresetDto
{
    [JsonPropertyName("channelName")]
    public string ChannelName { get; set; } = "Arayış";

    [JsonPropertyName("referenceSectionHeader")]
    public string ReferenceSectionHeader { get; set; } = "🔗 Referans ve Kaynak Bağlantıları:";

    [JsonPropertyName("chaptersSectionHeader")]
    public string ChaptersSectionHeader { get; set; } = "📌 Videonun Bölümleri:";

    [JsonPropertyName("referenceLinks")]
    public List<YoutubeReferenceLinkDto> ReferenceLinks { get; set; } = new()
    {
        new YoutubeReferenceLinkDto
        {
            Label = "Referans Eğitim YouTube Kanalı",
            Url = "https://www.youtube.com/@rfrnscom"
        },
        new YoutubeReferenceLinkDto
        {
            Label = "Referans Eğitim Platformu",
            Url = "https://rfrns.com/"
        }
    };
}

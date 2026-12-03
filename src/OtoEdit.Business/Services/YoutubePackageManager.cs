using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Mscc.GenerativeAI;
using OtoEdit.Business.DTOs.YoutubePackage;
using OtoEdit.Business.Exceptions;
using OtoEdit.Business.Interfaces;
using OtoEdit.Data.Context;

namespace OtoEdit.Business.Services;

public class YoutubePackageManager : IYoutubePackageService
{
    public const int HardMaxDescriptionChars = 5000;
    public const int SafeTargetMaxChars = 4950;

    private const string PresetRedisKey = "otoedit:settings:youtube_preset";
    private static readonly CultureInfo TrCulture = new("tr-TR");
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false
    };

    private readonly AppDbContext _dbContext;
    private readonly IEdlService _edlService;
    private readonly IAiProviderSettingsService _aiSettingsService;
    private readonly ICacheService _cacheService;
    private readonly IFileStorageService _fileStorageService;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<YoutubePackageManager> _logger;

    private readonly string? _geminiApiKey;
    private readonly string? _groqApiKey;
    private readonly string _proxyUrlFallback;
    private readonly string? _proxyKeyFallback;
    private readonly string _geminiModel;
    private readonly string _groqModel;
    private readonly string _proxyModelFallback;
    private readonly string _visionWorkerBaseUrl;
    private readonly string _internalApiKey;
    private readonly string _presetFilePath;

    public YoutubePackageManager(
        AppDbContext dbContext,
        IEdlService edlService,
        IAiProviderSettingsService aiSettingsService,
        ICacheService cacheService,
        IFileStorageService fileStorageService,
        IHttpClientFactory httpClientFactory,
        IConfiguration config,
        ILogger<YoutubePackageManager> logger)
    {
        _dbContext = dbContext;
        _edlService = edlService;
        _aiSettingsService = aiSettingsService;
        _cacheService = cacheService;
        _fileStorageService = fileStorageService;
        _httpClientFactory = httpClientFactory;
        _logger = logger;

        var rawGeminiKey = config["Gemini:ApiKey"] ?? config["GEMINI_API_KEY"] ?? config["GEMINI_API_KEYS"];
        _geminiApiKey = rawGeminiKey?
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .FirstOrDefault();
        _groqApiKey = config["Groq:ApiKey"] ?? config["GROQ_API_KEY"];

        var rawProxyUrl = config["Antigravity:ProxyUrl"] ?? config["ANTIGRAVITY_PROXY_URL"] ?? "http://localhost:8045/v1";
        if (rawProxyUrl.Contains("host.docker.internal", StringComparison.OrdinalIgnoreCase))
        {
            rawProxyUrl = rawProxyUrl.Replace("host.docker.internal", "localhost", StringComparison.OrdinalIgnoreCase);
        }

        _proxyUrlFallback = rawProxyUrl;
        _proxyKeyFallback = config["Antigravity:ProxyKey"] ?? config["ANTIGRAVITY_PROXY_KEY"] ?? config["GEMINI_API_KEY"];
        _geminiModel = config["Gemini:Model"] ?? config["GEMINI_MODEL"] ?? "gemini-2.0-flash";
        _groqModel = config["Groq:Model"] ?? config["GROQ_MODEL"] ?? "openai/gpt-oss-120b";
        _proxyModelFallback = config["Antigravity:ProxyModel"] ?? config["ANTIGRAVITY_PROXY_MODEL"] ?? "gemini-3.8-flash-tiered";
        _visionWorkerBaseUrl = (config["VisionWorker:BaseUrl"] ?? config["VISION_WORKER_URL"] ?? "http://localhost:8090").TrimEnd('/');
        _internalApiKey = config["ApiKey"] ?? config["ADMIN_API_KEY"] ?? "SUPER_SECRET_OTOEDIT_KEY_123!";
        _presetFilePath = Path.Combine(AppContext.BaseDirectory, "youtube_channel_preset.json");
    }

    public async Task<YoutubePackageDto> GetYoutubePackageAsync(Guid projectId, CancellationToken cancellationToken = default)
    {
        var edlDto = await _edlService.GetEdlAsync(projectId, cancellationToken);
        var root = edlDto.Edl;

        if (TryGetPropertyCaseInsensitive(root, "youtubePackage", out var pkgEl) ||
            TryGetPropertyCaseInsensitive(root, "youtube_package", out pkgEl))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<YoutubePackageDto>(pkgEl.GetRawText(), JsonOpts);
                if (parsed != null)
                {
                    return parsed;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Mevcut youtubePackage verisi ayrıştırılamadı: ProjectId={ProjectId}", projectId);
            }
        }

        return new YoutubePackageDto();
    }

    public async Task<YoutubeDescriptionDto> GenerateDescriptionAsync(
        Guid projectId,
        GenerateYoutubeDescriptionRequestDto request,
        CancellationToken cancellationToken = default)
    {
        request ??= new GenerateYoutubeDescriptionRequestDto();

        var edlDto = await _edlService.GetEdlAsync(projectId, cancellationToken);
        var project = await _dbContext.Projects
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == projectId, cancellationToken);

        string projectTitle = !string.IsNullOrWhiteSpace(request.VideoTitleOverride)
            ? request.VideoTitleOverride.Trim()
            : (project?.Ad ?? "Video Projesi");
        var preset = await GetChannelPresetAsync(cancellationToken);

        var referenceLinks = (request.ReferenceLinksOverride != null && request.ReferenceLinksOverride.Count > 0)
            ? request.ReferenceLinksOverride
                .Where(r => !string.IsNullOrWhiteSpace(r.Label) && !string.IsNullOrWhiteSpace(r.Url))
                .ToList()
            : preset.ReferenceLinks;

        // 1. Kesimler ve xfade geçişleri düşülmüş gerçek render zaman çizelgesini çıkar
        var projection = SequenceTimelineProjector.Project(edlDto.Edl);
        if (projection.Lines.Count == 0)
        {
            throw new BusinessException(
                "Bu projede kesim sonrası konuşma transkripti bulunamadı. Lütfen video analizinin tamamlandığından ve tüm videonun kesilmediğinden emin olun.");
        }

        int topCount = Math.Clamp(request.TopHashtagCount <= 0 ? 4 : request.TopHashtagCount, 3, 5);
        int bottomCount = Math.Clamp(request.BottomHashtagCount <= 0 ? 14 : request.BottomHashtagCount, 6, 25);

        string compactTranscript = BuildWindowedTranscriptForPrompt(projection);

        // Sabit referans bloğunun karakter uzunluğunu düşerek LLM'e zengin hedef bütçe (3900-4650 toplam karakter) bildir
        int referenceChars = FormatReferenceSection(preset, referenceLinks).Length;
        int targetTotalBudget = Math.Min(4650, SafeTargetMaxChars - 150);
        int dynamicContentBudget = Math.Max(2800, targetTotalBudget - referenceChars);

        int effectiveBottomCount = Math.Clamp(request.BottomHashtagCount <= 0 ? 16 : request.BottomHashtagCount, 6, 25);
        bottomCount = effectiveBottomCount;

        var (systemPrompt, userPrompt) = BuildPrompts(
            projectTitle: projectTitle,
            channelName: preset.ChannelName,
            totalRenderDurationSec: projection.TotalRenderDurationSec,
            topTagCount: topCount,
            bottomTagCount: bottomCount,
            dynamicBudgetChars: dynamicContentBudget,
            customInstruction: request.CustomInstruction,
            projectedTranscript: compactTranscript);

        var (llmDraft, providerUsed) = await GenerateStructuredDraftWithFallbackAsync(
            systemPrompt,
            userPrompt,
            request.OverrideProvider,
            projection,
            projectTitle,
            preset.ChannelName,
            cancellationToken);

        // 2. Deterministik doğrulama, dakika sabitleme ve <= 5000 karakter bütçe kalkanı
        var finalDto = AssembleAndEnforceLimit(
            draft: llmDraft,
            projection: projection,
            preset: preset,
            referenceLinks: referenceLinks,
            topTagCount: topCount,
            bottomTagCount: bottomCount,
            edlVersion: edlDto.Versiyon,
            providerUsed: providerUsed,
            customInstruction: request.CustomInstruction);

        // 3. EDL içine kalıcı kaydet (coverDesign alanına dokunmadan)
        await PersistDescriptionToEdlAsync(projectId, finalDto, cancellationToken);

        return finalDto;
    }

    public async Task<YoutubeDescriptionDto> SaveDescriptionAsync(
        Guid projectId,
        SaveYoutubeDescriptionRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.RenderedText))
        {
            throw new BusinessException("Kaydedilecek açıklama metni boş olamaz.");
        }

        string normalizedText = request.RenderedText.Replace("\r\n", "\n").Trim();
        if (normalizedText.Length > HardMaxDescriptionChars)
        {
            int overflow = normalizedText.Length - HardMaxDescriptionChars;
            throw new BusinessException(
                $"YouTube açıklaması en fazla {HardMaxDescriptionChars} karakter olabilir. Mevcut metin {normalizedText.Length} karakter ({overflow} karakter fazla).");
        }

        var existingPkg = await GetYoutubePackageAsync(projectId, cancellationToken);
        var edlDto = await _edlService.GetEdlAsync(projectId, cancellationToken);
        var projection = SequenceTimelineProjector.Project(edlDto.Edl);

        var existingDesc = existingPkg.Description ?? new YoutubeDescriptionDto();
        var updated = new YoutubeDescriptionDto
        {
            TopHashtags = request.TopHashtags ?? existingDesc.TopHashtags,
            SummaryParagraphs = request.SummaryParagraphs ?? existingDesc.SummaryParagraphs,
            CtaText = request.CtaText ?? existingDesc.CtaText,
            ReferenceLinks = request.ReferenceLinks ?? existingDesc.ReferenceLinks,
            Chapters = request.Chapters ?? ParseChaptersFromRenderedText(normalizedText, projection.KeptSpans, existingDesc.Chapters),
            BottomHashtags = request.BottomHashtags ?? existingDesc.BottomHashtags,
            RenderedText = normalizedText,
            CharCount = normalizedText.Length,
            MaxCharLimit = HardMaxDescriptionChars,
            TotalRenderDurationSec = projection.TotalRenderDurationSec,
            ProviderUsed = existingDesc.ProviderUsed ?? "manual",
            GeneratedAtUtc = DateTime.UtcNow,
            EdlVersion = edlDto.Versiyon,
            CustomInstruction = request.CustomInstruction ?? existingDesc.CustomInstruction
        };

        await PersistDescriptionToEdlAsync(projectId, updated, cancellationToken);
        return updated;
    }

    public async Task<ChannelYoutubePresetDto> GetChannelPresetAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            var cached = await _cacheService.GetAsync<ChannelYoutubePresetDto>(PresetRedisKey, cancellationToken);
            if (cached != null && !string.IsNullOrWhiteSpace(cached.ChannelName))
            {
                return cached;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Redis'ten YouTube kanal şablonu okunamadı: {Message}", ex.Message);
        }

        if (File.Exists(_presetFilePath))
        {
            try
            {
                var raw = await File.ReadAllTextAsync(_presetFilePath, cancellationToken);
                var fromDisk = JsonSerializer.Deserialize<ChannelYoutubePresetDto>(raw, JsonOpts);
                if (fromDisk != null && !string.IsNullOrWhiteSpace(fromDisk.ChannelName))
                {
                    return fromDisk;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Diskten YouTube kanal şablonu okunamadı.");
            }
        }

        return new ChannelYoutubePresetDto();
    }

    public async Task<ChannelYoutubePresetDto> UpdateChannelPresetAsync(
        ChannelYoutubePresetDto preset,
        CancellationToken cancellationToken = default)
    {
        if (preset == null)
        {
            throw new BusinessException("Kanal şablonu boş olamaz.");
        }

        var normalized = new ChannelYoutubePresetDto
        {
            ChannelName = string.IsNullOrWhiteSpace(preset.ChannelName) ? "Arayış" : preset.ChannelName.Trim(),
            ReferenceSectionHeader = string.IsNullOrWhiteSpace(preset.ReferenceSectionHeader)
                ? "🔗 Referans ve Kaynak Bağlantıları:"
                : preset.ReferenceSectionHeader.Trim(),
            ChaptersSectionHeader = string.IsNullOrWhiteSpace(preset.ChaptersSectionHeader)
                ? "📌 Videonun Bölümleri:"
                : preset.ChaptersSectionHeader.Trim(),
            ReferenceLinks = (preset.ReferenceLinks ?? new List<YoutubeReferenceLinkDto>())
                .Where(l => !string.IsNullOrWhiteSpace(l.Label) && !string.IsNullOrWhiteSpace(l.Url))
                .Select(l => new YoutubeReferenceLinkDto
                {
                    Label = l.Label.Trim(),
                    Url = l.Url.Trim()
                })
                .ToList()
        };

        try
        {
            await _cacheService.SetAsync(PresetRedisKey, normalized, TimeSpan.FromDays(365), cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning("YouTube kanal şablonu Redis'e yazılamadı: {Message}", ex.Message);
        }

        try
        {
            await File.WriteAllTextAsync(
                _presetFilePath,
                JsonSerializer.Serialize(normalized, new JsonSerializerOptions
                {
                    Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
                    WriteIndented = true
                }),
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "YouTube kanal şablonu diske yazılamadı.");
        }

        return normalized;
    }

    /// <summary>
    /// Ham LLM taslağını alır, 6 parçalı zorunlu şablonu kurar, dakikaları doğrular ve
    /// toplam metni kesin olarak &lt;= 5000 karakter (hedef &lt;= 4950) sınırında tutar.
    /// Birim testlerinden doğrudan çağrılabilmesi için public static tasarlanmıştır.
    /// </summary>
    public static YoutubeDescriptionDto AssembleAndEnforceLimit(
        LlmYoutubeDraft draft,
        TimelineProjectionResult projection,
        ChannelYoutubePresetDto preset,
        List<YoutubeReferenceLinkDto> referenceLinks,
        int topTagCount = 4,
        int bottomTagCount = 14,
        int edlVersion = 1,
        string providerUsed = "ai",
        string? customInstruction = null)
    {
        var seenTags = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var topTags = NormalizeHashtags(draft.TopHashtags, seenTags, maxCount: topTagCount);
        if (topTags.Count == 0)
        {
            topTags = NormalizeHashtags(new[] { "#felsefe", "#düşünce", "#bilim", $"#{SlugifyTag(preset.ChannelName)}" }, seenTags, topTagCount);
        }

        var bottomTags = NormalizeHashtags(draft.BottomHashtags, seenTags, maxCount: Math.Min(bottomTagCount, 50));
        string channelTag = $"#{SlugifyTag(preset.ChannelName)}";
        if (!string.IsNullOrWhiteSpace(channelTag) && channelTag.Length > 1 && seenTags.Add(channelTag.ToLower(TrCulture)))
        {
            bottomTags.Insert(0, channelTag);
        }

        var paragraphs = (draft.SummaryParagraphs ?? new List<string>())
            .Select(p => CleanSingleParagraph(p))
            .Where(p => !string.IsNullOrWhiteSpace(p))
            .Take(3)
            .ToList();

        if (paragraphs.Count == 0)
        {
            paragraphs.Add("Bu videoda ele aldığımız konunun bilimsel, felsefi ve kavramsal boyutlarını derinlemesine inceliyoruz.");
        }

        string cta = CleanSingleParagraph(draft.CtaText);
        if (string.IsNullOrWhiteSpace(cta))
        {
            cta = $"Bu derin tefekkür yolculuğunda videoyu beğenmeyi ve {preset.ChannelName} kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇";
        }
        else if (!cta.Contains("👇"))
        {
            cta = cta.TrimEnd() + " 👇";
        }

        var chapters = NormalizeAndValidateChapters(draft.Chapters, projection);

        string RenderCurrent() => RenderFormattedDescription(
            topTags,
            paragraphs,
            cta,
            preset,
            referenceLinks,
            chapters,
            bottomTags);

        string rendered = RenderCurrent();

        // KADEMELİ 5000 KARAKTER BÜTÇE KALKANI (Asla kelime ortasından veya link/dakika bozarak kesmez!)
        // Aşama A: Alt etiketleri sondan eksilt (en az 5 alt etiket kalana kadar)
        while (rendered.Length > SafeTargetMaxChars && bottomTags.Count > 5)
        {
            bottomTags.RemoveAt(bottomTags.Count - 1);
            rendered = RenderCurrent();
        }

        // Aşama B: Çok uzun bölüm başlıklarındaki parantez içi detayları veya aşırı uzun kuyrukları kısalt
        if (rendered.Length > SafeTargetMaxChars)
        {
            for (int i = 0; i < chapters.Count && rendered.Length > SafeTargetMaxChars; i++)
            {
                if (chapters[i].Title.Length > 72)
                {
                    chapters[i].Title = TrimAtWordBoundary(chapters[i].Title, 68);
                }
            }
            rendered = RenderCurrent();
        }

        // Aşama C: Özet paragraflarını cümle sınırlarından dengeli sıkıştır (dakikalar ve linkler %100 korunur!)
        int guardIterations = 0;
        while (rendered.Length > SafeTargetMaxChars && guardIterations < 25)
        {
            guardIterations++;
            int longestIdx = 0;
            for (int i = 1; i < paragraphs.Count; i++)
            {
                if (paragraphs[i].Length > paragraphs[longestIdx].Length)
                {
                    longestIdx = i;
                }
            }

            if (paragraphs[longestIdx].Length <= 160)
                break;

            int excess = rendered.Length - SafeTargetMaxChars;
            int targetLen = Math.Max(150, paragraphs[longestIdx].Length - Math.Max(80, excess + 25));
            paragraphs[longestIdx] = TrimParagraphGracefully(paragraphs[longestIdx], targetLen);
            rendered = RenderCurrent();
        }

        // Aşama D: Yine de > 5000 ise (ör. 60+ bölümlü devasa video) kalan alt etiketleri kaldır ve bölüm başlıklarını 48 karaktere çek
        while (rendered.Length > HardMaxDescriptionChars && bottomTags.Count > 0)
        {
            bottomTags.RemoveAt(bottomTags.Count - 1);
            rendered = RenderCurrent();
        }

        if (rendered.Length > HardMaxDescriptionChars)
        {
            foreach (var ch in chapters)
            {
                if (ch.Title.Length > 45)
                {
                    ch.Title = TrimAtWordBoundary(ch.Title, 44);
                }
            }
            rendered = RenderCurrent();
        }

        if (rendered.Length > HardMaxDescriptionChars)
        {
            rendered = rendered[..HardMaxDescriptionChars].TrimEnd();
        }

        return new YoutubeDescriptionDto
        {
            TopHashtags = topTags,
            SummaryParagraphs = paragraphs,
            CtaText = cta,
            ReferenceLinks = referenceLinks,
            Chapters = chapters,
            BottomHashtags = bottomTags,
            RenderedText = rendered,
            CharCount = rendered.Length,
            MaxCharLimit = HardMaxDescriptionChars,
            TotalRenderDurationSec = projection.TotalRenderDurationSec,
            ProviderUsed = providerUsed,
            GeneratedAtUtc = DateTime.UtcNow,
            EdlVersion = edlVersion,
            CustomInstruction = customInstruction
        };
    }

    public static string RenderFormattedDescription(
        IReadOnlyList<string> topHashtags,
        IReadOnlyList<string> summaryParagraphs,
        string ctaText,
        ChannelYoutubePresetDto preset,
        IReadOnlyList<YoutubeReferenceLinkDto> referenceLinks,
        IReadOnlyList<YoutubeChapterDto> chapters,
        IReadOnlyList<string> bottomHashtags)
    {
        var sb = new StringBuilder(4200);

        // 1. Üst Ana Etiketler
        if (topHashtags.Count > 0)
        {
            sb.Append(string.Join(' ', topHashtags));
            sb.Append("\n\n");
        }

        // 2. Video Özeti (2 Zengin Paragraf)
        for (int i = 0; i < summaryParagraphs.Count; i++)
        {
            if (string.IsNullOrWhiteSpace(summaryParagraphs[i])) continue;
            sb.Append(summaryParagraphs[i].Trim());
            sb.Append("\n\n");
        }

        // 3. Yorum & Abonelik Çağrısı (CTA)
        if (!string.IsNullOrWhiteSpace(ctaText))
        {
            sb.Append(ctaText.Trim());
            sb.Append("\n\n");
        }

        // 4. Referans ve Kaynak Bağlantıları
        string refBlock = FormatReferenceSection(preset, referenceLinks);
        if (!string.IsNullOrWhiteSpace(refBlock))
        {
            sb.Append(refBlock);
            sb.Append("\n\n");
        }

        // 5. 📌 Videonun Bölümleri
        string chaptersHeader = string.IsNullOrWhiteSpace(preset.ChaptersSectionHeader)
            ? "📌 Videonun Bölümleri:"
            : preset.ChaptersSectionHeader.Trim();
        sb.Append(chaptersHeader);
        sb.Append('\n');
        foreach (var ch in chapters)
        {
            sb.Append(ch.FormattedTime);
            sb.Append(' ');
            sb.Append(ch.Title.Trim());
            sb.Append('\n');
        }

        // 6. Alt Genişletilmiş Etiketler
        if (bottomHashtags.Count > 0)
        {
            sb.Append('\n');
            sb.Append(string.Join(' ', bottomHashtags));
        }

        return sb.ToString().Replace("\r\n", "\n").Trim();
    }

    private static string FormatReferenceSection(
        ChannelYoutubePresetDto preset,
        IReadOnlyList<YoutubeReferenceLinkDto> links)
    {
        if (links == null || links.Count == 0)
            return string.Empty;

        var sb = new StringBuilder();
        string header = string.IsNullOrWhiteSpace(preset.ReferenceSectionHeader)
            ? "🔗 Referans ve Kaynak Bağlantıları:"
            : preset.ReferenceSectionHeader.Trim();
        sb.Append(header);

        foreach (var link in links)
        {
            if (string.IsNullOrWhiteSpace(link.Label) || string.IsNullOrWhiteSpace(link.Url))
                continue;

            sb.Append("\n👉 ");
            sb.Append(link.Label.Trim());
            sb.Append(": ");
            sb.Append(link.Url.Trim());
        }

        return sb.ToString();
    }

    private static List<YoutubeChapterDto> NormalizeAndValidateChapters(
        List<LlmChapterItem>? rawChapters,
        TimelineProjectionResult projection)
    {
        var linesById = projection.Lines.ToDictionary(l => l.Index + 1);
        var parsed = new List<(double RenderSec, double? SourceSec, string Title)>();

        if (rawChapters != null)
        {
            foreach (var item in rawChapters)
            {
                if (item == null || string.IsNullOrWhiteSpace(item.Title))
                    continue;

                double sec = -1;
                double? pinnedSource = null;

                // ÖNCELİKLİ KİLİT: LLM geçerli bir lineId döndürdüyse doğrudan o cümlenin gerçek render/kaynak saniyesini al!
                if (item.LineId.HasValue && linesById.TryGetValue(item.LineId.Value, out var matchedLine))
                {
                    sec = matchedLine.RenderTimeSec;
                    pinnedSource = matchedLine.SourceTimeSec;
                }
                else if (item.TimeSec.HasValue && item.TimeSec.Value >= 0)
                {
                    sec = item.TimeSec.Value;
                }
                else if (!string.IsNullOrWhiteSpace(item.Time) &&
                         SequenceTimelineProjector.TryParseYoutubeTimestamp(item.Time, out double parsedSec))
                {
                    sec = parsedSec;
                }

                if (sec < 0)
                    continue;

                string cleanTitle = CleanChapterTitle(item.Title);
                if (!string.IsNullOrWhiteSpace(cleanTitle))
                {
                    parsed.Add((sec, pinnedSource, cleanTitle));
                }
            }
        }

        // Eğer LLM bölüm döndürmediyse projeksiyondan otomatik bölüm iskeleti çıkar
        if (parsed.Count < 3)
        {
            parsed = BuildDeterministicFallbackChapters(projection)
                .Select(c => (c.RenderSec, (double?)null, c.Title))
                .ToList();
        }

        parsed = parsed.OrderBy(c => c.RenderSec).ToList();

        double maxAllowedSec = projection.TotalRenderDurationSec > 20
            ? projection.TotalRenderDurationSec - 4.0
            : projection.TotalRenderDurationSec;

        var filtered = new List<YoutubeChapterDto>();
        foreach (var (sec, pinnedSource, title) in parsed)
        {
            if (filtered.Count == 0)
            {
                // YouTube kuralı: İlk bölüm KESİNLİKLE 0:00 olmalı!
                double sourceZero = pinnedSource ?? SequenceTimelineProjector.RenderToSourceTime(0.0, projection.KeptSpans);
                filtered.Add(new YoutubeChapterDto
                {
                    TimeSec = 0.0,
                    SourceTimeSec = sourceZero,
                    FormattedTime = "0:00",
                    Title = title
                });
                continue;
            }

            if (projection.TotalRenderDurationSec > 15 && sec > maxAllowedSec)
                continue;

            // YouTube kuralı: İki bölüm arası en az 10 saniye olmalı!
            double prevSec = filtered[^1].TimeSec;
            if (Math.Floor(sec) - Math.Floor(prevSec) < 10.0)
                continue;

            double flooredSec = Math.Floor(sec);
            double mappedSource = pinnedSource ?? SequenceTimelineProjector.RenderToSourceTime(flooredSec, projection.KeptSpans);
            filtered.Add(new YoutubeChapterDto
            {
                TimeSec = flooredSec,
                SourceTimeSec = mappedSource,
                FormattedTime = SequenceTimelineProjector.FormatYoutubeTimestamp(flooredSec),
                Title = title
            });
        }

        if (filtered.Count == 0)
        {
            filtered.Add(new YoutubeChapterDto
            {
                TimeSec = 0.0,
                SourceTimeSec = SequenceTimelineProjector.RenderToSourceTime(0.0, projection.KeptSpans),
                FormattedTime = "0:00",
                Title = "Giriş ve Temel Çerçeve"
            });
        }

        return filtered;
    }

    private static List<(double RenderSec, string Title)> BuildDeterministicFallbackChapters(TimelineProjectionResult projection)
    {
        var result = new List<(double RenderSec, string Title)>();
        if (projection.Lines.Count == 0)
        {
            result.Add((0.0, "Giriş"));
            return result;
        }

        double targetStep = Math.Clamp(projection.TotalRenderDurationSec / 10.0, 45.0, 120.0);
        double nextTarget = 0.0;

        foreach (var line in projection.Lines)
        {
            if (result.Count == 0)
            {
                result.Add((0.0, "Giriş: " + TrimAtWordBoundary(line.Text, 58)));
                nextTarget = targetStep;
            }
            else if (line.RenderTimeSec >= nextTarget &&
                     line.RenderTimeSec <= projection.TotalRenderDurationSec - 12.0)
            {
                result.Add((Math.Floor(line.RenderTimeSec), TrimAtWordBoundary(line.Text, 64)));
                nextTarget = line.RenderTimeSec + targetStep;
            }
        }

        return result;
    }

    private static string BuildWindowedTranscriptForPrompt(TimelineProjectionResult projection)
    {
        // Her kesilmiş cümleye/parçaya kendi benzersiz [L<no> dk:sn] satır kimliği verilir;
        // önceki konunun son kelimesiyle yeni konunun başı ASLA aynı zaman bloğuna yapıştırılmaz.
        var sb = new StringBuilder(projection.Lines.Count * 72);
        foreach (var line in projection.Lines)
        {
            string clean = (line.Text ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(clean))
                continue;

            sb.Append("[L")
              .Append(line.Index + 1)
              .Append(' ')
              .Append(line.FormattedRenderTime)
              .Append("] ")
              .Append(clean)
              .Append('\n');
        }

        // Çok uzun (ör. 2 saatlik) videolarda context sınırını aşmamak için güvenli üst sınır
        string full = sb.ToString();
        if (full.Length > 110_000)
        {
            full = full[..110_000] + "\n[...transkript sonu]";
        }

        return full;
    }

    private static (string SystemPrompt, string UserPrompt) BuildPrompts(
        string projectTitle,
        string channelName,
        double totalRenderDurationSec,
        int topTagCount,
        int bottomTagCount,
        int dynamicBudgetChars,
        string? customInstruction,
        string projectedTranscript)
    {
        string formattedTotal = SequenceTimelineProjector.FormatYoutubeTimestamp(totalRenderDurationSec);
        int idealChaptersMin = Math.Clamp((int)Math.Round(totalRenderDurationSec / 68.0), 8, 22);
        int idealChaptersMax = Math.Clamp((int)Math.Round(totalRenderDurationSec / 48.0), 12, 28);

        string systemPrompt = $$"""
            Sen "{{channelName}}" YouTube kanalının baş editörü, felsefe/bilim/hukuk/İslam düşünce tarihi metin yazarı ve üst düzey YouTube SEO uzmanısın.
            Görevin, sana verilen KESİM SONRASI (RENDER EDİLMİŞ) zaman damgalı video transkriptini satır satır, hiçbir düşünürü ve argümanı atlamadan analiz ederek "{{channelName}}" kanalının imza üslubunda eksiksiz bir YouTube açıklaması üretmektir.

            KESİN VE İHLAL EDİLEMEZ KALİTE KURALLARI:
            1. TAM KAPSAMLI GERÇEKLİK VE AKADEMİK İMLA:
               - Sadece transkriptte gerçekten konuşulan düşünürleri, deneyleri, kitapları, kıssaları, profesörleri ve kavramları yaz; transkriptte geçmeyen HİÇBİR ismi uydurma!
               - ÖNEMLİ: Videoda adı geçen HİÇBİR önemli düşünürü, deneyi, hukuki/felsefi kavramı veya kelami ıstılahı atlama! Yüzeysel, kısa, genel geçer özet YAZMA!
               - Ses-metin (STT) dönüşümünden kaynaklanan özel isim ve ıstılah hatalarını akademik imlasıyla düzelt (ör. "Karen Yang" -> "Karen Yeung", "Şoşana Zubof" -> "Shoshana Zuboff", " Gazali" -> "İmam Gazzâlî", "Maturidi" -> "İmam Mâtürîdî", "havatır" -> "havâtır", "azmi musammem" -> "azm-i musammem", "cüzi irade" -> "cüz’î irade", "hudi" -> "Hudî").

            2. ÜST ETİKETLER (topHashtags):
               - Videonun YouTube başlığının üstünde görünecek en güçlü {{topTagCount}} adet ana alan etiketini seç (örn: ["#özgürirade", "#yapayzeka", "#kelam", "#felsefe"]).

            3. VİDEO ÖZETİ (summaryParagraphs — TAM 2 UZUN, ANSİKLOPEDİK VE EDEBİ PARAGRAF, TOPLAM ~1800-2400 KARAKTER):
               - Kısa 3-4 cümlelik sığ özetler KESİNLİKLE YASAKTIR! Her bir paragraf 850–1250 karakter uzunluğunda, noktalı virgüllerle (;) örülmüş zengin, akıcı ve entelektüel bir Türkçe nesir olmalıdır.
               - 1. Paragraf: İzleyiciyi sarsan somut ve felsefi bir soru cümlesiyle aç. Hemen ardından ("Bu videoda, ..." veya seri/bölüm bağlamı varsa "… bu bölümünde, ...") diyerek videonun ilk yarısındaki tüm düşünürleri, kitapları, deneyleri ve tırnak içi kilit kavramları ("romantik yalan", "mimetik reaktör", "davranışsal artı", "hiper dürtme", "Tersine Turing Testi", "kapısı açık hücre", "beyin sapına hücum", "tercih körlüğü" vb. videoda ne geçiyorsa eksiksiz!) birbirine bağlayarak mercek altına al.
               - 2. Paragraf: Videonun ikinci yarısındaki felsefi/hukuki/bilimsel tartışmaları ve İslam düşünce geleneğindeki (kelam, tasavvuf, felsefe) karşılıklarını; adı geçen tüm alim ve düşünürlerin özel kavramlarıyla ("kusur yeteneği", "rıza illüzyonu", "havâtır", "free won’t", "kesb ve azm-i musammem", "Hudî", "cüz’î irade", "manevi katsayı", "mutlak ilahi adalet" vb. videoda ne geçiyorsa eksiksiz!) inşa ederek videonun ana tezini ortaya koy. Asla "videonun ana fikri vurucu bir tefekkürle tamamlanıyor" gibi boş dolgu cümlesi kurma; doğrudan fikrin kendisini yaz!

            4. YORUM VE ABONELİK ÇAĞRISI (ctaText):
               - Özetten sonra 1 paragraflık vurucu kapanış: "İnsanı hem ... olmaktan hem de ... yıkan ... bir kadercilikten kurtaran bu derin tefekkür yolculuğunda videoyu beğenmeyi ve {{channelName}} kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇" kalıbında videonun temasına tam oturan tek cümle/paragraf yaz.

            5. 📌 VİDEONUN BÖLÜMLERİ (chapters — ÇOK AYRINTILI, {{idealChaptersMin}} İLE {{idealChaptersMax}} BÖLÜM ARASI!):
               - Transkriptteki her satır `[L<numara> dakika:saniye]` biçimindedir ve KESİMLER + KARE YUVARLAMA + GEÇİŞ BEKLEMELERİ dahil GERÇEK RENDER BAŞLANGICINI gösterir (Toplam süre: {{formattedTotal}}).
               - İlk bölüm ZORUNLU OLARAK `"0:00"` ve `lineId: 1` ile başlamalıdır (`"Giriş: ..."`).
               - ÇOK KRİTİK ZAMAN KİLİDİ: Her bölüm için önceki konunun bittiği son cümleyi DEĞİL, o yeni düşünürün/kavramın İLK BAŞLADIĞI cümlenin tam `lineId` numarasını seç ve hem `lineId` hem `time` alanını doldur! (Örn: `[L14 0:45] Fransız düşünür René Girard...` satırıysa `{ "lineId": 14, "time": "0:45", "title": "..." }` yaz.)
               - BÖLÜMLER KISA VEYA YETERSİZ OLAMAZ! Ortalama her 45–75 saniyede bir (her yeni düşünür, deney, kavram, kıssa veya alt argüman başladığında) yeni bir bölüm aç. Toplam {{idealChaptersMin}}–{{idealChaptersMax}} adet bölüm üret!
               - NUMARALI MADDELERİ TEK BAŞLIĞA SIKIŞTIRMA: Konuşmacı videoda "1. Zihinsel Kale / 2. Zihinsel Kale / 3. Zihinsel Kale" veya "1. İlke / 2. İlke" gibi maddeler sayıyorsa HER BİR MADDEYİ kendi başladığı `lineId` ve dakikayla AYRI BİR BÖLÜM SATIRI yap!
               - SON DAKİKAYA KADAR TAM KAPSAMA: Bölümleri 16. dakikada bırakma! Videonun sonundaki genel özet, varsa gelecek bölüm duyurusu ve son kapanış/Referans Eğitim kısmına kadar (`{{formattedTotal}}` süresinin son dakikasına kadar) tüm akışı eksiksiz bölümle!
               - Bölüm başlıkları kısa/kuru olmasın; düşünür adını, tırnak içi anahtar metaforu ve alt kavramı birlikte yaz (Örn: `Karen Yeung ("Hiper Dürtme") ve Daniel Susser'de Örtük Manipülasyon`, `2. Zihinsel Kale: Benjamin Libet (Free Won't) ve İmam Mâtürîdî'de Kesb ile Azm-i Musammem`).
               - Zaman damgalarını asla tahmin etme/uydurma; mutlaka transkriptte o konunun ilk başladığı satırın `lineId` numarasını ve `[m:ss]` zamanını yaz (artan sırada, aralarında en az 15 sn).

            6. ALT ETİKETLER (bottomHashtags):
               - Videonun ana temalarını, kilit düşünür soyadlarını/isimlerini (Latin/Türkçe temiz harflerle: `#renegirard`, `#zuboff`, `#byungchulhan`, `#harari`, `#gazali`, `#maturidi`, `#muhammedikbal` gibi) ve `#islamfelsefesi #arayış #referanseğitim` etiketlerini içeren {{bottomTagCount}} adet etiket üret.

            7. HEDEF KARAKTER BÜTÇESİ:
               - Ürettiğin metinlerin toplamı yaklaşık {{dynamicBudgetChars}} karakter (nihai açıklama 3.800 – 4.650 karakter bandında, kesinlikle <= 5000 karakter) olsun.

            ALTIN STANDART TAM ÖRNEK (Aynen bu edebi derinlikte, bu cümle kurgusunda ve bu bölüm detayında üret):
            --- ÖRNEK BAŞLANGICI ---
            topHashtags: ["#özgürirade", "#nörobilim", "#kelam", "#felsefe"]
            summaryParagraphs[0]: "Bilim insanları kafatasınızı açıp siz henüz parmağınızı oynatmaya karar vermeden 7 saniye önce hangi butona basacağınızı ekranda görseydi; vicdan, erdem, sevap ve günah nereye giderdi, yoksa nörobilimin \"özgür irade öldü\" iddiası her ruha özel biçilen o kusursuz sınav kâğıdını okumaktan aciz materyalist bir yanılgı mıdır? Bu videoda, Benjamin Libet’in 1983’teki hazırlık potansiyeli deneyinden Chun Siong Soon ve John-Dylan Haynes’in kararları saniyeler öncesinden okuyan fMRI bulgularına, Robert Sapolsky ve Alex O'Connor gibi radikal deterministlerin insanı \"freni patlamış bozuk bir arabaya\" indirgeyen biyolojik karantina modeline ve Daniel Dennett’in iradesizlik inancının yarattığı ahlaki çöküş uyarısına uzanıyor; \"beyin sizden önce karar veriyor\" iddiasını Aaron Schurger’in stokastik nöral gürültü keşfi, bizzat Libet’in ortaya koyduğu free won't (bilinçli veto ve fren yetkisi) mekanizması ile John Conway ve Simon Kochen’in kuantum dünyasındaki Özgür İrade Teoremi perspektifiyle mercek altına alıyoruz."
            summaryParagraphs[1]: "Modern laboratuvar kılığına bürünmüş bu yeni Cebriyeciliğin İslam düşünce tarihindeki sarsıcı karşılıklarını incelerken; Mevlânâ Celâleddîn-i Rûmî’nin Mesnevî’deki bahçe hırsızı kıssası, pişmanlık ve haya duygusunun sunduğu vicdani şahitlik, elma temsili ve insan nefsinin başarıyı sahiplenip günahı biyolojisine yıkan çifte standardını tahlil ediyoruz. Fizik yasaları ve biyolojik kuşatma karşısında insanın hakiki failliğini kuran düşünce köprülerini; İbn Rüşd’ün içsel istidâd ile esbâb-ı hâriciyye uyumu, İmam Gazzâlî’nin İhyâu Ulûmi’d-Dîn’de havâtır ve meyil basamaklarıyla çözümlediği muhtârun fî sûreti mecbûr tespiti, İbn Teymiyye’nin \"kaderi kaderle savuşturma\" sorumluluğu ve Muhammed İkbal’in Hudî (dinamik benlik) metafiziği üzerinden inşa ederek; ıztırârî kader (sınav soruları), meyelân, şart-ı âdi (padişahın gemisi ve dümen temsili) ve zor şartlarda katlanan manevi katsayı ilkeleriyle hayatın mekanik bir eşitlik değil, mutlak ilahi adalet üzerine kurulu bir ahlaki imtihan olduğunu ortaya koyuyoruz."
            ctaText: "İnsanı hem freni patlamış biyolojik bir makine olmaktan hem de suçunu hormonlarına ve genlerine yıkan tembel bir kadercilikten kurtaran bu derin tefekkür yolculuğunda videoyu beğenmeyi ve {{channelName}} kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇"
            chapters (20 ayrıntılı satır örneği):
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
            --- ÖRNEK SONU ---

            SADECE AŞAĞIDAKİ GEÇERLİ JSON ŞEMASINI DÖNDÜR (Başka hiçbir açıklama yazma):
            {
              "topHashtags": ["#etiket1", "#etiket2", "#etiket3", "#etiket4"],
              "summaryParagraphs": [
                "1. uzun ve kapsayıcı edebi paragraf...",
                "2. uzun ve kapsayıcı edebi paragraf..."
              ],
              "ctaText": "... videoyu beğenmeyi ve {{channelName}} kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇",
              "chapters": [
                { "lineId": 1, "time": "0:00", "title": "Giriş: ..." },
                { "lineId": 14, "time": "0:45", "title": "..." }
              ],
              "bottomHashtags": ["#etiket5", "#etiket6"]
            }
            """;

        string extraNote = string.IsNullOrWhiteSpace(customInstruction)
            ? string.Empty
            : $"\nKULLANICININ ÖZEL EK YÖNERGESİ (Buna mutlaka uy): {customInstruction.Trim()}\n";

        string userPrompt = $"""
            Proje Başlığı: {projectTitle}
            Kanal Adı: {channelName}
            Kesim Sonrası Nihai Video Süresi: {formattedTotal} ({totalRenderDurationSec:F1} saniye)
            {extraNote}
            === KESİM SONRASI ZAMAN DAMGALI VİDEO TRANSKRİPTİ ===
            {projectedTranscript}
            =====================================================
            """;

        return (systemPrompt, userPrompt);
    }

    private async Task<(LlmYoutubeDraft Draft, string ProviderUsed)> GenerateStructuredDraftWithFallbackAsync(
        string systemPrompt,
        string userPrompt,
        string? overrideProvider,
        TimelineProjectionResult projection,
        string projectTitle,
        string channelName,
        CancellationToken ct)
    {
        var aiSettings = await _aiSettingsService.GetSettingsAsync(ct);
        string activeProvider = !string.IsNullOrWhiteSpace(overrideProvider)
            ? overrideProvider.Trim().ToLowerInvariant()
            : (aiSettings.ActiveProvider?.Trim().ToLowerInvariant() ?? "antigravity");

        var attempts = new List<(string Name, Func<Task<string?>> Call)>();

        void AddOpenRouterAttempt()
        {
            if (!string.IsNullOrWhiteSpace(aiSettings.OpenRouterApiKey))
            {
                attempts.Add(($"openrouter:{aiSettings.OpenRouterModel}", () => CallOpenAiCompatibleAsync(
                    aiSettings.OpenRouterBaseUrl,
                    aiSettings.OpenRouterApiKey,
                    aiSettings.OpenRouterModel,
                    systemPrompt,
                    userPrompt,
                    timeoutSeconds: 75,
                    ct,
                    new Dictionary<string, string>
                    {
                        ["HTTP-Referer"] = "https://otoedit.local",
                        ["X-Title"] = "OtoEdit"
                    })));
            }
        }

        void AddProxyAttempt()
        {
            string proxyUrl = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyUrl) ? aiSettings.AntigravityProxyUrl : _proxyUrlFallback;
            string? proxyKey = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyKey) ? aiSettings.AntigravityProxyKey : _proxyKeyFallback;
            string proxyModel = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyModel) ? aiSettings.AntigravityProxyModel : _proxyModelFallback;

            if (!string.IsNullOrWhiteSpace(proxyUrl) && !string.IsNullOrWhiteSpace(proxyKey))
            {
                // Kullanıcı tercihi: Claude kullanılmaz; yalnızca güncel üst seviye Gemini modelleri (3.8 Flash / 4 Argon, son yedek 3.5) kullanılır
                var editorialModels = new List<(string Model, int TimeoutSec)>();

                if (!string.IsNullOrWhiteSpace(proxyModel) &&
                    !proxyModel.StartsWith("claude", StringComparison.OrdinalIgnoreCase))
                {
                    editorialModels.Add((proxyModel, 85));
                }

                foreach (var fallbackGemini in new[]
                {
                    ("gemini-3.8-flash-tiered", 85),
                    ("gemini-3.8-flash-high", 75),
                    ("gemini-4-argon-high", 75),
                    ("gemini-3.5-flash-lite", 45)
                })
                {
                    if (!editorialModels.Any(m => m.Model.Equals(fallbackGemini.Item1, StringComparison.OrdinalIgnoreCase)))
                    {
                        editorialModels.Add(fallbackGemini);
                    }
                }

                foreach (var (mName, tSec) in editorialModels)
                {
                    string capturedModel = mName;
                    int capturedTimeout = tSec;
                    attempts.Add(($"antigravity:{capturedModel}", () => CallOpenAiCompatibleAsync(
                        proxyUrl,
                        proxyKey,
                        capturedModel,
                        systemPrompt,
                        userPrompt,
                        timeoutSeconds: capturedTimeout,
                        ct)));
                }
            }
        }

        if (activeProvider == "openrouter")
        {
            AddOpenRouterAttempt();
            AddProxyAttempt();
        }
        else
        {
            AddProxyAttempt();
            AddOpenRouterAttempt();
        }

        if (!string.IsNullOrWhiteSpace(_groqApiKey) && _groqApiKey.StartsWith("gsk_", StringComparison.Ordinal))
        {
            attempts.Add(($"groq:{_groqModel}", () => CallOpenAiCompatibleAsync(
                "https://api.groq.com/openai/v1",
                _groqApiKey,
                _groqModel,
                systemPrompt,
                userPrompt,
                timeoutSeconds: 60,
                ct)));
        }

        if (!string.IsNullOrWhiteSpace(_geminiApiKey) && _geminiApiKey.StartsWith("AIza", StringComparison.Ordinal))
        {
            attempts.Add(($"gemini:{_geminiModel}", async () =>
            {
                var googleAi = new GoogleAI(_geminiApiKey);
                var model = googleAi.GenerativeModel(_geminiModel);
                var resp = await model.GenerateContent($"{systemPrompt}\n\n{userPrompt}");
                return resp.Text;
            }));
        }

        foreach (var (providerName, callFn) in attempts)
        {
            try
            {
                _logger.LogInformation("YouTube açıklaması üretimi deneniyor: Sağlayıcı={Provider}", providerName);
                string? raw = await callFn();
                if (TryParseLlmDraft(raw, out var parsedDraft) && parsedDraft != null)
                {
                    _logger.LogInformation("YouTube açıklaması başarıyla üretildi: Sağlayıcı={Provider}", providerName);
                    return (parsedDraft, providerName);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning("YouTube açıklama sağlayıcısı hata verdi ({Provider}): {Message}", providerName, ex.Message);
            }
        }

        _logger.LogWarning("Tüm LLM sağlayıcıları başarısız oldu, yerel deterministik açıklama üreticisine geçiliyor.");
        return (BuildLocalHeuristicDraft(projection, projectTitle, channelName), "local-fallback");
    }

    private async Task<string?> CallOpenAiCompatibleAsync(
        string baseUrl,
        string apiKey,
        string modelName,
        string systemPrompt,
        string userPrompt,
        int timeoutSeconds,
        CancellationToken cancellationToken,
        IDictionary<string, string>? extraHeaders = null)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(timeoutSeconds);

        string requestUrl = $"{baseUrl.TrimEnd('/')}/chat/completions";
        using var request = new HttpRequestMessage(HttpMethod.Post, requestUrl);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        request.Headers.Add("User-Agent", "OtoEdit/2.0");

        if (extraHeaders != null)
        {
            foreach (var kvp in extraHeaders)
            {
                request.Headers.TryAddWithoutValidation(kvp.Key, kvp.Value);
            }
        }

        var payload = new
        {
            model = modelName,
            temperature = 0.45,
            max_tokens = 8192,
            messages = new object[]
            {
                new { role = "system", content = systemPrompt },
                new { role = "user", content = userPrompt }
            }
        };

        request.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        using var response = await client.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            string err = await response.Content.ReadAsStringAsync(cancellationToken);
            _logger.LogWarning("LLM HTTP {Status} ({Url}): {Err}", response.StatusCode, requestUrl, err.Length > 300 ? err[..300] : err);
            return null;
        }

        string responseJson = await response.Content.ReadAsStringAsync(cancellationToken);
        using var doc = JsonDocument.Parse(responseJson);
        if (doc.RootElement.TryGetProperty("choices", out var choices) && choices.GetArrayLength() > 0)
        {
            var first = choices[0];
            if (first.TryGetProperty("message", out var msg) && msg.TryGetProperty("content", out var content))
            {
                return content.GetString();
            }
        }

        return null;
    }

    private static bool TryParseLlmDraft(string? raw, out LlmYoutubeDraft? draft)
    {
        draft = null;
        if (string.IsNullOrWhiteSpace(raw))
            return false;

        string cleaned = raw
            .Replace("```json", "", StringComparison.OrdinalIgnoreCase)
            .Replace("```", "")
            .Trim();

        int firstBrace = cleaned.IndexOf('{');
        int lastBrace = cleaned.LastIndexOf('}');
        if (firstBrace >= 0 && lastBrace > firstBrace)
        {
            cleaned = cleaned.Substring(firstBrace, lastBrace - firstBrace + 1);
        }

        try
        {
            draft = JsonSerializer.Deserialize<LlmYoutubeDraft>(cleaned, JsonOpts);
            return draft != null &&
                   ((draft.SummaryParagraphs != null && draft.SummaryParagraphs.Count > 0) ||
                    (draft.Chapters != null && draft.Chapters.Count > 0));
        }
        catch
        {
            return false;
        }
    }

    private static LlmYoutubeDraft BuildLocalHeuristicDraft(
        TimelineProjectionResult projection,
        string projectTitle,
        string channelName)
    {
        var fallbackChapters = BuildDeterministicFallbackChapters(projection)
            .Select(c => new LlmChapterItem
            {
                Time = SequenceTimelineProjector.FormatYoutubeTimestamp(c.RenderSec),
                TimeSec = c.RenderSec,
                Title = c.Title
            })
            .ToList();

        string openingSample = projection.Lines.Count > 0
            ? TrimAtWordBoundary(string.Join(' ', projection.Lines.Take(6).Select(l => l.Text)), 420)
            : projectTitle;

        string secondHalfSample = projection.Lines.Count > 6
            ? TrimAtWordBoundary(string.Join(' ', projection.Lines.Skip(projection.Lines.Count / 2).Take(6).Select(l => l.Text)), 420)
            : "Videonun devamında konunun kavramsal ve pratik yansımalarını adım adım değerlendiriyoruz.";

        return new LlmYoutubeDraft
        {
            TopHashtags = new List<string> { $"#{SlugifyTag(projectTitle)}", "#felsefe", "#düşünce", "#analiz" },
            SummaryParagraphs = new List<string>
            {
                $"Bu videoda \"{projectTitle}\" başlığı etrafında temel soruları ve kavramları mercek altına alıyoruz: {openingSample}",
                $"Tartışmanın ilerleyen bölümlerinde ise şu eksenleri derinleştiriyoruz: {secondHalfSample}"
            },
            CtaText = $"Bu düşünce yolculuğunda videoyu beğenmeyi ve {channelName} kanalına abone olmayı unutmayın! Yorumlarda buluşalım. 👇",
            Chapters = fallbackChapters,
            BottomHashtags = new List<string> { $"#{SlugifyTag(channelName)}", "#felsefe", "#psikoloji", "#bilim", "#kültür", "#tefekkür" }
        };
    }

    private async Task PersistDescriptionToEdlAsync(
        Guid projectId,
        YoutubeDescriptionDto description,
        CancellationToken ct)
    {
        var patchObj = new
        {
            youtubePackage = new
            {
                description
            }
        };

        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(patchObj, JsonOpts));
        await _edlService.PatchEdlAsync(projectId, doc.RootElement.Clone(), ct);
    }

    private static List<YoutubeChapterDto> ParseChaptersFromRenderedText(
        string renderedText,
        IReadOnlyList<KeptTimelineSpan> keptSpans,
        List<YoutubeChapterDto>? fallbackChapters)
    {
        var parsed = new List<YoutubeChapterDto>();
        var rx = new Regex(@"^(?<time>(?:\d{1,2}:)?\d{1,2}:\d{2})\s+(?<title>.+)$", RegexOptions.Multiline);
        foreach (Match m in rx.Matches(renderedText))
        {
            string tStr = m.Groups["time"].Value.Trim();
            string title = m.Groups["title"].Value.Trim();
            if (SequenceTimelineProjector.TryParseYoutubeTimestamp(tStr, out double sec) && !string.IsNullOrWhiteSpace(title))
            {
                parsed.Add(new YoutubeChapterDto
                {
                    TimeSec = sec,
                    SourceTimeSec = SequenceTimelineProjector.RenderToSourceTime(sec, keptSpans),
                    FormattedTime = SequenceTimelineProjector.FormatYoutubeTimestamp(sec),
                    Title = title
                });
            }
        }

        return parsed.Count > 0 ? parsed : (fallbackChapters ?? new List<YoutubeChapterDto>());
    }

    private static List<string> NormalizeHashtags(
        IEnumerable<string>? rawTags,
        HashSet<string> seenLower,
        int maxCount)
    {
        var result = new List<string>();
        if (rawTags == null || maxCount <= 0)
            return result;

        foreach (var raw in rawTags)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;

            // Birden fazla etiket tek string içinde geldiyse ayır
            var tokens = raw.Split(new[] { ' ', ',', '\n', '\r', '\t' }, StringSplitOptions.RemoveEmptyEntries);
            foreach (var tok in tokens)
            {
                string slug = SlugifyTag(tok);
                if (slug.Length < 2) continue;

                string tag = $"#{slug}";
                if (seenLower.Add(tag.ToLower(TrCulture)))
                {
                    result.Add(tag);
                    if (result.Count >= maxCount)
                        return result;
                }
            }
        }

        return result;
    }

    private static string SlugifyTag(string input)
    {
        if (string.IsNullOrWhiteSpace(input))
            return string.Empty;

        var sb = new StringBuilder(input.Length);
        foreach (char ch in input.Trim().ToLower(TrCulture))
        {
            if (char.IsLetterOrDigit(ch))
            {
                sb.Append(ch switch
                {
                    'â' => 'a',
                    'î' => 'i',
                    'û' => 'u',
                    _ => ch
                });
            }
        }

        return sb.ToString();
    }

    private static string CleanSingleParagraph(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return string.Empty;

        return Regex.Replace(text.Trim(), @"\s+", " ");
    }

    private static string CleanChapterTitle(string title)
    {
        string cleaned = Regex.Replace(title.Trim(), @"^(?:\[?(?:\d{1,2}:)?\d{1,2}:\d{2}\]?\s*[-–—:]?\s*)", "");
        return Regex.Replace(cleaned, @"\s+", " ").Trim();
    }

    private static string TrimAtWordBoundary(string text, int maxLen)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length <= maxLen)
            return text.Trim();

        int cut = text.LastIndexOf(' ', Math.Min(text.Length - 1, maxLen));
        if (cut < maxLen / 2)
            cut = maxLen;

        return text[..cut].TrimEnd(' ', ',', ';', ':', '-', '–', '(') + "...";
    }

    private static string TrimParagraphGracefully(string paragraph, int targetLen)
    {
        if (paragraph.Length <= targetLen)
            return paragraph;

        // Önce nokta, soru işareti veya noktalı virgül sınırından kesmeyi dene
        string slice = paragraph[..Math.Min(paragraph.Length, targetLen)];
        int sentenceEnd = Math.Max(
            slice.LastIndexOf(". ", StringComparison.Ordinal),
            Math.Max(
                slice.LastIndexOf("? ", StringComparison.Ordinal),
                slice.LastIndexOf("! ", StringComparison.Ordinal)));

        if (sentenceEnd >= targetLen * 0.55)
        {
            return slice[..(sentenceEnd + 1)].Trim();
        }

        int clauseEnd = Math.Max(slice.LastIndexOf("; ", StringComparison.Ordinal), slice.LastIndexOf(", ", StringComparison.Ordinal));
        if (clauseEnd >= targetLen * 0.65)
        {
            return slice[..clauseEnd].TrimEnd() + ".";
        }

        int wordEnd = slice.LastIndexOf(' ');
        if (wordEnd > 40)
        {
            return slice[..wordEnd].TrimEnd(',', ';', ':') + "...";
        }

        return slice.TrimEnd() + "...";
    }

    private static bool TryGetPropertyCaseInsensitive(JsonElement obj, string name, out JsonElement value)
    {
        if (obj.ValueKind == JsonValueKind.Object)
        {
            if (obj.TryGetProperty(name, out value))
                return true;

            foreach (var prop in obj.EnumerateObject())
            {
                if (prop.Name.Equals(name, StringComparison.OrdinalIgnoreCase))
                {
                    value = prop.Value;
                    return true;
                }
            }
        }

        value = default;
        return false;
    }

    // =========================================================================
    // AŞAMA 2: KATMANLI YAPAY ZEKÂ KAPAK STÜDYOSU & POZ YAKALAYICI SERVİSLERİ
    // =========================================================================

    public async Task<CoverConceptResultDto> GenerateCoverConceptAsync(
        Guid projectId,
        GenerateCoverConceptRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var edlDto = await _edlService.GetEdlAsync(projectId, cancellationToken);
        var project = await _dbContext.Projects.AsNoTracking().FirstOrDefaultAsync(p => p.Id == projectId, cancellationToken);
        string rawProjectTitle = project?.Ad ?? "Video Projesi";
        string targetVideoTitle = !string.IsNullOrWhiteSpace(request?.VideoTitle)
            ? request.VideoTitle.Trim()
            : rawProjectTitle;

        var pkg = await GetYoutubePackageAsync(projectId, cancellationToken);
        var proj = SequenceTimelineProjector.Project(edlDto.Edl);

        var ctxSb = new StringBuilder(8500);
        if (pkg.Description?.Chapters != null && pkg.Description.Chapters.Count > 0)
        {
            ctxSb.AppendLine("=== VİDEO BÖLÜM BAŞLIKLARI ===");
            foreach (var ch in pkg.Description.Chapters)
            {
                ctxSb.AppendLine($"- [{ch.FormattedTime}] {ch.Title}");
            }
            ctxSb.AppendLine();
        }
        if (pkg.Description?.SummaryParagraphs != null && pkg.Description.SummaryParagraphs.Count > 0)
        {
            ctxSb.AppendLine("=== VİDEO ÖZETİ ===");
            ctxSb.AppendLine(string.Join("\n\n", pkg.Description.SummaryParagraphs));
            ctxSb.AppendLine();
        }

        if (proj.Lines.Count > 0)
        {
            ctxSb.AppendLine("=== VİDEODAN ÖRNEK KONUŞMALAR (BAŞ, ORTA, ZİRVE, KAPANIŞ) ===");
            int step = Math.Max(1, proj.Lines.Count / 42);
            for (int i = 0; i < proj.Lines.Count; i += step)
            {
                var line = proj.Lines[i];
                ctxSb.AppendLine($"[{line.FormattedRenderTime}] {line.Text}");
                if (ctxSb.Length >= 7800) break;
            }
        }

        string contextText = ctxSb.ToString();
        if (contextText.Length > 8200) contextText = contextText[..8200];

        string sysPrompt = """
            Sen "Arayış" YouTube kanalının (belgesel derinlikli felsefe, psikoloji, bilim ve İslam düşüncesi kanalı) baş editörü ve kapak (thumbnail) sanat yönetmenisin.
            Kanalın imza kapak düzeni:
            - Sol tarafta 3 satırlı çarpıcı tipografi (1. Beyaz üst satır, 2. Sarı büyük vurgu satırı, 3. Beyaz dikdörtgen rozet içinde KIRMIZI seri/konu başlığı)
            - Sağ tarafta konuşmacının net fotoğrafı
            - Arkada ise videonun gerçek fikrine oturan, SİNEMATİK & GERÇEKÇİ (ASLA ucuz "AI slop" olmayan!) bir atmosferik sahne yer alır.

            KRİTİK TİPOGRAFİ KURALLARI (ASLA TAŞMA OLMASIN!):
            - "topWhiteLine": EN FAZLA 15 KARAKTER, 1-2 KISA KELİME, BÜYÜK HARF. (Örn: "KARARLARIMIZ", "KAPISI AÇIK", "BEYNİN SENİ", "DÜŞÜNÜYORUM"). Uzun tek kelimeler veya 3+ kelimelik satırlar YASAK!
            - "middleYellowLine": 1 veya 2 satır (arada \n), HER SATIR EN FAZLA 14 KARAKTER, BÜYÜK HARF. (Örn: "SANA AİT\nDEĞİL Mİ?", "DİJİTAL\nHÜCRE!", "KUKLA MI\nSEÇİCİ Mİ?", "ÖZGÜR\nMÜYÜZ?"). Her kelimenin satıra sığması zorunludur!
            - "bottomRedBadge": Beyaz zemin üzerine kırmızı yazılacak kısa konu/seri rozeti, EN FAZLA 24 KARAKTER, BÜYÜK HARF. Kullanıcının belirttiği video ismi/seri varsa ondan türet (Örn: "ÖZGÜR İRADE #3").
            - "videoTitle": YouTube aramaları ve anasayfa için 52-74 karakterlik, clickbait olmayan ama merak uyandıran güçlü Türkçe YouTube video başlığı önerisi.
            - "angleTag": 1-2 kelimelik yaklaşım etiketi (Örn: "Psikopolitika", "Algoritma Tuzağı", "Zihinsel Kale").
            - "visualRationale": Bu kapağın ve görsel metaforun neden videonun gerçek içeriğine oturduğunu açıklayan 1 cümlelik Türkçe gerekçe.

            KRİTİK GÖRSEL SANAT YÖNETMENLİĞİ ("backgroundPrompt" - SOMUT ANLATIM, SOL ODAK + TEMİZ SAĞ ALAN):
            - İzleyici kapağa 0.5 saniye baktığında konuyu hemen anlamalı! Karmaşık, soyut, ne anlattığı belirsiz semboller (anlamsız daireler, geometrik soyutlamalar) YASAK!
            - SOMUT NESNE & SAHNE: Konunun tam merkezindeki somut, tanıdık bir objeyi/sahneyi seç (ör. algoritma videosuysa parlayan bir akıllı telefon / ekran akışı ve ekrandan inip bir insanı çeken kukla ipleri; beyin videosuysa MRI ekranı/sinapslar; zaman videosuysa çatlayan kum saati).
            - KOMPOZİSYON YERLEŞİMİ (ÇOK KRİTİK): Ana dikkat çekici obje mutlaka **SOL ve ORTA-SOL alana (x: %5 ile %58 arası)** yerleştirilmeli! SAĞ üçte birlik alan (`x: %58..%100`) temiz, sade ve koyu gece mavisi atmosferde bırakılmalı çünkü orada öndeki konuşmacı portresi duracak — asla konuşmacının arkasına önemli bir nesne koyup gizleme!
            - RENK TEORİSİ: Derin gece mavisi / lacivert zemin (#060C18) üzerinde sol/orta-sol nesneden taşan yüksek kontrastlı sıcak altın/turuncu ve camgöbeği/elektrik mavisi ışık vurguları kullan; sol üst yazı alanı koyu ve sakin kalsın.
            - Görselde KESİNLİKLE YAZI OLMAMALI: "concrete immediately understandable subject positioned clearly on the LEFT side, clean dark atmospheric backdrop on the RIGHT side for foreground speaker, deep midnight navy background with high-contrast amber-gold and cyan lighting, strictly NO text, NO letters, NO words, NO numbers, NO watermarks, 16:9 widescreen".

            SADECE AŞAĞIDAKİ GEÇERLİ JSON ŞEMASINI DÖNDÜR (5 farklı konsept):
            {
              "headlines": [
                {
                  "angleTag": "Psikopolitika",
                  "videoTitle": "Özgür İrade Bir Yanılsama mı? Algoritmalar, Hukuk ve İrade",
                  "topWhiteLine": "KAPISI AÇIK",
                  "middleYellowLine": "DİJİTAL\nHÜCRE!",
                  "bottomRedBadge": "ÖZGÜR İRADE #3",
                  "visualRationale": "Byung-Chul Han'ın gözetim hapishanesi yerine konforlu dijital hücre metaforunu somutlaştırır.",
                  "backgroundPrompt": "..."
                }
              ],
              "backgroundPrompt": "..."
            }
            """;

        string hintLine = string.IsNullOrWhiteSpace(request?.CustomHint)
            ? string.Empty
            : $"\nKullanıcının Özel Kapak Yönergesi: {request.CustomHint.Trim()}";

        string usrPrompt = $"Hedef Video Başlığı / Seri: {targetVideoTitle} (Proje: {rawProjectTitle}){hintLine}\n\nVideonun Tam İçerik Haritası:\n{contextText}";

        var aiSettings = await _aiSettingsService.GetSettingsAsync(cancellationToken);
        string proxyUrl = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyUrl) ? aiSettings.AntigravityProxyUrl : _proxyUrlFallback;
        string? proxyKey = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyKey) ? aiSettings.AntigravityProxyKey : _proxyKeyFallback;
        string configuredProxyModel = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyModel) ? aiSettings.AntigravityProxyModel : _proxyModelFallback;

        var attempts = new List<(string ProviderName, Func<Task<string?>> Call)>();

        if (!string.IsNullOrWhiteSpace(proxyUrl) && !string.IsNullOrWhiteSpace(proxyKey))
        {
            var proxyModels = new List<(string Model, int TimeoutSec)>();
            if (!string.IsNullOrWhiteSpace(configuredProxyModel) &&
                !configuredProxyModel.StartsWith("claude", StringComparison.OrdinalIgnoreCase))
            {
                proxyModels.Add((configuredProxyModel, 22));
            }
            foreach (var fb in new[]
            {
                ("gemini-3.5-flash-lite", 20),
                ("gemini-2.5-flash", 20),
                ("gemini-3.8-flash-high", 22),
                ("gemini-4-argon-high", 22)
            })
            {
                if (!proxyModels.Any(x => x.Model.Equals(fb.Item1, StringComparison.OrdinalIgnoreCase)))
                {
                    proxyModels.Add(fb);
                }
            }

            foreach (var (mName, tSec) in proxyModels)
            {
                string capturedModel = mName;
                int capturedTimeout = tSec;
                attempts.Add(($"antigravity:{capturedModel}", () => CallOpenAiCompatibleAsync(
                    proxyUrl, proxyKey, capturedModel, sysPrompt, usrPrompt, capturedTimeout, cancellationToken)));
            }
        }

        if (!string.IsNullOrWhiteSpace(aiSettings.OpenRouterApiKey))
        {
            attempts.Add(($"openrouter:{aiSettings.OpenRouterModel}", () => CallOpenAiCompatibleAsync(
                aiSettings.OpenRouterBaseUrl,
                aiSettings.OpenRouterApiKey,
                aiSettings.OpenRouterModel,
                sysPrompt,
                usrPrompt,
                timeoutSeconds: 25,
                cancellationToken,
                new Dictionary<string, string>
                {
                    ["HTTP-Referer"] = "https://otoedit.local",
                    ["X-Title"] = "OtoEdit"
                })));
        }

        if (!string.IsNullOrWhiteSpace(_groqApiKey) && _groqApiKey.StartsWith("gsk_", StringComparison.Ordinal))
        {
            attempts.Add(($"groq:{_groqModel}", () => CallOpenAiCompatibleAsync(
                "https://api.groq.com/openai/v1", _groqApiKey, _groqModel, sysPrompt, usrPrompt, 25, cancellationToken)));
        }

        if (!string.IsNullOrWhiteSpace(_geminiApiKey) && _geminiApiKey.StartsWith("AIza", StringComparison.Ordinal))
        {
            attempts.Add(($"gemini:{_geminiModel}", async () =>
            {
                var googleAi = new GoogleAI(_geminiApiKey);
                var model = googleAi.GenerativeModel(_geminiModel);
                var resp = await model.GenerateContent($"{sysPrompt}\n\n{usrPrompt}");
                return resp.Text;
            }));
        }

        foreach (var (providerName, callFn) in attempts)
        {
            try
            {
                string? raw = await callFn();
                if (!string.IsNullOrWhiteSpace(raw))
                {
                    string cleaned = ExtractJsonObject(raw);
                    var parsed = JsonSerializer.Deserialize<CoverConceptResultDto>(cleaned, JsonOpts);
                    if (parsed != null && parsed.Headlines.Count > 0)
                    {
                        if (string.IsNullOrWhiteSpace(parsed.BackgroundPrompt))
                        {
                            parsed.BackgroundPrompt = parsed.Headlines[0].BackgroundPrompt
                                ?? "35mm editorial documentary film still, moody chiaroscuro obsidian architectural corridor with warm amber tungsten light beam on the left and subtle dark glass reflections, calm dark atmospheric negative space on the right third, natural film grain, strictly NO text, NO letters, NO words, NO watermark, 16:9 widescreen.";
                        }
                        foreach (var h in parsed.Headlines)
                        {
                            if (string.IsNullOrWhiteSpace(h.BackgroundPrompt))
                                h.BackgroundPrompt = parsed.BackgroundPrompt;
                        }
                        parsed.ProviderUsed = providerName;
                        return parsed;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Kapak konsepti üretiminde {Provider} uyarısı: {Message}", providerName, ex.Message);
            }
        }

        // Yerel emniyet yedeği
        string upperTitle = targetVideoTitle.ToUpper(TrCulture);
        if (upperTitle.Length > 24) upperTitle = rawProjectTitle.ToUpper(TrCulture);
        string fallbackBgPrompt = "35mm editorial documentary photograph of an empty dimly lit classical hall blending into sleek dark glass reflections on the left, subtle warm amber rim light illuminating dust motes and antique brass balance scales in shadow, calm dark atmospheric negative space on the right third for portrait integration, shallow depth of field, natural film grain, strictly NO text, NO letters, NO words, NO watermark, 16:9 widescreen.";
        return new CoverConceptResultDto
        {
            ProviderUsed = "fallback",
            Headlines = new List<CoverHeadlineSuggestionDto>
            {
                new() { AngleTag = "İrade Sorgusu", VideoTitle = $"{targetVideoTitle}: Seçimlerimiz Gerçekten Bize mi Ait?", TopWhiteLine = "SEÇİMLERİN", MiddleYellowLine = "SANA AİT\nDEĞİL Mİ?", BottomRedBadge = upperTitle, BackgroundPrompt = fallbackBgPrompt, VisualRationale = "Videonun ana sorusunu net ve taşmasız tipografiyle vurgular." },
                new() { AngleTag = "Psikopolitika", VideoTitle = $"Algoritma Çağında Hürriyet: {targetVideoTitle}", TopWhiteLine = "KAPISI AÇIK", MiddleYellowLine = "DİJİTAL\nHÜCRE!", BottomRedBadge = upperTitle, BackgroundPrompt = fallbackBgPrompt, VisualRationale = "Modern görünmez yönlendirme ve rıza yanılsamasını öne çıkarır." },
                new() { AngleTag = "Zihinsel Kale", VideoTitle = $"Yapay Zeka ve Hür İrade Çatışması ({targetVideoTitle})", TopWhiteLine = "ZİHİNSEL", MiddleYellowLine = "KALE\nSAVUNMASI", BottomRedBadge = upperTitle, BackgroundPrompt = fallbackBgPrompt, VisualRationale = "Gazzâlî, Mâtürîdî ve İkbal eksenindeki çıkış yoluna odaklanır." }
            },
            BackgroundPrompt = fallbackBgPrompt
        };
    }

    public async Task<CoverBackgroundResultDto> GenerateCoverBackgroundAsync(
        Guid projectId,
        GenerateCoverBackgroundRequestDto request,
        CancellationToken cancellationToken = default)
    {
        string rawPrompt = request?.Prompt?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(rawPrompt))
        {
            var concept = await GenerateCoverConceptAsync(projectId, new GenerateCoverConceptRequestDto(), cancellationToken);
            rawPrompt = concept.BackgroundPrompt;
        }

        string enforcedPrompt = rawPrompt.Contains("no text", StringComparison.OrdinalIgnoreCase)
            ? rawPrompt
            : $"{rawPrompt}. 35mm editorial cinema look, calm dark space on the right third for portrait blending, strictly NO text, NO letters, NO words, NO watermark.";

        var (imageBytes, mimeType, providerUsed) = await GenerateImageBytesWithFallbackAsync(
            enforcedPrompt, "16:9", 1920, 1080, allowText: false, cancellationToken);

        string ext = mimeType.Contains("png", StringComparison.OrdinalIgnoreCase) ? "png" : "jpg";
        long stamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        string assetKey = $"assets/{projectId}/cover_bg_{stamp}.{ext}";

        using var ms = new MemoryStream(imageBytes);
        await _fileStorageService.UploadFileAsync(assetKey, ms, mimeType, cancellationToken);

        return new CoverBackgroundResultDto
        {
            AssetKey = assetKey,
            PromptUsed = enforcedPrompt,
            ProviderUsed = providerUsed
        };
    }

    public async Task<FreeformImageResultDto> GenerateFreeformImageAsync(
        GenerateFreeformImageRequestDto request,
        CancellationToken cancellationToken = default)
    {
        string rawPrompt = request?.Prompt?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(rawPrompt))
        {
            throw new BusinessException("Görsel üretmek için bir istem (prompt) yazmalısınız.");
        }

        string ratio = string.IsNullOrWhiteSpace(request?.AspectRatio) ? "16:9" : request.AspectRatio.Trim();
        var (w, h) = ratio switch
        {
            "9:16" => (1080, 1920),
            "1:1" => (1080, 1080),
            "4:5" => (1080, 1350),
            "4:3" => (1440, 1080),
            _ => (1920, 1080)
        };

        string styleSuffix = (request?.StylePreset ?? "editorial_cinema").ToLowerInvariant() switch
        {
            "photorealistic" => "high-resolution editorial DSLR photography, realistic textures, natural depth of field, authentic lighting",
            "minimal_studio" => "clean minimalist photography studio aesthetic, balanced softbox lighting, refined composition",
            "fine_art" => "museum quality fine-art editorial illustration, rich chiaroscuro lighting, painterly depth",
            "freeform" => "high resolution, crisp details",
            _ => "35mm documentary cinema photography, natural color grading, dramatic chiaroscuro lighting, film grain, authentic tactile mood"
        };

        bool includeText = request?.IncludeText ?? false;
        string textDirective = includeText
            ? (!string.IsNullOrWhiteSpace(request?.TextOverlayInstruction)
                ? $"Cleanly integrate this typography into the composition: \"{request.TextOverlayInstruction.Trim()}\"."
                : "Integrate typography cleanly if requested in the prompt.")
            : "strictly NO text, NO letters, NO words, NO watermarks.";

        string finalPrompt = $"{rawPrompt}. Style: {styleSuffix}. Composition aspect ratio {ratio} ({w}x{h}). {textDirective}";

        var (imageBytes, mimeType, providerUsed) = await GenerateImageBytesWithFallbackAsync(
            finalPrompt, ratio, w, h, allowText: includeText, cancellationToken);

        string scope = string.IsNullOrWhiteSpace(request?.ProjectId)
            ? "photo-studio"
            : request.ProjectId.Trim().Trim('/');
        string ext = mimeType.Contains("png", StringComparison.OrdinalIgnoreCase) ? "png" : "jpg";
        long stamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        string assetKey = $"assets/{scope}/studio_ai_{stamp}.{ext}";

        using var ms = new MemoryStream(imageBytes);
        await _fileStorageService.UploadFileAsync(assetKey, ms, mimeType, cancellationToken);

        return new FreeformImageResultDto
        {
            AssetKey = assetKey,
            Width = w,
            Height = h,
            PromptUsed = finalPrompt,
            ProviderUsed = providerUsed,
            ProjectScope = scope
        };
    }

    private async Task<(byte[] Bytes, string MimeType, string ProviderUsed)> GenerateImageBytesWithFallbackAsync(
        string prompt,
        string aspectRatio,
        int width,
        int height,
        bool allowText,
        CancellationToken cancellationToken)
    {
        var aiSettings = await _aiSettingsService.GetSettingsAsync(cancellationToken);
        string proxyUrl = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyUrl) ? aiSettings.AntigravityProxyUrl : _proxyUrlFallback;
        string? proxyKey = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyKey) ? aiSettings.AntigravityProxyKey : _proxyKeyFallback;

        byte[]? imageBytes = null;
        string mimeType = "image/jpeg";
        string providerUsed = "";

        string modelInstruction = allowText
            ? $"Generate a high-resolution {aspectRatio} visual image: {prompt}"
            : $"Generate a high-resolution {aspectRatio} image with no text: {prompt}";

        if (!string.IsNullOrWhiteSpace(proxyUrl) && !string.IsNullOrWhiteSpace(proxyKey))
        {
            try
            {
                var res = await CallNanoBananaV1BetaAsync(proxyUrl, proxyKey, "gemini-3.1-flash-image", modelInstruction, cancellationToken);
                if (res != null && res.Value.Bytes.Length > 2048)
                {
                    imageBytes = res.Value.Bytes;
                    mimeType = res.Value.MimeType;
                    providerUsed = "antigravity:gemini-3.1-flash-image (Nano Banana 2)";
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Proxy v1beta Nano Banana 2 uyarısı: {Message}", ex.Message);
            }

            if (imageBytes == null)
            {
                try
                {
                    var resChat = await CallNanoBananaChatFormatAsync(proxyUrl, proxyKey, "gemini-3.1-flash-image", modelInstruction, cancellationToken);
                    if (resChat != null && resChat.Value.Bytes.Length > 2048)
                    {
                        imageBytes = resChat.Value.Bytes;
                        mimeType = resChat.Value.MimeType;
                        providerUsed = "antigravity:gemini-3.1-flash-image";
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning("Proxy chat Nano Banana 2 uyarısı: {Message}", ex.Message);
                }
            }
        }

        if (imageBytes == null && !string.IsNullOrWhiteSpace(_geminiApiKey))
        {
            foreach (var directModel in new[] { "gemini-3.1-flash-image", "gemini-2.5-flash-image" })
            {
                try
                {
                    var resDirect = await CallNanoBananaV1BetaAsync(
                        "https://generativelanguage.googleapis.com",
                        _geminiApiKey,
                        directModel,
                        modelInstruction,
                        cancellationToken);
                    if (resDirect != null && resDirect.Value.Bytes.Length > 2048)
                    {
                        imageBytes = resDirect.Value.Bytes;
                        mimeType = resDirect.Value.MimeType;
                        providerUsed = $"gemini-direct:{directModel}";
                        break;
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning("Doğrudan Gemini Image ({Model}) uyarısı: {Message}", directModel, ex.Message);
                }
            }
        }

        if (imageBytes == null)
        {
            try
            {
                var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(35);
                string encoded = Uri.EscapeDataString(prompt);
                int seed = Random.Shared.Next(1000, 999999);
                string fluxUrl = $"https://image.pollinations.ai/prompt/{encoded}?width={width}&height={height}&model=flux&nologo=true&seed={seed}";
                var bytes = await client.GetByteArrayAsync(fluxUrl, cancellationToken);
                if (bytes.Length > 2048)
                {
                    imageBytes = bytes;
                    mimeType = "image/jpeg";
                    providerUsed = "flux-fallback";
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Flux yedek görsel üretimi de başarısız oldu.");
            }
        }

        if (imageBytes == null || imageBytes.Length == 0)
        {
            throw new BusinessException("Görsel üretilemedi. Lütfen Antigravity Proxy veya Gemini API bağlantısını kontrol edin.");
        }

        return (imageBytes, mimeType, providerUsed);
    }

    public async Task<SpeakerCutoutResultDto> CutoutSpeakerAtTimestampAsync(
        Guid projectId,
        CutoutFrameRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var aiSettings = await _aiSettingsService.GetSettingsAsync(cancellationToken);
        string proxyUrlForDocker = (!string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyUrl) ? aiSettings.AntigravityProxyUrl : _proxyUrlFallback)
            .Replace("localhost", "host.docker.internal", StringComparison.OrdinalIgnoreCase)
            .Replace("127.0.0.1", "host.docker.internal", StringComparison.OrdinalIgnoreCase);
        string? proxyKey = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyKey) ? aiSettings.AntigravityProxyKey : _proxyKeyFallback;

        var payload = new
        {
            projectId = projectId.ToString(),
            timestampSec = Math.Max(0.0, request?.TimestampSec ?? 0.0),
            useNanoBananaEnhance = request?.UseNanoBananaEnhance ?? false,
            proxyUrl = proxyUrlForDocker,
            proxyKey
        };

        return await PostToVisionWorkerAsync<SpeakerCutoutResultDto>(
            "/internal/vision/cutout-frame",
            payload,
            timeoutSec: 65,
            cancellationToken);
    }

    public Task<SpeakerCutoutResultDto> CutoutUploadedAssetAsync(
        Guid projectId,
        CutoutAssetRequestDto request,
        CancellationToken cancellationToken = default)
        => CutoutUploadedAssetAsync(projectId.ToString(), request, cancellationToken);

    public async Task<SpeakerCutoutResultDto> CutoutUploadedAssetAsync(
        string scopeId,
        CutoutAssetRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request?.SourceAssetKey))
        {
            throw new BusinessException("Dekupe edilecek görsel anahtarı (sourceAssetKey) boş olamaz.");
        }

        var payload = new
        {
            projectId = string.IsNullOrWhiteSpace(scopeId) ? "photo-studio" : scopeId.Trim(),
            sourceAssetKey = request.SourceAssetKey.Trim()
        };

        return await PostToVisionWorkerAsync<SpeakerCutoutResultDto>(
            "/internal/vision/cutout-asset",
            payload,
            timeoutSec: 55,
            cancellationToken);
    }

    public async Task<SpeakerCutoutResultDto> HarmonizePortraitAsync(
        string scopeId,
        HarmonizePortraitRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request?.PortraitAssetKey) || string.IsNullOrWhiteSpace(request?.BackgroundAssetKey))
        {
            throw new BusinessException("Portre uyumlama için portraitAssetKey ve backgroundAssetKey gereklidir.");
        }

        var payload = new
        {
            projectId = string.IsNullOrWhiteSpace(scopeId) ? "photo-studio" : scopeId.Trim(),
            portraitAssetKey = request.PortraitAssetKey.Trim(),
            backgroundAssetKey = request.BackgroundAssetKey.Trim(),
            rimSide = string.IsNullOrWhiteSpace(request.RimSide) ? "left" : request.RimSide.Trim(),
            rimColorHex = request.RimColorHex,
            rimStrength = Math.Clamp(request.RimStrength, 0.0, 1.0),
            colorMatchStrength = Math.Clamp(request.ColorMatchStrength, 0.0, 1.0)
        };

        return await PostToVisionWorkerAsync<SpeakerCutoutResultDto>(
            "/internal/vision/harmonize-portrait",
            payload,
            timeoutSec: 45,
            cancellationToken);
    }

    public async Task<AutoBestPosesResultDto> AutoPickBestPosesAsync(
        Guid projectId,
        CancellationToken cancellationToken = default)
    {
        var edlDto = await _edlService.GetEdlAsync(projectId, cancellationToken);
        var projection = SequenceTimelineProjector.Project(edlDto.Edl);

        var keepSegs = projection.KeptSpans
            .Select(s => new[] { s.SourceStart, s.SourceEnd })
            .ToList();

        var payload = new
        {
            projectId = projectId.ToString(),
            keepSegments = keepSegs,
            topK = 5
        };

        return await PostToVisionWorkerAsync<AutoBestPosesResultDto>(
            "/internal/vision/auto-best-poses",
            payload,
            timeoutSec: 85,
            cancellationToken);
    }

    public async Task<CoverDesignDto> SaveCoverDesignAsync(
        Guid projectId,
        CoverDesignDto coverDesign,
        CancellationToken cancellationToken = default)
    {
        if (coverDesign == null)
        {
            throw new BusinessException("Kapak tasarımı verisi boş olamaz.");
        }

        coverDesign.UpdatedAtUtc = DateTime.UtcNow;

        var patchObj = new
        {
            youtubePackage = new
            {
                coverDesign
            }
        };

        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(patchObj, JsonOpts));
        await _edlService.PatchEdlAsync(projectId, doc.RootElement.Clone(), cancellationToken);
        return coverDesign;
    }

    public async Task<AiCompositePortraitResultDto> AiCompositePortraitAsync(
        string scopeId,
        AiCompositePortraitRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request?.BackgroundAssetKey) || string.IsNullOrWhiteSpace(request?.PortraitAssetKey))
        {
            throw new BusinessException("AI sahne bütünleştirme için hem backgroundAssetKey hem portraitAssetKey gereklidir.");
        }

        string safeScope = string.IsNullOrWhiteSpace(scopeId)
            ? "photo-studio"
            : scopeId.Trim().Trim('/').Replace("..", "");

        static string InferMime(string key) =>
            key.EndsWith(".png", StringComparison.OrdinalIgnoreCase)
                ? "image/png"
                : (key.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) ? "image/webp" : "image/jpeg");

        async Task<(byte[] Bytes, string MimeType)> ReadAssetAsync(string key)
        {
            await using var stream = await _fileStorageService.DownloadFileAsync(key.Trim().TrimStart('/'), cancellationToken);
            using var ms = new MemoryStream();
            await stream.CopyToAsync(ms, cancellationToken);
            var bytes = ms.ToArray();
            if (bytes.Length == 0)
            {
                throw new BusinessException($"Görsel okunamadı: {key}");
            }
            return (bytes, InferMime(key));
        }

        var bgImg = await ReadAssetAsync(request.BackgroundAssetKey);
        var portraitImg = await ReadAssetAsync(request.PortraitAssetKey);

        bool speakerOnLeft = string.Equals(request.SpeakerSide, "left", StringComparison.OrdinalIgnoreCase);
        string sidePhrase = speakerOnLeft ? "LEFT" : "RIGHT";
        string visualSide = speakerOnLeft ? "RIGHT" : "LEFT";
        string extraNote = string.IsNullOrWhiteSpace(request.CustomInstruction)
            ? string.Empty
            : $"\nExtra user instruction: {request.CustomInstruction.Trim()}";

        string prompt = $"""
            You are an expert studio photo compositor and retoucher.
            Image 1 is a 16:9 widescreen background scene. Image 2 is a foreground speaker cutout portrait.
            Task: Seamlessly composite and relight the EXACT person from Image 2 into the {sidePhrase} side of Image 1 (16:9 widescreen, occupying roughly 42%-46% width on the {sidePhrase} side, torso bottom flush cleanly against the bottom edge of the frame).
            STRICT RULES:
            1) PRESERVE IDENTITY 100%: Keep the exact face, eyes, eyebrows, nose, mouth expression, facial hair, hand gesture, lapel microphone, and neutral beige t-shirt from Image 2 untouched in identity and proportions. Do NOT alter who he is, do NOT change his pose.
            2) HEAL CUTOUT & HAIR EDGES: Completely fix and remove any leftover white/blue cutout fringe, jagged mask edges, or sticker halos around his hair, ears, neck, and arms so fine natural hair strands blend seamlessly into Image 1's dark atmosphere.
            3) NATURAL SCENE RELIGHTING: Match exposure, color temperature, shadow depth, and directional rim light from Image 1's glowing light sources on the {visualSide} onto the side of his hair, cheek, jaw, and shoulder so he genuinely looks photographed inside this environment.
            4) KEEP {visualSide} CLEAR: Keep all visual elements on the {visualSide} half of Image 1 clearly visible and unobstructed (headlines will be placed over the {visualSide} later).
            5) STRICTLY NO text, NO words, NO letters, NO numbers, NO borders, NO frames, NO watermarks.{extraNote}
            """;

        var aiSettings = await _aiSettingsService.GetSettingsAsync(cancellationToken);
        string proxyUrl = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyUrl) ? aiSettings.AntigravityProxyUrl : _proxyUrlFallback;
        string? proxyKey = !string.IsNullOrWhiteSpace(aiSettings.AntigravityProxyKey) ? aiSettings.AntigravityProxyKey : _proxyKeyFallback;

        var inputImages = new List<(byte[] Bytes, string MimeType)> { bgImg, portraitImg };
        byte[]? resultBytes = null;
        string resultMime = "image/jpeg";
        string providerUsed = "";

        if (!string.IsNullOrWhiteSpace(proxyUrl) && !string.IsNullOrWhiteSpace(proxyKey))
        {
            try
            {
                var res = await CallNanoBananaV1BetaAsync(proxyUrl, proxyKey, "gemini-3.1-flash-image", prompt, cancellationToken, inputImages);
                if (res != null && res.Value.Bytes.Length > 2048)
                {
                    resultBytes = res.Value.Bytes;
                    resultMime = res.Value.MimeType;
                    providerUsed = "antigravity:gemini-3.1-flash-image (AI Composite)";
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Proxy Nano Banana AI composite uyarısı: {Message}", ex.Message);
            }
        }

        if (resultBytes == null && !string.IsNullOrWhiteSpace(_geminiApiKey))
        {
            foreach (var directModel in new[] { "gemini-3.1-flash-image", "gemini-2.5-flash-image" })
            {
                try
                {
                    var resDirect = await CallNanoBananaV1BetaAsync(
                        "https://generativelanguage.googleapis.com",
                        _geminiApiKey,
                        directModel,
                        prompt,
                        cancellationToken,
                        inputImages);
                    if (resDirect != null && resDirect.Value.Bytes.Length > 2048)
                    {
                        resultBytes = resDirect.Value.Bytes;
                        resultMime = resDirect.Value.MimeType;
                        providerUsed = $"gemini-direct:{directModel} (AI Composite)";
                        break;
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning("Direct {Model} AI composite uyarısı: {Message}", directModel, ex.Message);
                }
            }
        }

        if (resultBytes == null || resultBytes.Length == 0)
        {
            throw new BusinessException("AI Sahne + Portre bütünleştirme yanıt üretemedi. Lütfen birkaç saniye sonra tekrar deneyin.");
        }

        string ext = resultMime.Contains("png", StringComparison.OrdinalIgnoreCase) ? "png" : "jpg";
        long stamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        string outKey = $"assets/{safeScope}/cover_ai_composite_{stamp}.{ext}";

        await using var uploadStream = new MemoryStream(resultBytes);
        await _fileStorageService.UploadFileAsync(outKey, uploadStream, resultMime, cancellationToken);

        return new AiCompositePortraitResultDto
        {
            AssetKey = outKey,
            ProviderUsed = providerUsed,
            Width = 1920,
            Height = 1080
        };
    }

    private async Task<(byte[] Bytes, string MimeType)?> CallNanoBananaV1BetaAsync(
        string baseOrProxyUrl,
        string apiKey,
        string modelName,
        string prompt,
        CancellationToken ct,
        IReadOnlyList<(byte[] Bytes, string MimeType)>? inputImages = null)
    {
        string root = baseOrProxyUrl.TrimEnd('/');
        if (root.EndsWith("/v1", StringComparison.OrdinalIgnoreCase))
        {
            root = root[..^3];
        }

        string url = $"{root}/v1beta/models/{modelName}:generateContent?key={Uri.EscapeDataString(apiKey)}";
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(inputImages is { Count: > 0 } ? 75 : 45);

        var partsList = new List<object>();
        if (inputImages != null)
        {
            foreach (var img in inputImages)
            {
                partsList.Add(new
                {
                    inlineData = new
                    {
                        mimeType = img.MimeType,
                        data = Convert.ToBase64String(img.Bytes)
                    }
                });
            }
        }
        partsList.Add(new { text = prompt });

        var bodyObj = new
        {
            contents = new[]
            {
                new
                {
                    role = "user",
                    parts = partsList
                }
            },
            generationConfig = new
            {
                responseModalities = new[] { "TEXT", "IMAGE" }
            }
        };

        using var req = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(JsonSerializer.Serialize(bodyObj), Encoding.UTF8, "application/json")
        };

        using var resp = await client.SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode)
        {
            string err = await resp.Content.ReadAsStringAsync(ct);
            _logger.LogWarning("NanoBanana v1beta HTTP {Status}: {Err}", resp.StatusCode, err.Length > 240 ? err[..240] : err);
            return null;
        }

        string json = await resp.Content.ReadAsStringAsync(ct);
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.TryGetProperty("candidates", out var cands) && cands.GetArrayLength() > 0)
        {
            var first = cands[0];
            if (first.TryGetProperty("content", out var content) &&
                content.TryGetProperty("parts", out var parts))
            {
                foreach (var part in parts.EnumerateArray())
                {
                    if (part.TryGetProperty("inlineData", out var inline) &&
                        inline.TryGetProperty("data", out var b64El))
                    {
                        string? b64 = b64El.GetString();
                        if (!string.IsNullOrWhiteSpace(b64))
                        {
                            string mime = inline.TryGetProperty("mimeType", out var mEl)
                                ? (mEl.GetString() ?? "image/jpeg")
                                : "image/jpeg";
                            return (Convert.FromBase64String(b64), mime);
                        }
                    }
                }
            }
        }

        return null;
    }

    private async Task<(byte[] Bytes, string MimeType)?> CallNanoBananaChatFormatAsync(
        string proxyUrl,
        string apiKey,
        string modelName,
        string prompt,
        CancellationToken ct)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(45);

        string url = $"{proxyUrl.TrimEnd('/')}/chat/completions";
        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        req.Content = new StringContent(
            JsonSerializer.Serialize(new
            {
                model = modelName,
                messages = new[]
                {
                    new { role = "user", content = prompt }
                }
            }),
            Encoding.UTF8,
            "application/json");

        using var resp = await client.SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode)
            return null;

        string json = await resp.Content.ReadAsStringAsync(ct);
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.TryGetProperty("choices", out var choices) && choices.GetArrayLength() > 0)
        {
            string? content = choices[0].GetProperty("message").GetProperty("content").GetString();
            if (!string.IsNullOrWhiteSpace(content))
            {
                var match = Regex.Match(content, @"data:(?<mime>image/[a-zA-Z0-9+.-]+);base64,(?<b64>[A-Za-z0-9+/=]+)");
                if (match.Success)
                {
                    return (
                        Convert.FromBase64String(match.Groups["b64"].Value),
                        match.Groups["mime"].Value
                    );
                }
            }
        }

        return null;
    }

    private async Task<T> PostToVisionWorkerAsync<T>(
        string path,
        object body,
        int timeoutSec,
        CancellationToken ct)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(timeoutSec);

        string url = $"{_visionWorkerBaseUrl}{path}";
        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        req.Headers.TryAddWithoutValidation("X-Internal-Api-Key", _internalApiKey);
        req.Content = new StringContent(JsonSerializer.Serialize(body, JsonOpts), Encoding.UTF8, "application/json");

        HttpResponseMessage resp;
        try
        {
            resp = await client.SendAsync(req, ct);
        }
        catch (Exception ex)
        {
            throw new BusinessException(
                $"Python Görüntü İşleme Servisine ({_visionWorkerBaseUrl}) bağlanılamadı. Lütfen 'otoedit-dev-worker' konteynerinin çalıştığından emin olun. Detay: {ex.Message}");
        }

        using (resp)
        {
            string respText = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                throw new BusinessException($"Görüntü işleme hatası ({resp.StatusCode}): {respText}");
            }

            var parsed = JsonSerializer.Deserialize<T>(respText, JsonOpts);
            if (parsed == null)
            {
                throw new BusinessException("Görüntü işleme servisinden geçersiz yanıt alındı.");
            }
            return parsed;
        }
    }

    private static string ExtractJsonObject(string raw)
    {
        string cleaned = raw
            .Replace("```json", "", StringComparison.OrdinalIgnoreCase)
            .Replace("```", "")
            .Trim();
        int i0 = cleaned.IndexOf('{');
        int i1 = cleaned.LastIndexOf('}');
        if (i0 >= 0 && i1 > i0)
        {
            return cleaned.Substring(i0, i1 - i0 + 1);
        }
        return cleaned;
    }

    public class LlmYoutubeDraft
    {
        [JsonPropertyName("topHashtags")]
        public List<string>? TopHashtags { get; set; }

        [JsonPropertyName("summaryParagraphs")]
        public List<string>? SummaryParagraphs { get; set; }

        [JsonPropertyName("ctaText")]
        public string? CtaText { get; set; }

        [JsonPropertyName("chapters")]
        public List<LlmChapterItem>? Chapters { get; set; }

        [JsonPropertyName("bottomHashtags")]
        public List<string>? BottomHashtags { get; set; }
    }

    public class LlmChapterItem
    {
        [JsonPropertyName("lineId")]
        public int? LineId { get; set; }

        [JsonPropertyName("time")]
        public string? Time { get; set; }

        [JsonPropertyName("timeSec")]
        public double? TimeSec { get; set; }

        [JsonPropertyName("title")]
        public string? Title { get; set; }
    }
}

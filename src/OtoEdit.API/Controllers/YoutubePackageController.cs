using Microsoft.AspNetCore.Mvc;
using OtoEdit.Business.DTOs.YoutubePackage;
using OtoEdit.Business.Interfaces;

namespace OtoEdit.API.Controllers;

[ApiController]
public class YoutubePackageController : ControllerBase
{
    private readonly IYoutubePackageService _youtubePackageService;
    private readonly IFileStorageService _fileStorageService;

    public YoutubePackageController(
        IYoutubePackageService youtubePackageService,
        IFileStorageService fileStorageService)
    {
        _youtubePackageService = youtubePackageService;
        _fileStorageService = fileStorageService;
    }

    [HttpGet("api/projects/{projectId:guid}/youtube-package")]
    [ProducesResponseType(typeof(YoutubePackageDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetYoutubePackage(Guid projectId, CancellationToken cancellationToken)
    {
        var pkg = await _youtubePackageService.GetYoutubePackageAsync(projectId, cancellationToken);
        return Ok(pkg);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/generate-description")]
    [ProducesResponseType(typeof(YoutubeDescriptionDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GenerateDescription(
        Guid projectId,
        [FromBody] GenerateYoutubeDescriptionRequestDto? request,
        CancellationToken cancellationToken)
    {
        var result = await _youtubePackageService.GenerateDescriptionAsync(
            projectId,
            request ?? new GenerateYoutubeDescriptionRequestDto(),
            cancellationToken);
        return Ok(result);
    }

    [HttpPut("api/projects/{projectId:guid}/youtube-package/description")]
    [ProducesResponseType(typeof(YoutubeDescriptionDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> SaveDescription(
        Guid projectId,
        [FromBody] SaveYoutubeDescriptionRequestDto request,
        CancellationToken cancellationToken)
    {
        var saved = await _youtubePackageService.SaveDescriptionAsync(projectId, request, cancellationToken);
        return Ok(saved);
    }

    [HttpGet("api/settings/youtube-preset")]
    [ProducesResponseType(typeof(ChannelYoutubePresetDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetChannelPreset(CancellationToken cancellationToken)
    {
        var preset = await _youtubePackageService.GetChannelPresetAsync(cancellationToken);
        return Ok(preset);
    }

    [HttpPut("api/settings/youtube-preset")]
    [ProducesResponseType(typeof(ChannelYoutubePresetDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> UpdateChannelPreset(
        [FromBody] ChannelYoutubePresetDto preset,
        CancellationToken cancellationToken)
    {
        var updated = await _youtubePackageService.UpdateChannelPresetAsync(preset, cancellationToken);
        return Ok(updated);
    }

    // =========================================================================
    // AŞAMA 2: KATMANLI YAPAY ZEKÂ KAPAK STÜDYOSU UÇ NOKTALARI
    // =========================================================================

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/generate-concept")]
    [ProducesResponseType(typeof(CoverConceptResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GenerateCoverConcept(
        Guid projectId,
        [FromBody] GenerateCoverConceptRequestDto? request,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.GenerateCoverConceptAsync(
            projectId,
            request ?? new GenerateCoverConceptRequestDto(),
            cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/generate-background")]
    [ProducesResponseType(typeof(CoverBackgroundResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GenerateCoverBackground(
        Guid projectId,
        [FromBody] GenerateCoverBackgroundRequestDto? request,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.GenerateCoverBackgroundAsync(
            projectId,
            request ?? new GenerateCoverBackgroundRequestDto(),
            cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/cutout-frame")]
    [ProducesResponseType(typeof(SpeakerCutoutResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> CutoutFrame(
        Guid projectId,
        [FromBody] CutoutFrameRequestDto request,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.CutoutSpeakerAtTimestampAsync(projectId, request, cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/cutout-asset")]
    [ProducesResponseType(typeof(SpeakerCutoutResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> CutoutAsset(
        Guid projectId,
        [FromBody] CutoutAssetRequestDto request,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.CutoutUploadedAssetAsync(projectId, request, cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/auto-best-poses")]
    [ProducesResponseType(typeof(AutoBestPosesResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> AutoPickBestPoses(
        Guid projectId,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.AutoPickBestPosesAsync(projectId, cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/harmonize-portrait")]
    [ProducesResponseType(typeof(SpeakerCutoutResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> HarmonizePortrait(
        Guid projectId,
        [FromBody] HarmonizePortraitRequestDto request,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.HarmonizePortraitAsync(projectId.ToString(), request, cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/ai-composite")]
    [ProducesResponseType(typeof(AiCompositePortraitResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> AiCompositeCover(
        Guid projectId,
        [FromBody] AiCompositePortraitRequestDto request,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.AiCompositePortraitAsync(projectId.ToString(), request, cancellationToken);
        return Ok(res);
    }

    [HttpPut("api/projects/{projectId:guid}/youtube-package/cover")]
    [ProducesResponseType(typeof(CoverDesignDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> SaveCoverDesign(
        Guid projectId,
        [FromBody] CoverDesignDto coverDesign,
        CancellationToken cancellationToken)
    {
        var saved = await _youtubePackageService.SaveCoverDesignAsync(projectId, coverDesign, cancellationToken);
        return Ok(saved);
    }

    [HttpPost("api/projects/{projectId:guid}/youtube-package/cover/upload-image")]
    public async Task<IActionResult> UploadCoverImage(
        Guid projectId,
        IFormFile file,
        [FromQuery] bool removeBackground = false,
        CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
            return BadRequest("Yüklenecek görsel boş olamaz.");

        string ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".png" or ".jpg" or ".jpeg" or ".webp"))
            ext = ".png";

        long stamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        string rawKey = $"assets/{projectId}/cover_upload_{stamp}{ext}";
        await using (var stream = file.OpenReadStream())
        {
            await _fileStorageService.UploadFileAsync(rawKey, stream, file.ContentType ?? "image/png", cancellationToken);
        }

        if (removeBackground)
        {
            var cut = await _youtubePackageService.CutoutUploadedAssetAsync(
                projectId,
                new CutoutAssetRequestDto { SourceAssetKey = rawKey },
                cancellationToken);
            return Ok(new { assetKey = cut.AssetKey, width = cut.Width, height = cut.Height, removedBg = true });
        }

        return Ok(new { assetKey = rawKey, width = 0, height = 0, removedBg = false });
    }

    /// <summary>
    /// Konva.js tuvalinin CORS / Tainted Canvas hatası almadan ve presigned URL süresi dolmadan
    /// arka plan ve konuşmacı PNG katmanlarını doğrudan yükleyebilmesi için güvenli görsel akışı.
    /// </summary>
    [HttpGet("api/projects/{projectId:guid}/youtube-package/asset")]
    public async Task<IActionResult> StreamCoverAsset(
        Guid projectId,
        [FromQuery] string key,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(key))
            return BadRequest("Varlık anahtarı (key) gereklidir.");

        string cleanKey = key.Trim().TrimStart('/');
        string allowedPrefix = $"assets/{projectId}/";
        if ((!cleanKey.StartsWith(allowedPrefix, StringComparison.OrdinalIgnoreCase) &&
             !cleanKey.StartsWith("assets/photo-studio/", StringComparison.OrdinalIgnoreCase)) ||
            cleanKey.Contains(".."))
        {
            return Forbid();
        }

        var stream = await _fileStorageService.DownloadFileAsync(cleanKey, cancellationToken);
        string contentType = cleanKey.EndsWith(".png", StringComparison.OrdinalIgnoreCase)
            ? "image/png"
            : (cleanKey.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) ? "image/webp" : "image/jpeg");

        Response.Headers["Cache-Control"] = "public, max-age=86400";
        return File(stream, contentType);
    }

    // =========================================================================
    // BAĞIMSIZ PHOTOSHOP / AI FOTOĞRAF STÜDYOSU UÇ NOKTALARI
    // =========================================================================

    [HttpPost("api/photo-studio/generate-image")]
    [ProducesResponseType(typeof(FreeformImageResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GenerateFreeformImage(
        [FromBody] GenerateFreeformImageRequestDto request,
        CancellationToken cancellationToken)
    {
        var res = await _youtubePackageService.GenerateFreeformImageAsync(request, cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/photo-studio/upload-image")]
    public async Task<IActionResult> UploadStudioImage(
        IFormFile file,
        [FromQuery] bool removeBackground = false,
        [FromQuery] string? scope = null,
        CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
            return BadRequest("Yüklenecek görsel boş olamaz.");

        string safeScope = string.IsNullOrWhiteSpace(scope)
            ? "photo-studio"
            : scope.Trim().Trim('/').Replace("..", "");
        string ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".png" or ".jpg" or ".jpeg" or ".webp"))
            ext = ".png";

        long stamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        string rawKey = $"assets/{safeScope}/studio_upload_{stamp}{ext}";
        await using (var stream = file.OpenReadStream())
        {
            await _fileStorageService.UploadFileAsync(rawKey, stream, file.ContentType ?? "image/png", cancellationToken);
        }

        if (removeBackground)
        {
            var cut = await _youtubePackageService.CutoutUploadedAssetAsync(
                safeScope,
                new CutoutAssetRequestDto { SourceAssetKey = rawKey },
                cancellationToken);
            return Ok(new { assetKey = cut.AssetKey, width = cut.Width, height = cut.Height, removedBg = true });
        }

        return Ok(new { assetKey = rawKey, width = 0, height = 0, removedBg = false });
    }

    [HttpPost("api/photo-studio/cutout-asset")]
    [ProducesResponseType(typeof(SpeakerCutoutResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> CutoutStudioAsset(
        [FromQuery] string? scope,
        [FromBody] CutoutAssetRequestDto request,
        CancellationToken cancellationToken)
    {
        string safeScope = string.IsNullOrWhiteSpace(scope) ? "photo-studio" : scope.Trim().Trim('/').Replace("..", "");
        var res = await _youtubePackageService.CutoutUploadedAssetAsync(safeScope, request, cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/photo-studio/harmonize-portrait")]
    [ProducesResponseType(typeof(SpeakerCutoutResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> HarmonizeStudioPortrait(
        [FromQuery] string? scope,
        [FromBody] HarmonizePortraitRequestDto request,
        CancellationToken cancellationToken)
    {
        string safeScope = string.IsNullOrWhiteSpace(scope) ? "photo-studio" : scope.Trim().Trim('/').Replace("..", "");
        var res = await _youtubePackageService.HarmonizePortraitAsync(safeScope, request, cancellationToken);
        return Ok(res);
    }

    [HttpPost("api/photo-studio/ai-composite")]
    [ProducesResponseType(typeof(AiCompositePortraitResultDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> AiCompositeStudio(
        [FromQuery] string? scope,
        [FromBody] AiCompositePortraitRequestDto request,
        CancellationToken cancellationToken)
    {
        string safeScope = string.IsNullOrWhiteSpace(scope) ? "photo-studio" : scope.Trim().Trim('/').Replace("..", "");
        var res = await _youtubePackageService.AiCompositePortraitAsync(safeScope, request, cancellationToken);
        return Ok(res);
    }

    [HttpGet("api/photo-studio/asset")]
    public async Task<IActionResult> StreamStudioAsset(
        [FromQuery] string key,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(key))
            return BadRequest("Varlık anahtarı (key) gereklidir.");

        string cleanKey = key.Trim().TrimStart('/');
        if (!cleanKey.StartsWith("assets/", StringComparison.OrdinalIgnoreCase) || cleanKey.Contains(".."))
            return Forbid();

        var stream = await _fileStorageService.DownloadFileAsync(cleanKey, cancellationToken);
        string contentType = cleanKey.EndsWith(".png", StringComparison.OrdinalIgnoreCase)
            ? "image/png"
            : (cleanKey.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) ? "image/webp" : "image/jpeg");

        Response.Headers["Cache-Control"] = "public, max-age=86400";
        return File(stream, contentType);
    }
}

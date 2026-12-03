using OtoEdit.Business.DTOs.YoutubePackage;

namespace OtoEdit.Business.Interfaces;

public interface IYoutubePackageService
{
    Task<YoutubePackageDto> GetYoutubePackageAsync(Guid projectId, CancellationToken cancellationToken = default);

    Task<YoutubeDescriptionDto> GenerateDescriptionAsync(
        Guid projectId,
        GenerateYoutubeDescriptionRequestDto request,
        CancellationToken cancellationToken = default);

    Task<YoutubeDescriptionDto> SaveDescriptionAsync(
        Guid projectId,
        SaveYoutubeDescriptionRequestDto request,
        CancellationToken cancellationToken = default);

    Task<ChannelYoutubePresetDto> GetChannelPresetAsync(CancellationToken cancellationToken = default);

    Task<ChannelYoutubePresetDto> UpdateChannelPresetAsync(
        ChannelYoutubePresetDto preset,
        CancellationToken cancellationToken = default);

    // AŞAMA 2: Katmanlı Yapay Zekâ Kapak Stüdyosu & BiRefNet-Portrait Poz Yakalayıcı
    Task<CoverConceptResultDto> GenerateCoverConceptAsync(
        Guid projectId,
        GenerateCoverConceptRequestDto request,
        CancellationToken cancellationToken = default);

    Task<CoverBackgroundResultDto> GenerateCoverBackgroundAsync(
        Guid projectId,
        GenerateCoverBackgroundRequestDto request,
        CancellationToken cancellationToken = default);

    Task<SpeakerCutoutResultDto> CutoutSpeakerAtTimestampAsync(
        Guid projectId,
        CutoutFrameRequestDto request,
        CancellationToken cancellationToken = default);

    Task<SpeakerCutoutResultDto> CutoutUploadedAssetAsync(
        Guid projectId,
        CutoutAssetRequestDto request,
        CancellationToken cancellationToken = default);

    Task<AutoBestPosesResultDto> AutoPickBestPosesAsync(
        Guid projectId,
        CancellationToken cancellationToken = default);

    Task<CoverDesignDto> SaveCoverDesignAsync(
        Guid projectId,
        CoverDesignDto coverDesign,
        CancellationToken cancellationToken = default);

    Task<SpeakerCutoutResultDto> CutoutUploadedAssetAsync(
        string scopeId,
        CutoutAssetRequestDto request,
        CancellationToken cancellationToken = default);

    Task<SpeakerCutoutResultDto> HarmonizePortraitAsync(
        string scopeId,
        HarmonizePortraitRequestDto request,
        CancellationToken cancellationToken = default);

    Task<AiCompositePortraitResultDto> AiCompositePortraitAsync(
        string scopeId,
        AiCompositePortraitRequestDto request,
        CancellationToken cancellationToken = default);

    Task<FreeformImageResultDto> GenerateFreeformImageAsync(
        GenerateFreeformImageRequestDto request,
        CancellationToken cancellationToken = default);
}

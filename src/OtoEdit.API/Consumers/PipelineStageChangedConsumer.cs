using MassTransit;
using Microsoft.AspNetCore.SignalR;
using OtoEdit.API.Hubs;
using OtoEdit.Business.Events;
using OtoEdit.Business.Services;
using OtoEdit.Data.Enums;

namespace OtoEdit.API.Consumers;

/// <summary>
/// Python Worker'dan gelen aşama ilerleme bildirimlerini dinler,
/// SignalR üzerinden canlı olarak istemciye iletir.
/// </summary>
public class PipelineStageChangedConsumer : IConsumer<PipelineStageChangedEvent>
{
    private readonly IHubContext<PipelineHub> _hubContext;
    private readonly ILogger<PipelineStageChangedConsumer> _logger;

    public PipelineStageChangedConsumer(
        IHubContext<PipelineHub> hubContext,
        ILogger<PipelineStageChangedConsumer> logger)
    {
        _hubContext = hubContext;
        _logger = logger;
    }

    public async Task Consume(ConsumeContext<PipelineStageChangedEvent> context)
    {
        var msg = context.Message;
        _logger.LogInformation("PipelineStageChanged: ProjectId={ProjectId}, Asama={Asama}, Yuzde={Yuzde}, Mesaj={Mesaj}",
            msg.ProjectId, msg.Asama, msg.Yuzde, msg.Mesaj);

        if (msg.Asama == PipelineAsamasi.Render)
        {
            RenderManager.UpdateLiveProgress(
                msg.VideoId,
                msg.Yuzde,
                msg.Mesaj,
                msg.KalanSaniye,
                msg.TamamlananAdim,
                msg.ToplamAdim);

            await _hubContext.Clients
                .Group($"project-{msg.ProjectId}")
                .SendAsync("RenderProgress", new
                {
                    renderJobId = msg.VideoId,
                    projectId = msg.ProjectId,
                    yuzde = msg.Yuzde,
                    mesaj = msg.Mesaj,
                    kalanSaniye = msg.KalanSaniye,
                    tamamlananAdim = msg.TamamlananAdim,
                    toplamAdim = msg.ToplamAdim
                }, context.CancellationToken);
            return;
        }

        await _hubContext.Clients
            .Group($"project-{msg.ProjectId}")
            .SendAsync("AnalysisProgress", new
            {
                projectId = msg.ProjectId,
                asama = msg.Asama.ToString(),
                yuzde = msg.Yuzde,
                mesaj = msg.Mesaj
            }, context.CancellationToken);
    }
}

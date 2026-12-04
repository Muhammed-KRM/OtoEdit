using System.Diagnostics;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using OtoEdit.Business.DTOs.Edl;
using OtoEdit.Business.Exceptions;
using OtoEdit.Business.Interfaces;
using OtoEdit.Data.Context;
using OtoEdit.Data.Entities;

namespace OtoEdit.Business.Services;

/// <summary>
/// Edit Decision List (EDL) iş mantığı implementasyonu.
/// </summary>
public class EdlManager : IEdlService
{
    private readonly AppDbContext _context;
    private readonly ICacheService _cacheService;
    private readonly ILogger<EdlManager> _logger;
    private readonly IFileStorageService? _fileStorageService;

    private const string CachePrefix = "edl:";
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    public EdlManager(
        AppDbContext context,
        ICacheService cacheService,
        ILogger<EdlManager> logger,
        IFileStorageService? fileStorageService = null)
    {
        _context = context;
        _cacheService = cacheService;
        _logger = logger;
        _fileStorageService = fileStorageService;
    }

    public async Task<EdlDto> GetEdlAsync(Guid projectId, CancellationToken cancellationToken = default)
    {
        var cacheKey = $"{CachePrefix}{projectId}";
        var cached = await _cacheService.GetAsync<EdlDto>(cacheKey, cancellationToken);
        if (cached != null)
        {
            return cached;
        }

        var edl = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        if (edl == null)
        {
            throw new NotFoundException("Projeye ait EDL bulunamadı", projectId);
        }

        // Eğer eski/şişkin EDL JSON'da (örn. > 950 KB) 17 basamaklı yüz binlerce audioPeaks float varsa kalıcı olarak sıkıştır
        if (edl.EdlJson.Length > 950_000 && TryCompactEdlJson(edl.EdlJson, out var compactedJson))
        {
            edl.EdlJson = compactedJson;
            await _context.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("Şişkin EDL JSON otomatik sıkıştırıldı: ProjectId={ProjectId}, YeniBoyut={Len} byte", projectId, compactedJson.Length);
        }

        using var doc = JsonDocument.Parse(edl.EdlJson);
        var rootElement = doc.RootElement.Clone();

        // Eğer EDL dokümanında transcript alanı yoksa veya boşsa, VideoTranscripts tablosundan otomatik besle
        var hasTranscript = rootElement.TryGetProperty("transcript", out var tProp) &&
                            tProp.ValueKind == JsonValueKind.Object &&
                            tProp.TryGetProperty("segments", out var segs) &&
                            segs.ValueKind == JsonValueKind.Array &&
                            segs.GetArrayLength() > 0;

        if (!hasTranscript)
        {
            var vt = await _context.VideoTranscripts
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.Video.ProjectId == projectId, cancellationToken);

            if (vt != null && !string.IsNullOrWhiteSpace(vt.ZamanDamgalari))
            {
                try
                {
                    var rootNode = JsonNode.Parse(edl.EdlJson)?.AsObject();
                    if (rootNode != null)
                    {
                        var transcriptNode = JsonNode.Parse(vt.ZamanDamgalari);
                        rootNode["transcript"] = transcriptNode;
                        using var enrichedDoc = JsonDocument.Parse(rootNode.ToJsonString(JsonOptions));
                        rootElement = enrichedDoc.RootElement.Clone();
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "VideoTranscripts verisi EDL ile birleştirilemedi: ProjectId={ProjectId}", projectId);
                }
            }
        }

        var dto = new EdlDto
        {
            ProjectId = edl.ProjectId,
            Versiyon = edl.Versiyon,
            Edl = rootElement,
            GuncellemeTarihi = edl.GuncellemeTarihi ?? edl.OlusturmaTarihi
        };

        await _cacheService.SetAsync(cacheKey, dto, TimeSpan.FromMinutes(2), cancellationToken);
        return dto;
    }

    public async Task<EdlPatchResponseDto> PatchEdlAsync(Guid projectId, JsonElement patch, CancellationToken cancellationToken = default)
    {
        var edl = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        if (edl == null)
        {
            throw new NotFoundException("Projeye ait EDL bulunamadı", projectId);
        }

        if (edl.EdlJson.Length > 650_000 && TryCompactEdlJson(edl.EdlJson, out var preCompacted))
        {
            edl.EdlJson = preCompacted;
        }

        // audioPeaks dizisi salt-okunur (statik) olduğundan JsonNode.Parse ve EdlSnapshots'a dahil etme (Zero-LOH Optimization)
        var jsonWithoutPeaks = StripAudioPeaksRaw(edl.EdlJson, out var rawAudioPeaksArray);

        // --- MEMENTO PATTERN: Mevcut durumu (audioPeaks hariç hafifletilmiş olarak) snapshot olarak kaydet ---
        await SaveSnapshotAsync(projectId, edl, "EDL Patch Öncesi", "system", cancellationToken, jsonWithoutPeaks);

        // Mevcut EDL JSON'u (audioPeaks olmadan) JsonNode olarak parse et
        var rootNode = JsonNode.Parse(jsonWithoutPeaks) as JsonObject ?? new JsonObject();

        // Gelen patch alanlarını akıllıca merge et (cuts, overlays, settings vb.)
        using var patchDoc = JsonDocument.Parse(patch.GetRawText());
        foreach (var property in patchDoc.RootElement.EnumerateObject())
        {
            var propName = property.Name;
            var patchValueNode = JsonNode.Parse(property.Value.GetRawText());

            var isCollectionProp = propName.Equals("cuts", StringComparison.OrdinalIgnoreCase) ||
                                   propName.Equals("overlays", StringComparison.OrdinalIgnoreCase) ||
                                   propName.Equals("suggestions", StringComparison.OrdinalIgnoreCase) ||
                                   propName.Equals("transitions", StringComparison.OrdinalIgnoreCase) ||
                                   propName.Equals("sfxClips", StringComparison.OrdinalIgnoreCase);

            if (isCollectionProp && patchValueNode is JsonArray patchArray)
            {
                // Case-insensitive olarak mevcut diziyi bul veya oluştur
                var matchingEntry = rootNode.FirstOrDefault(kvp => kvp.Key.Equals(propName, StringComparison.OrdinalIgnoreCase));
                var targetArray = matchingEntry.Value as JsonArray;
                if (targetArray == null)
                {
                    targetArray = new JsonArray();
                    rootNode[matchingEntry.Key ?? propName] = targetArray;
                }

                foreach (var item in patchArray)
                {
                    if (item is JsonObject objItem)
                    {
                        var idKvp = objItem.FirstOrDefault(kvp => kvp.Key.Equals("id", StringComparison.OrdinalIgnoreCase));
                        var itemId = idKvp.Value?.GetValue<string>();
                        var actionKvp = objItem.FirstOrDefault(kvp => kvp.Key.Equals("action", StringComparison.OrdinalIgnoreCase));
                        var isRemove = actionKvp.Value?.GetValue<string>() == "remove";

                        if (!string.IsNullOrEmpty(itemId))
                        {
                            int existingIndex = -1;
                            for (int i = 0; i < targetArray.Count; i++)
                            {
                                if (targetArray[i] is JsonObject existingObj)
                                {
                                    var existingIdKvp = existingObj.FirstOrDefault(kvp => kvp.Key.Equals("id", StringComparison.OrdinalIgnoreCase));
                                    if (existingIdKvp.Value?.GetValue<string>() == itemId)
                                    {
                                        existingIndex = i;
                                        break;
                                    }
                                }
                            }

                            if (isRemove)
                            {
                                if (existingIndex >= 0)
                                    targetArray.RemoveAt(existingIndex);
                            }
                            else
                            {
                                if (existingIndex >= 0)
                                {
                                    if (targetArray[existingIndex] is JsonObject existingItemObj)
                                    {
                                        foreach (var kvp in objItem)
                                        {
                                            if (!kvp.Key.Equals("action", StringComparison.OrdinalIgnoreCase))
                                            {
                                                var existingProp = existingItemObj.FirstOrDefault(p => p.Key.Equals(kvp.Key, StringComparison.OrdinalIgnoreCase));
                                                if (existingProp.Key != null && existingProp.Key != kvp.Key)
                                                {
                                                    existingItemObj.Remove(existingProp.Key);
                                                }
                                                existingItemObj[kvp.Key] = kvp.Value?.DeepClone();
                                            }
                                        }
                                    }
                                    else
                                    {
                                        targetArray[existingIndex] = objItem.DeepClone();
                                    }
                                }
                                else
                                {
                                    targetArray.Add(objItem.DeepClone());
                                }
                            }
                        }
                        else
                        {
                            targetArray.Add(objItem.DeepClone());
                        }
                    }
                }
            }
            else if ((propName.Equals("settings", StringComparison.OrdinalIgnoreCase) ||
                      propName.Equals("youtubePackage", StringComparison.OrdinalIgnoreCase) ||
                      propName.Equals("youtube_package", StringComparison.OrdinalIgnoreCase)) &&
                     patchValueNode is JsonObject patchSubObj &&
                     rootNode[propName] is JsonObject targetSubObj)
            {
                foreach (var settingProp in patchSubObj)
                {
                    targetSubObj[settingProp.Key] = settingProp.Value?.DeepClone();
                }
            }
            else
            {
                rootNode[propName] = patchValueNode;
            }
        }

        var updatedWithoutPeaks = rootNode.ToJsonString(JsonOptions);
        edl.EdlJson = ReattachAudioPeaksRaw(updatedWithoutPeaks, rawAudioPeaksArray);
        edl.Versiyon += 1;
        edl.GuncellemeTarihi = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);
        await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);

        _logger.LogInformation("EDL patch uygulandı: ProjectId={ProjectId}, YeniVersiyon={Versiyon}", projectId, edl.Versiyon);

        return new EdlPatchResponseDto
        {
            ProjectId = projectId,
            Versiyon = edl.Versiyon,
            Mesaj = "EDL başarıyla güncellendi"
        };
    }

    public async Task<EdlDto> UndoAsync(Guid projectId, CancellationToken cancellationToken = default)
    {
        var edl = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        if (edl == null)
            throw new NotFoundException("Projeye ait EDL bulunamadı", projectId);

        // En son 'system' kaynaklı snapshot'ı bul (bu bizim döneceğimiz önceki state)
        var lastSystemSnapshot = await _context.EdlSnapshots
            .Where(s => s.ProjectId == projectId && s.Kaynak == "system")
            .OrderByDescending(s => s.OlusturmaTarihi)
            .ThenByDescending(s => s.Versiyon)
            .FirstOrDefaultAsync(cancellationToken);

        if (lastSystemSnapshot == null)
            throw new InvalidOperationException("Geri alınacak bir işlem bulunamadı.");

        var currentWithoutPeaks = StripAudioPeaksRaw(edl.EdlJson, out var currentRawPeaks);

        // Mevcut durumu Redo (system_undo) olarak kaydet (audioPeaks hariç)
        var redoSnapshot = new EdlSnapshot
        {
            ProjectId = projectId,
            Versiyon = edl.Versiyon,
            EdlJson = currentWithoutPeaks,
            Aciklama = "Undo Öncesi (Redo için)",
            Kaynak = "system_undo"
        };
        _context.EdlSnapshots.Add(redoSnapshot);

        // EDL'i önceki state'e geri döndür ve mevcut audioPeaks'i koru
        var restoredWithoutPeaks = StripAudioPeaksRaw(lastSystemSnapshot.EdlJson, out var snapshotPeaks);
        edl.EdlJson = ReattachAudioPeaksRaw(restoredWithoutPeaks, currentRawPeaks ?? snapshotPeaks);
        edl.Versiyon += 1; // Frontend'in değişikliği algılaması için arttırıyoruz
        edl.GuncellemeTarihi = DateTime.UtcNow;

        // Kullanılan snapshot'ı 'system' stack'inden çıkar
        _context.EdlSnapshots.Remove(lastSystemSnapshot);

        await _context.SaveChangesAsync(cancellationToken);
        await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);

        using var doc = JsonDocument.Parse(edl.EdlJson);
        return new EdlDto
        {
            ProjectId = edl.ProjectId,
            Versiyon = edl.Versiyon,
            Edl = doc.RootElement.Clone(),
            GuncellemeTarihi = edl.GuncellemeTarihi.Value
        };
    }

    public async Task<EdlDto> RedoAsync(Guid projectId, CancellationToken cancellationToken = default)
    {
        var edl = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        if (edl == null)
            throw new NotFoundException("Projeye ait EDL bulunamadı", projectId);

        // En son 'system_undo' kaynaklı snapshot'ı bul
        var redoSnapshot = await _context.EdlSnapshots
            .Where(s => s.ProjectId == projectId && s.Kaynak == "system_undo")
            .OrderByDescending(s => s.OlusturmaTarihi)
            .ThenByDescending(s => s.Versiyon)
            .FirstOrDefaultAsync(cancellationToken);

        if (redoSnapshot == null)
            throw new InvalidOperationException("İleri alınacak bir işlem bulunamadı.");

        var currentWithoutPeaks = StripAudioPeaksRaw(edl.EdlJson, out var currentRawPeaks);

        // Mevcut durumu 'system' stack'ine geri ekle (Undo için, audioPeaks hariç)
        var undoSnapshot = new EdlSnapshot
        {
            ProjectId = projectId,
            Versiyon = edl.Versiyon,
            EdlJson = currentWithoutPeaks,
            Aciklama = "Redo Öncesi (Undo için)",
            Kaynak = "system"
        };
        _context.EdlSnapshots.Add(undoSnapshot);

        // EDL'i ileri state'e döndür ve mevcut audioPeaks'i koru
        var restoredWithoutPeaks = StripAudioPeaksRaw(redoSnapshot.EdlJson, out var snapshotPeaks);
        edl.EdlJson = ReattachAudioPeaksRaw(restoredWithoutPeaks, currentRawPeaks ?? snapshotPeaks);
        edl.Versiyon += 1;
        edl.GuncellemeTarihi = DateTime.UtcNow;

        // Kullanılan redo snapshot'ını sil
        _context.EdlSnapshots.Remove(redoSnapshot);

        await _context.SaveChangesAsync(cancellationToken);
        await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);

        using var doc = JsonDocument.Parse(edl.EdlJson);
        return new EdlDto
        {
            ProjectId = edl.ProjectId,
            Versiyon = edl.Versiyon,
            Edl = doc.RootElement.Clone(),
            GuncellemeTarihi = edl.GuncellemeTarihi.Value
        };
    }

    private async Task SaveSnapshotAsync(
        Guid projectId,
        EditDecisionList edl,
        string aciklama,
        string kaynak,
        CancellationToken cancellationToken,
        string? preStrippedJson = null)
    {
        // Normal bir işlem yapılıyorsa (kaynak == system), ileri alma (redo) geçmişini temizle
        if (kaynak == "system")
        {
            var redoSnapshots = await _context.EdlSnapshots
                .Where(s => s.ProjectId == projectId && s.Kaynak == "system_undo")
                .ToListAsync(cancellationToken);
            _context.EdlSnapshots.RemoveRange(redoSnapshots);
        }

        var snapshotJson = preStrippedJson ?? StripAudioPeaksRaw(edl.EdlJson, out _);

        var snapshot = new EdlSnapshot
        {
            ProjectId = projectId,
            Versiyon = edl.Versiyon,
            EdlJson = snapshotJson,
            Aciklama = aciklama,
            Kaynak = kaynak
        };
        
        _context.EdlSnapshots.Add(snapshot);
        
        // Snapshot limitini koru (Örn: Son 50)
        var snapshotCount = await _context.EdlSnapshots.CountAsync(s => s.ProjectId == projectId, cancellationToken);
        if (snapshotCount >= 50)
        {
            var oldestSnapshots = await _context.EdlSnapshots
                .Where(s => s.ProjectId == projectId)
                .OrderBy(s => s.OlusturmaTarihi)
                .Take(snapshotCount - 49) // 1 tane de yeni ekleneceği için 49
                .ToListAsync(cancellationToken);
                
            _context.EdlSnapshots.RemoveRange(oldestSnapshots);
        }
    }

    public async Task<EditDecisionList> CreateOrUpdateAsync(Guid projectId, JsonDocument edlJson, CancellationToken cancellationToken = default)
    {
        var existing = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        var jsonString = edlJson.RootElement.GetRawText();
        if (jsonString.Length > 650_000 && TryCompactEdlJson(jsonString, out var compactedNewJson))
        {
            jsonString = compactedNewJson;
        }

        if (existing != null)
        {
            await SaveSnapshotAsync(projectId, existing, "CreateOrUpdate Öncesi", "system", cancellationToken);
            
            existing.EdlJson = jsonString;
            existing.Versiyon += 1;
            existing.GuncellemeTarihi = DateTime.UtcNow;
            await _context.SaveChangesAsync(cancellationToken);
            await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);
            await _cacheService.RemoveAsync($"project:{projectId}", cancellationToken);
            return existing;
        }

        var newEdl = new EditDecisionList
        {
            ProjectId = projectId,
            EdlJson = jsonString,
            Versiyon = 1,
            OlusturmaTarihi = DateTime.UtcNow
        };

        _context.EditDecisionLists.Add(newEdl);
        await _context.SaveChangesAsync(cancellationToken);
        await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);
        await _cacheService.RemoveAsync($"project:{projectId}", cancellationToken);

        return newEdl;
    }

    public async Task<IReadOnlyList<double>> EnsureHighResolutionWaveformAsync(Guid projectId, CancellationToken cancellationToken = default)
    {
        var edl = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        if (edl == null)
        {
            throw new NotFoundException("Projeye ait EDL bulunamadı", projectId);
        }

        double duration = 0;
        var existingPeaks = new List<double>();

        using (var doc = JsonDocument.Parse(edl.EdlJson))
        {
            if (doc.RootElement.TryGetProperty("duration", out var dProp) && dProp.TryGetDouble(out var dVal))
            {
                duration = dVal;
            }
            if (doc.RootElement.TryGetProperty("audioPeaks", out var pProp) && pProp.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in pProp.EnumerateArray())
                {
                    if (item.TryGetDouble(out var val))
                    {
                        existingPeaks.Add(val);
                    }
                }
            }
        }

        // Eğer zaten yüksek çözünürlüklü dalga formu varsa (saniyede >= 10 örnek veya >= 24.000 nokta) doğrudan dön
        int minExpectedHighRes = Math.Min(24000, Math.Max(2000, (int)Math.Round(Math.Max(10.0, duration) * 10.0)));
        if (existingPeaks.Count >= minExpectedHighRes || _fileStorageService == null)
        {
            return existingPeaks;
        }

        var video = await _context.Videos
            .AsNoTracking()
            .FirstOrDefaultAsync(v => v.ProjectId == projectId, cancellationToken);

        if (video == null || string.IsNullOrWhiteSpace(video.DosyaYolu))
        {
            return existingPeaks;
        }

        var objectKey = !string.IsNullOrWhiteSpace(video.TemizSesYolu) ? video.TemizSesYolu : video.DosyaYolu;
        var presignedUrl = await _fileStorageService.GetPresignedUrlAsync(objectKey, TimeSpan.FromHours(2), cancellationToken);

        _logger.LogInformation("Eski/Düşük çözünürlüklü dalga formu tespit edildi ({ExistingCount} nokta). Yüksek çözünürlüklü (Zero-Drift dBFS) dalga formu üretiliyor: ProjectId={ProjectId}", existingPeaks.Count, projectId);

        var highResPeaks = await ExtractPerceptualWaveformFromUrlAsync(presignedUrl, duration, cancellationToken);
        if (highResPeaks.Count == 0 && presignedUrl.Contains("://minio:"))
        {
            var localUrl = presignedUrl.Replace("://minio:", "://localhost:");
            highResPeaks = await ExtractPerceptualWaveformFromUrlAsync(localUrl, duration, cancellationToken);
        }

        if (highResPeaks.Count == 0)
        {
            return existingPeaks;
        }

        // EDL JSON içerisindeki audioPeaks dizisini kalıcı olarak güncelle
        var rootNode = JsonNode.Parse(edl.EdlJson) as JsonObject ?? new JsonObject();
        var peaksJsonArray = new JsonArray();
        foreach (var p in highResPeaks)
        {
            peaksJsonArray.Add(p);
        }
        rootNode["audioPeaks"] = peaksJsonArray;

        edl.EdlJson = rootNode.ToJsonString(JsonOptions);
        edl.GuncellemeTarihi = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);
        await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);

        _logger.LogInformation("Yüksek çözünürlüklü dalga formu başarıyla üretildi ve EDL'ye kaydedildi: ProjectId={ProjectId}, YeniNoktaSayisi={Count}", projectId, highResPeaks.Count);
        return highResPeaks;
    }

    private async Task<List<double>> ExtractPerceptualWaveformFromUrlAsync(string mediaUrl, double fallbackDuration, CancellationToken cancellationToken)
    {
        try
        {
            const int sampleRate = 8000;
            const int hopSamples = 80; // 10ms window at 8kHz = 100 Hz

            var psi = new ProcessStartInfo
            {
                FileName = "ffmpeg",
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };
            psi.ArgumentList.Add("-v");
            psi.ArgumentList.Add("error");
            psi.ArgumentList.Add("-i");
            psi.ArgumentList.Add(mediaUrl);
            psi.ArgumentList.Add("-vn");
            psi.ArgumentList.Add("-acodec");
            psi.ArgumentList.Add("pcm_s16le");
            psi.ArgumentList.Add("-ar");
            psi.ArgumentList.Add(sampleRate.ToString());
            psi.ArgumentList.Add("-ac");
            psi.ArgumentList.Add("1");
            psi.ArgumentList.Add("-f");
            psi.ArgumentList.Add("s16le");
            psi.ArgumentList.Add("-");

            using var proc = Process.Start(psi);
            if (proc == null) return new List<double>();

            var hybridWindows = new List<float>(60000);
            var buffer = new byte[hopSamples * 2 * 250]; // 250 windows per read chunk
            int leftoverBytes = 0;
            var windowBuf = new byte[hopSamples * 2];

            var baseStream = proc.StandardOutput.BaseStream;
            while (true)
            {
                int bytesRead = await baseStream.ReadAsync(buffer.AsMemory(leftoverBytes, buffer.Length - leftoverBytes), cancellationToken);
                if (bytesRead <= 0) break;

                int totalBytes = leftoverBytes + bytesRead;
                int fullWindows = totalBytes / (hopSamples * 2);
                int consumedBytes = fullWindows * hopSamples * 2;

                for (int w = 0; w < fullWindows; w++)
                {
                    int offset = w * hopSamples * 2;
                    float maxPeak = 0f;
                    double sumSq = 0.0;
                    for (int s = 0; s < hopSamples; s++)
                    {
                        short sample = BitConverter.ToInt16(buffer, offset + s * 2);
                        float absVal = Math.Abs(sample / 32768f);
                        if (absVal > maxPeak) maxPeak = absVal;
                        sumSq += absVal * absVal;
                    }
                    float rms = (float)Math.Sqrt(sumSq / hopSamples);
                    hybridWindows.Add(0.65f * maxPeak + 0.35f * rms);
                }

                leftoverBytes = totalBytes - consumedBytes;
                if (leftoverBytes > 0)
                {
                    Buffer.BlockCopy(buffer, consumedBytes, buffer, 0, leftoverBytes);
                }
            }

            await proc.WaitForExitAsync(cancellationToken);

            int numWindows = hybridWindows.Count;
            if (numWindows == 0) return new List<double>();

            double decodedDuration = numWindows * 0.010;
            if (fallbackDuration > 10.0 && decodedDuration < fallbackDuration * 0.92)
            {
                _logger.LogWarning(
                    "FFmpeg dalga formu okuması erken kesildi ({Decoded:F1}s / {Expected:F1}s); senkron kaymasını önlemek için kısmi veri reddedildi.",
                    decodedDuration,
                    fallbackDuration);
                return new List<double>();
            }
            double duration = fallbackDuration > 1.0 ? fallbackDuration : Math.Max(1.0, decodedDuration);

            int peaksPerSec = duration <= 600.0 ? 40 : (duration <= 1800.0 ? 20 : 10);
            int targetPeaks = Math.Clamp((int)Math.Round(duration * peaksPerSec), 500, 60000);

            var rawPeaks = new float[targetPeaks];
            for (int i = 0; i < targetPeaks; i++)
            {
                int sIdx = (int)Math.Floor((double)i * numWindows / targetPeaks);
                int eIdx = (int)Math.Floor((double)(i + 1) * numWindows / targetPeaks);
                sIdx = Math.Clamp(sIdx, 0, numWindows - 1);
                eIdx = Math.Clamp(Math.Max(sIdx + 1, eIdx), 1, numWindows);

                float maxVal = 0f;
                for (int k = sIdx; k < eIdx; k++)
                {
                    if (hybridWindows[k] > maxVal) maxVal = hybridWindows[k];
                }
                rawPeaks[i] = maxVal;
            }

            // Akustik Gürültü Tabanı (15. Persentil) ve 99.2 Persentil Algısal dBFS Ölçekleme
            var sortedAll = (float[])rawPeaks.Clone();
            Array.Sort(sortedAll);
            float noiseFloor = sortedAll[(int)Math.Clamp(sortedAll.Length * 0.15, 0, sortedAll.Length - 1)];
            float gate = Math.Clamp(noiseFloor * 2.2f, 0.0012f, 0.0080f);

            var activeList = new List<float>(rawPeaks.Length);
            foreach (var v in rawPeaks)
            {
                if (v > gate) activeList.Add(v);
            }

            float refCeiling;
            if (activeList.Count > 10)
            {
                activeList.Sort();
                refCeiling = activeList[(int)Math.Clamp(activeList.Count * 0.992, 0, activeList.Count - 1)];
            }
            else
            {
                refCeiling = sortedAll[^1];
            }

            float denom = Math.Max(1e-5f, refCeiling - gate);
            var result = new List<double>(targetPeaks);
            for (int i = 0; i < targetPeaks; i++)
            {
                float v = rawPeaks[i];
                if (v <= gate)
                {
                    result.Add(0.0);
                }
                else
                {
                    double norm = Math.Clamp((v - gate) / denom, 0.0, 1.0);
                    double perceptual = Math.Pow(norm, 0.52);
                    result.Add(Math.Round(perceptual, 3));
                }
            }

            return result;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "FFmpeg ile yüksek çözünürlüklü dalga formu çıkarılamadı: {Url}", mediaUrl);
            return new List<double>();
        }
    }

    /// <summary>
    /// JsonNode.Parse öncesinde devasa audioPeaks dizisini raw string seviyesinde ayırır;
    /// böylece 168.000+ adet JsonNode heap allocation ve EdlSnapshots tablosunda 2 MB kopya oluşması engellenir.
    /// </summary>
    private static string StripAudioPeaksRaw(string edlJson, out string? audioPeaksRawArray)
    {
        audioPeaksRawArray = null;
        if (string.IsNullOrEmpty(edlJson)) return edlJson;

        int keyIdx = edlJson.IndexOf("\"audioPeaks\"", StringComparison.Ordinal);
        if (keyIdx < 0) return edlJson;

        int bracketStart = edlJson.IndexOf('[', keyIdx + 12);
        if (bracketStart < 0) return edlJson;

        int bracketEnd = edlJson.IndexOf(']', bracketStart + 1);
        if (bracketEnd < 0) return edlJson;

        audioPeaksRawArray = edlJson.Substring(bracketStart, bracketEnd - bracketStart + 1);
        return string.Concat(edlJson.AsSpan(0, bracketStart), "[]", edlJson.AsSpan(bracketEnd + 1));
    }

    private static string ReattachAudioPeaksRaw(string strippedEdlJson, string? audioPeaksRawArray)
    {
        if (string.IsNullOrEmpty(audioPeaksRawArray) || audioPeaksRawArray == "[]")
            return strippedEdlJson;

        int keyIdx = strippedEdlJson.IndexOf("\"audioPeaks\":[]", StringComparison.Ordinal);
        if (keyIdx >= 0)
        {
            return string.Concat(
                strippedEdlJson.AsSpan(0, keyIdx + 13),
                audioPeaksRawArray,
                strippedEdlJson.AsSpan(keyIdx + 15)
            );
        }

        int keyIdx2 = strippedEdlJson.IndexOf("\"audioPeaks\"", StringComparison.Ordinal);
        if (keyIdx2 >= 0)
        {
            int bStart = strippedEdlJson.IndexOf('[', keyIdx2 + 12);
            int bEnd = bStart >= 0 ? strippedEdlJson.IndexOf(']', bStart + 1) : -1;
            if (bStart >= 0 && bEnd >= bStart)
            {
                return string.Concat(
                    strippedEdlJson.AsSpan(0, bStart),
                    audioPeaksRawArray,
                    strippedEdlJson.AsSpan(bEnd + 1)
                );
            }
        }

        if (strippedEdlJson.EndsWith('}'))
        {
            return string.Concat(
                strippedEdlJson.AsSpan(0, strippedEdlJson.Length - 1),
                ",\"audioPeaks\":",
                audioPeaksRawArray,
                "}"
            );
        }

        return strippedEdlJson;
    }

    /// <summary>
    /// 850 KB üzeri şişmiş EDL JSON kayıtlarındaki 18 basamaklı ve 168.000+ elemanlı audioPeaks dizisini
    /// maksimum 24.000 nokta ve 3 ondalık basamağa indirgeyerek boyutu ~2.0 MB'tan ~110 KB'a düşürür.
    /// </summary>
    private static bool TryCompactEdlJson(string edlJson, out string compactedJson)
    {
        compactedJson = edlJson;
        if (string.IsNullOrEmpty(edlJson) || edlJson.Length < 450_000)
            return false;

        int keyIdx = edlJson.IndexOf("\"audioPeaks\"", StringComparison.Ordinal);
        if (keyIdx < 0) return false;

        int bracketStart = edlJson.IndexOf('[', keyIdx + 12);
        if (bracketStart < 0) return false;

        int bracketEnd = edlJson.IndexOf(']', bracketStart + 1);
        if (bracketEnd < 0) return false;

        int arrayLen = bracketEnd - bracketStart + 1;
        if (arrayLen < 220_000) return false;

        try
        {
            var rawSlice = edlJson.Substring(bracketStart, arrayLen);
            var peaks = JsonSerializer.Deserialize<double[]>(rawSlice);
            if (peaks == null || peaks.Length == 0) return false;

            const int maxPeaks = 60000;
            double[] target;
            if (peaks.Length > maxPeaks)
            {
                target = new double[maxPeaks];
                for (int i = 0; i < maxPeaks; i++)
                {
                    int s = (int)((long)i * peaks.Length / maxPeaks);
                    int e = (int)((long)(i + 1) * peaks.Length / maxPeaks);
                    if (e <= s) e = s + 1;
                    double maxV = 0;
                    for (int k = s; k < e && k < peaks.Length; k++)
                    {
                        if (peaks[k] > maxV) maxV = peaks[k];
                    }
                    target[i] = Math.Round(maxV, 3);
                }
            }
            else
            {
                target = new double[peaks.Length];
                for (int i = 0; i < peaks.Length; i++)
                {
                    target[i] = Math.Round(peaks[i], 3);
                }
            }

            var compactArrayJson = JsonSerializer.Serialize(target);
            compactedJson = string.Concat(
                edlJson.AsSpan(0, bracketStart),
                compactArrayJson,
                edlJson.AsSpan(bracketEnd + 1)
            );
            return compactedJson.Length < edlJson.Length;
        }
        catch
        {
            return false;
        }
    }

    public async Task<EdlDto> ApproveScenarioAsync(Guid projectId, CancellationToken cancellationToken = default)
    {
        var edl = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        if (edl == null)
        {
            throw new NotFoundException("Projeye ait EDL bulunamadı", projectId);
        }

        await SaveSnapshotAsync(projectId, edl, "Senaryo Tekrar Uygulandı ve Senkronize Edildi", "scenario_reapply", cancellationToken);

        var rootNode = JsonNode.Parse(edl.EdlJson) as JsonObject ?? new JsonObject();
        int syncedCount = SyncOverlaysWithMasterScript(rootNode, autoEnrichSparseScenes: true);

        if (rootNode["masterScript"] is JsonObject msObj)
        {
            msObj["is_approved"] = true;
            msObj["requires_user_approval"] = false;
            msObj["approval_status"] = "user_approved";
            msObj["last_critic_message"] = $"Kurgu senaryosu doğrulandı ve timeline'a uygulandı ({syncedCount} senaryo öğesi aktif).";
        }

        edl.EdlJson = rootNode.ToJsonString(JsonOptions);
        edl.Versiyon += 1;
        edl.GuncellemeTarihi = DateTime.UtcNow;

        var project = await _context.Projects.FirstOrDefaultAsync(p => p.Id == projectId, cancellationToken);
        if (project != null && project.Durum == OtoEdit.Data.Enums.ProjectDurumu.SenaryoOnayiBekliyor)
        {
            project.Durum = OtoEdit.Data.Enums.ProjectDurumu.AnalizTamamlandi;
            project.GuncellemeTarihi = DateTime.UtcNow;
        }

        await _context.SaveChangesAsync(cancellationToken);
        await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);
        await _cacheService.RemoveAsync($"project:{projectId}", cancellationToken);

        return await GetEdlAsync(projectId, cancellationToken);
    }

    public async Task<EdlDto> ReviseScenarioAsync(Guid projectId, string userFeedback, CancellationToken cancellationToken = default)
    {
        var edl = await _context.EditDecisionLists
            .FirstOrDefaultAsync(e => e.ProjectId == projectId, cancellationToken);

        if (edl == null)
        {
            throw new NotFoundException("Projeye ait EDL bulunamadı", projectId);
        }

        await SaveSnapshotAsync(projectId, edl, $"Senaryo Revizyonu: {userFeedback}", "user_scenario_revision", cancellationToken);

        var rootNode = JsonNode.Parse(edl.EdlJson) as JsonObject ?? new JsonObject();
        var msObj = rootNode["masterScript"] as JsonObject ?? new JsonObject();
        var scenesArr = msObj["scenes"] as JsonArray ?? new JsonArray();

        var feedbackTrimmed = (userFeedback ?? string.Empty).Trim();
        var feedbackLower = feedbackTrimmed.ToLowerInvariant();
        int changesCount = 0;
        var changeDescriptions = new List<string>();

        // 1. Hedef sahne numarasını çöz (örn: "7. sahne", "sahne 7", "2. parçaya", "8. kısma")
        int? explicitSceneId = null;
        var scMatch = System.Text.RegularExpressions.Regex.Match(feedbackLower, @"(?:sahne|parça|kısım|bölüm)\s*#?(\d+)|(\d+)\s*\.?\s*(?:sahne|parça|kısım|bölüm)");
        if (scMatch.Success)
        {
            var numStr = !string.IsNullOrEmpty(scMatch.Groups[1].Value) ? scMatch.Groups[1].Value : scMatch.Groups[2].Value;
            if (int.TryParse(numStr, out int parsedSc))
            {
                explicitSceneId = Math.Max(1, parsedSc);
            }
        }

        // 2. Boş/Eksik Sahne Zenginleştirme Komutu ("zenginleştir", "doldur", "onar", "eksikleri tamamla", "yeniden kurgula")
        if (feedbackLower.Contains("zenginleştir") || feedbackLower.Contains("doldur") || feedbackLower.Contains("onar") || feedbackLower.Contains("eksik") || feedbackLower.Contains("yeniden kurgula"))
        {
            foreach (var scNode in scenesArr)
            {
                if (scNode is not JsonObject scObj) continue;
                int scId = scObj["scene_id"]?.GetValue<int>() ?? 0;
                if (explicitSceneId.HasValue && scId != explicitSceneId.Value) continue;

                var itemsArr = scObj["items"] as JsonArray ?? new JsonArray();
                if (!explicitSceneId.HasValue && itemsArr.Count > 1) continue;

                int added = EnrichSceneFromTranscript(scObj, rootNode, forceEnrich: explicitSceneId.HasValue);
                if (added > 0)
                {
                    changesCount += added;
                    changeDescriptions.Add($"Sahne #{scId} konuşma metnine göre {added} kavramsal başlıkla zenginleştirildi");
                }
            }
        }

        // 3. Kaldırma / Silme Komutları ("... kaldır", "... sil", "... çıkar")
        if (feedbackLower.Contains("kaldır") || feedbackLower.Contains("sil") || feedbackLower.Contains("çıkar"))
        {
            var quotedRemove = System.Text.RegularExpressions.Regex.Match(feedbackTrimmed, @"['""“”‘’]([^'""“”‘’]{2,60})['""“”‘’]");
            string targetPhrase = quotedRemove.Success ? quotedRemove.Groups[1].Value.ToLowerInvariant().Trim() : feedbackLower;

            foreach (var scNode in scenesArr)
            {
                if (scNode is not JsonObject scObj || scObj["items"] is not JsonArray itemsArr) continue;
                int scId = scObj["scene_id"]?.GetValue<int>() ?? 0;
                if (explicitSceneId.HasValue && scId != explicitSceneId.Value) continue;

                for (int i = itemsArr.Count - 1; i >= 0; i--)
                {
                    var itObj = itemsArr[i] as JsonObject;
                    var primary = itObj?["text_primary"]?.GetValue<string>() ?? "";
                    var primaryLow = primary.ToLowerInvariant();
                    var itemIdLow = (itObj?["item_id"]?.GetValue<string>() ?? "").ToLowerInvariant();
                    if ((!string.IsNullOrEmpty(primaryLow) && (targetPhrase.Contains(primaryLow) || primaryLow.Contains(targetPhrase))) ||
                        (!string.IsNullOrEmpty(itemIdLow) && feedbackLower.Contains(itemIdLow)))
                    {
                        itemsArr.RemoveAt(i);
                        scObj["status"] = "revised";
                        changesCount++;
                        changeDescriptions.Add($"Sahne #{scId} içindeki '{primary}' kaldırıldı");
                    }
                }
            }
        }

        // 4. Değiştirme / Güncelleme Komutları ("'X' başlığını 'Y' yap", "'X' yerine 'Y' yaz")
        var quotes = System.Text.RegularExpressions.Regex.Matches(feedbackTrimmed, @"['""“”‘’]([^'""“”‘’]{2,60})['""“”‘’]");
        if (quotes.Count >= 2 && (feedbackLower.Contains("değiştir") || feedbackLower.Contains("yap") || feedbackLower.Contains("yerine") || feedbackLower.Contains("düzelt") || feedbackLower.Contains("güncelle")))
        {
            string oldTextLow = quotes[0].Groups[1].Value.Trim().ToLowerInvariant();
            string newTextUp = quotes[1].Groups[1].Value.Trim().ToUpperInvariant();

            foreach (var scNode in scenesArr)
            {
                if (scNode is not JsonObject scObj || scObj["items"] is not JsonArray itemsArr) continue;
                int scId = scObj["scene_id"]?.GetValue<int>() ?? 0;
                if (explicitSceneId.HasValue && scId != explicitSceneId.Value) continue;

                foreach (var itNode in itemsArr)
                {
                    if (itNode is not JsonObject itObj) continue;
                    var curPrimary = itObj["text_primary"]?.GetValue<string>() ?? "";
                    if (curPrimary.ToLowerInvariant().Contains(oldTextLow) || oldTextLow.Contains(curPrimary.ToLowerInvariant()))
                    {
                        itObj["text_primary"] = newTextUp;
                        scObj["status"] = "revised";
                        changesCount++;
                        changeDescriptions.Add($"Sahne #{scId}: '{curPrimary}' -> '{newTextUp}' olarak değiştirildi");
                        break;
                    }
                }
            }
        }
        // 5. Ekleme Komutları ("... ekle", "... koy", "... yaz")
        else if (feedbackLower.Contains("ekle") || feedbackLower.Contains("koy") || feedbackLower.Contains("yaz"))
        {
            var textsToAdd = new List<string>();
            if (quotes.Count > 0)
            {
                foreach (System.Text.RegularExpressions.Match qm in quotes)
                {
                    var val = qm.Groups[1].Value.Trim().ToUpperInvariant();
                    if (val.Length >= 2) textsToAdd.Add(val);
                }
            }
            else
            {
                var cleaned = System.Text.RegularExpressions.Regex.Replace(
                    feedbackTrimmed,
                    @"\b(\d+\.?\s*(?:sahneye|parçaya|kısma|bölüme|sahne|parça|kısım|bölüm)|sahne\s*#?\d+|ekle|koy|yaz|başlığı|başlığını|kartı|kartını|yazısı|yazısını|lütfen|şuraya|buraya|kısmına)\b",
                    "",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase).Trim(' ', '.', ',', '!', '?', ':', ';', '-');
                if (cleaned.Length >= 2)
                {
                    textsToAdd.Add(cleaned.Length > 42 ? cleaned[..42].ToUpperInvariant() : cleaned.ToUpperInvariant());
                }
            }

            int targetSceneId = explicitSceneId ?? 1;
            JsonObject? targetScene = null;
            foreach (var scNode in scenesArr)
            {
                if (scNode is JsonObject s && s["scene_id"]?.GetValue<int>() == targetSceneId)
                {
                    targetScene = s;
                    break;
                }
            }
            targetScene ??= scenesArr.Count > 0 ? scenesArr[0] as JsonObject : null;

            if (targetScene != null)
            {
                int actualSceneId = targetScene["scene_id"]?.GetValue<int>() ?? targetSceneId;
                double scStart = targetScene["start_sec"]?.GetValue<double>() ?? 2.0;
                double scEnd = targetScene["end_sec"]?.GetValue<double>() ?? (scStart + 10.0);
                var itemsArr = targetScene["items"] as JsonArray ?? new JsonArray();

                for (int idx = 0; idx < textsToAdd.Count; idx++)
                {
                    var textToAdd = textsToAdd[idx];
                    double matchedStart = FindSpokenTimestampInScene(rootNode, scStart, scEnd, textToAdd)
                                          ?? Math.Min(scEnd - 3.5, scStart + 3.0 + (idx * 5.0));
                    matchedStart = Math.Max(scStart, matchedStart);
                    double matchedEnd = Math.Min(scEnd, matchedStart + 4.5);
                    var newItemId = $"sc{actualSceneId}_usr_{Guid.NewGuid().ToString("N")[..6]}";

                    itemsArr.Add(new JsonObject
                    {
                        ["item_id"] = newItemId,
                        ["scene_id"] = actualSceneId,
                        ["action_type"] = "KEY_TERM_CALLOUT",
                        ["start_word_idx"] = targetScene["start_word_idx"]?.GetValue<int>() ?? 0,
                        ["end_word_idx"] = targetScene["end_word_idx"]?.GetValue<int>() ?? 5,
                        ["start_sec"] = Math.Round(matchedStart, 2),
                        ["end_sec"] = Math.Round(matchedEnd, 2),
                        ["text_primary"] = textToAdd,
                        ["text_secondary"] = "Senaryo Revizyonu",
                        ["semantic_priority"] = true,
                        ["rationale"] = feedbackTrimmed
                    });
                    changesCount++;
                    changeDescriptions.Add($"Sahne #{actualSceneId} ({matchedStart:F1}s): '{textToAdd}' eklendi");
                }
                targetScene["items"] = itemsArr;
                targetScene["status"] = "revised";
            }
        }

        // Senaryo değişikliklerini overlays ile senkronize et
        SyncOverlaysWithMasterScript(rootNode, autoEnrichSparseScenes: false);

        var historyArr = msObj["user_feedback_history"] as JsonArray ?? new JsonArray();
        historyArr.Add(feedbackTrimmed);
        msObj["user_feedback_history"] = historyArr;
        msObj["requires_user_approval"] = false;
        msObj["is_approved"] = true;
        msObj["approval_status"] = "revised";
        string summaryDetail = changeDescriptions.Count > 0
            ? string.Join("; ", changeDescriptions)
            : $"Revizyon talebiniz (\"{feedbackTrimmed}\") işlendi";
        msObj["last_critic_message"] = $"{summaryDetail}. Değişiklikler senaryoya işlendi; 'Senaryoyu Tekrar Uygula' ile istediğiniz an güncelleyebilirsiniz.";
        rootNode["masterScript"] = msObj;

        edl.EdlJson = rootNode.ToJsonString(JsonOptions);
        edl.Versiyon += 1;
        edl.GuncellemeTarihi = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);
        await _cacheService.RemoveAsync($"{CachePrefix}{projectId}", cancellationToken);
        await _cacheService.RemoveAsync($"project:{projectId}", cancellationToken);

        return await GetEdlAsync(projectId, cancellationToken);
    }

    private static double? FindSpokenTimestampInScene(JsonObject rootNode, double scStart, double scEnd, string phrase)
    {
        var words = phrase.ToLowerInvariant()
            .Split(new[] { ' ', ',', '.', ':', ';', '-', '(', ')' }, StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w.Length >= 3 && !int.TryParse(w, out _))
            .ToList();
        if (words.Count == 0) return null;

        var segments = (rootNode["transcript"] as JsonObject)?["segments"] as JsonArray
                       ?? rootNode["transcriptSegments"] as JsonArray;
        if (segments == null) return null;

        foreach (var segNode in segments)
        {
            if (segNode is not JsonObject segObj) continue;
            double sStart = segObj["start"]?.GetValue<double>() ?? 0;
            double sEnd = segObj["end"]?.GetValue<double>() ?? 0;
            if (sEnd < scStart || sStart > scEnd) continue;

            if (segObj["words"] is JsonArray wArr)
            {
                foreach (var wNode in wArr)
                {
                    if (wNode is not JsonObject wObj) continue;
                    double wt = wObj["start"]?.GetValue<double>() ?? sStart;
                    if (wt < scStart || wt > scEnd) continue;
                    string wTxt = (wObj["word"]?.GetValue<string>() ?? "").ToLowerInvariant();
                    if (words.Any(kw => wTxt.Contains(kw) || kw.Contains(wTxt)))
                    {
                        return wt;
                    }
                }
            }

            string segText = (segObj["text"]?.GetValue<string>() ?? "").ToLowerInvariant();
            if (words.Any(kw => segText.Contains(kw)))
            {
                return Math.Max(scStart, sStart);
            }
        }
        return null;
    }

    private static int EnrichSceneFromTranscript(JsonObject scObj, JsonObject rootNode, bool forceEnrich = false)
    {
        var itemsArr = scObj["items"] as JsonArray ?? new JsonArray();
        double scStart = scObj["start_sec"]?.GetValue<double>() ?? 0;
        double scEnd = scObj["end_sec"]?.GetValue<double>() ?? 0;
        double span = scEnd - scStart;
        if (!forceEnrich && (span < 55.0 || itemsArr.Count >= 2)) return 0;

        int scId = scObj["scene_id"]?.GetValue<int>() ?? 1;
        string transcript = scObj["transcript_text"]?.GetValue<string>() ?? "";
        if (string.IsNullOrWhiteSpace(transcript)) return 0;

        var sentences = transcript
            .Split(new[] { '.', '!', '?' }, StringSplitOptions.RemoveEmptyEntries)
            .Select(s => s.Trim())
            .Where(s => s.Length >= 18)
            .ToList();
        if (sentences.Count == 0) return 0;

        int targetCount = span >= 120 ? 3 : 2;
        int addedCount = 0;
        var existingTitles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var it in itemsArr)
        {
            var t = it?["text_primary"]?.GetValue<string>();
            if (!string.IsNullOrWhiteSpace(t)) existingTitles.Add(t.Trim());
        }

        int step = Math.Max(1, sentences.Count / (targetCount + 1));
        for (int i = 0; i < sentences.Count && addedCount < targetCount; i += step)
        {
            string sent = sentences[i];
            var cleanWords = sent
                .Split(new[] { ' ', ',', ';', ':', '-', '"', '\'' }, StringSplitOptions.RemoveEmptyEntries)
                .Where(w => w.Length >= 3)
                .ToList();
            if (cleanWords.Count < 2) continue;

            string candidateTitle = string.Join(" ", cleanWords.Take(Math.Min(4, cleanWords.Count))).ToUpperInvariant();
            if (candidateTitle.Length > 38) candidateTitle = candidateTitle[..38].Trim();
            if (existingTitles.Contains(candidateTitle)) continue;

            double defaultOffset = Math.Min(span - 5.0, (i + 1) * (span / (sentences.Count + 1)));
            double stSec = FindSpokenTimestampInScene(rootNode, scStart, scEnd, candidateTitle)
                           ?? Math.Round(scStart + Math.Max(2.0, defaultOffset), 2);
            double enSec = Math.Round(Math.Min(scEnd, stSec + 4.5), 2);
            string newItemId = $"sc{scId}_auto_{itemsArr.Count + 1}_{Guid.NewGuid().ToString("N")[..4]}";

            itemsArr.Add(new JsonObject
            {
                ["item_id"] = newItemId,
                ["scene_id"] = scId,
                ["action_type"] = "KEY_TERM_CALLOUT",
                ["start_word_idx"] = scObj["start_word_idx"]?.GetValue<int>() ?? 0,
                ["end_word_idx"] = scObj["end_word_idx"]?.GetValue<int>() ?? 5,
                ["start_sec"] = Math.Round(stSec, 2),
                ["end_sec"] = enSec,
                ["text_primary"] = candidateTitle,
                ["text_secondary"] = "Otomatik Sahne Vurgusu",
                ["semantic_priority"] = true,
                ["rationale"] = "Eksik sahne denetiminde konuşma vurgusundan otomatik üretildi"
            });
            existingTitles.Add(candidateTitle);
            addedCount++;
        }

        if (addedCount > 0)
        {
            scObj["items"] = itemsArr;
            scObj["status"] = "completed";
        }
        return addedCount;
    }

    private static int SyncOverlaysWithMasterScript(JsonObject rootNode, bool autoEnrichSparseScenes)
    {
        if (rootNode["masterScript"] is not JsonObject msObj || msObj["scenes"] is not JsonArray scenesArr)
        {
            return 0;
        }

        var overlaysArr = rootNode["overlays"] as JsonArray ?? new JsonArray();

        // Mevcut overlay'leri ID'ye göre indeksle (kullanıcının manuel eklediği veya doğrulanmış görselleri korumak için)
        var existingById = new Dictionary<string, JsonObject>(StringComparer.OrdinalIgnoreCase);
        var preservedNonScenarioOverlays = new List<JsonObject>();

        foreach (var ovNode in overlaysArr)
        {
            if (ovNode is not JsonObject ovObj) continue;
            string id = ovObj["id"]?.GetValue<string>() ?? "";
            if (!string.IsNullOrEmpty(id))
            {
                existingById[id] = ovObj;
            }
            // Senaryo kaynaklı olmayan (kullanıcının manuel eklediği) katmanları koru
            if (!id.StartsWith("ad_txt_", StringComparison.OrdinalIgnoreCase))
            {
                preservedNonScenarioOverlays.Add((JsonObject)ovObj.DeepClone());
            }
        }

        var activeScenarioItemIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var generatedTextOverlays = new List<JsonObject>();
        int totalScenarioItems = 0;

        foreach (var scNode in scenesArr)
        {
            if (scNode is not JsonObject scObj) continue;
            if (autoEnrichSparseScenes)
            {
                EnrichSceneFromTranscript(scObj, rootNode, forceEnrich: false);
            }

            if (scObj["items"] is not JsonArray itemsArr) continue;
            foreach (var itNode in itemsArr)
            {
                if (itNode is not JsonObject itObj) continue;
                string itemId = itObj["item_id"]?.GetValue<string>() ?? "";
                string textPrimary = (itObj["text_primary"]?.GetValue<string>() ?? "").Trim();
                if (string.IsNullOrEmpty(itemId) || string.IsNullOrEmpty(textPrimary)) continue;

                totalScenarioItems++;
                string ovId = itemId.StartsWith("ad_txt_", StringComparison.OrdinalIgnoreCase) ? itemId : $"ad_txt_{itemId}";
                activeScenarioItemIds.Add(itemId.Replace("ad_txt_", "").Replace("ad_img_", ""));

                double startSec = Math.Round(itObj["start_sec"]?.GetValue<double>() ?? 0.0, 2);
                double endSec = Math.Round(itObj["end_sec"]?.GetValue<double>() ?? (startSec + 4.0), 2);
                double duration = Math.Round(Math.Max(0.8, endSec - startSec), 2);
                string actionType = itObj["action_type"]?.GetValue<string>() ?? "KEY_TERM_CALLOUT";
                string groupId = itObj["group_id"]?.GetValue<string>() ?? "";
                int? stackSlot = itObj["stack_slot"] != null ? itObj["stack_slot"]?.GetValue<int>() : null;

                int estLines = Math.Max(1, (int)Math.Ceiling(textPrimary.Length / 14.0));
                int fontSize = estLines >= 3 ? 40 : (estLines == 2 ? 44 : 48);
                int trackId = stackSlot.HasValue ? Math.Min(5, stackSlot.Value + 1) : 2;
                double posY = stackSlot.HasValue ? Math.Round(20.0 + (stackSlot.Value * 18.0), 1) : 22.0;

                if (existingById.TryGetValue(ovId, out var existingOv))
                {
                    var cloned = (JsonObject)existingOv.DeepClone();
                    cloned["text"] = textPrimary;
                    cloned["content"] = textPrimary;
                    cloned["start"] = startSec;
                    cloned["end"] = endSec;
                    cloned["timestamp"] = startSec;
                    cloned["duration"] = duration;
                    cloned["fontSize"] = fontSize;
                    generatedTextOverlays.Add(cloned);
                }
                else
                {
                    generatedTextOverlays.Add(new JsonObject
                    {
                        ["id"] = ovId,
                        ["type"] = "text",
                        ["text"] = textPrimary,
                        ["content"] = textPrimary,
                        ["start"] = startSec,
                        ["end"] = endSec,
                        ["timestamp"] = startSec,
                        ["duration"] = duration,
                        ["position"] = new JsonArray("left", "top"),
                        ["positionX"] = 19.1,
                        ["positionY"] = posY,
                        ["fontSize"] = fontSize,
                        ["lineHeight"] = estLines >= 3 ? 1.10 : 1.15,
                        ["maxWidthCqi"] = 30,
                        ["font"] = "Montserrat",
                        ["fontFamily"] = "Montserrat",
                        ["color"] = stackSlot.HasValue && stackSlot.Value == 0 ? "#FACC15" : "#FFFFFF",
                        ["strokeColor"] = "#000000",
                        ["strokeWidth"] = 5,
                        ["backgroundColor"] = "#00000080",
                        ["boxColor"] = "#0F172A",
                        ["boxBgColor"] = "#0F172A",
                        ["boxOpacity"] = 0.0,
                        ["boxStyle"] = "none",
                        ["backgroundBox"] = false,
                        ["animation"] = "typewriter",
                        ["exitAnimation"] = "fade",
                        ["actionType"] = actionType,
                        ["groupId"] = groupId,
                        ["stackSlot"] = stackSlot.HasValue ? JsonValue.Create(stackSlot.Value) : null,
                        ["trackId"] = trackId,
                        ["track_id"] = trackId,
                        ["semanticPriority"] = true
                    });
                }
            }
        }

        // Çok satırlı dikey çakışma çözücü (Multi-line Spatial Overlap Solver)
        generatedTextOverlays.Sort((a, b) =>
        {
            double sa = a["start"]?.GetValue<double>() ?? 0;
            double sb = b["start"]?.GetValue<double>() ?? 0;
            int cmp = sa.CompareTo(sb);
            if (cmp != 0) return cmp;
            int sla = a["stackSlot"]?.GetValue<int>() ?? 0;
            int slb = b["stackSlot"]?.GetValue<int>() ?? 0;
            return sla.CompareTo(slb);
        });

        for (int i = 0; i < generatedTextOverlays.Count; i++)
        {
            var a = generatedTextOverlays[i];
            double aS = a["start"]?.GetValue<double>() ?? 0;
            double aE = a["end"]?.GetValue<double>() ?? (aS + 3.0);
            double aX = a["positionX"]?.GetValue<double>() ?? 19.1;
            double aY = a["positionY"]?.GetValue<double>() ?? 20.0;
            string aTxt = a["text"]?.GetValue<string>() ?? "";
            int aLines = Math.Max(1, (int)Math.Ceiling(aTxt.Length / 14.0));
            double aH = aLines == 1 ? 8.0 : (aLines == 2 ? 14.0 : 19.0);

            for (int j = i + 1; j < generatedTextOverlays.Count; j++)
            {
                var b = generatedTextOverlays[j];
                double bS = b["start"]?.GetValue<double>() ?? 0;
                double bE = b["end"]?.GetValue<double>() ?? (bS + 3.0);
                if (Math.Min(aE, bE) <= Math.Max(aS, bS) + 0.05) continue;

                double bX = b["positionX"]?.GetValue<double>() ?? 19.1;
                if (Math.Abs(aX - bX) > 15.0) continue;

                double bY = b["positionY"]?.GetValue<double>() ?? 20.0;
                string bTxt = b["text"]?.GetValue<string>() ?? "";
                int bLines = Math.Max(1, (int)Math.Ceiling(bTxt.Length / 14.0));
                double bH = bLines == 1 ? 8.0 : (bLines == 2 ? 14.0 : 19.0);

                double minDist = ((aH + bH) / 2.0) + 2.5;
                if (Math.Abs(bY - aY) < minDist)
                {
                    b["positionY"] = Math.Round(Math.Min(74.0, aY + minDist), 1);
                }
            }
        }

        var finalOverlays = new JsonArray();
        foreach (var txtOv in generatedTextOverlays)
        {
            finalOverlays.Add(txtOv);
        }
        foreach (var otherOv in preservedNonScenarioOverlays)
        {
            string id = otherOv["id"]?.GetValue<string>() ?? "";
            if (id.StartsWith("ad_img_", StringComparison.OrdinalIgnoreCase))
            {
                string baseId = id.Substring("ad_img_".Length);
                if (!activeScenarioItemIds.Contains(baseId)) continue;
            }
            finalOverlays.Add(otherOv);
        }

        rootNode["overlays"] = finalOverlays;

        // Senaryo katmanlarının ses efektlerini (sfxClips) otomatik senkronize et
        var existingSfxArr = rootNode["sfxClips"] as JsonArray ?? new JsonArray();
        var preservedSfx = new List<JsonObject>();
        var existingSfxByBoundId = new Dictionary<string, JsonObject>(StringComparer.OrdinalIgnoreCase);

        foreach (var sfxNode in existingSfxArr)
        {
            if (sfxNode is not JsonObject sfxObj) continue;
            string sfxId = sfxObj["id"]?.GetValue<string>() ?? "";
            string boundId = sfxObj["boundOverlayId"]?.GetValue<string>() ?? sfxObj["boundEventId"]?.GetValue<string>() ?? "";
            if (!string.IsNullOrEmpty(boundId))
            {
                existingSfxByBoundId[boundId] = sfxObj;
            }
            if (!sfxId.StartsWith("ad_sfx_ad_txt_", StringComparison.OrdinalIgnoreCase))
            {
                preservedSfx.Add((JsonObject)sfxObj.DeepClone());
            }
        }

        var finalSfx = new JsonArray();
        foreach (var txtOv in generatedTextOverlays)
        {
            string ovId = txtOv["id"]?.GetValue<string>() ?? "";
            double startSec = Math.Round(txtOv["start"]?.GetValue<double>() ?? 0.0, 2);
            string actionType = txtOv["actionType"]?.GetValue<string>() ?? "KEY_TERM_CALLOUT";
            bool isList = actionType.Equals("PROGRESSIVE_LIST", StringComparison.OrdinalIgnoreCase) || txtOv["stackSlot"] != null;
            bool isPerson = actionType.Contains("PERSON", StringComparison.OrdinalIgnoreCase) || actionType.Contains("WORK", StringComparison.OrdinalIgnoreCase);

            string presetId = isList ? "keyboard-type" : (isPerson ? "ding-bright" : "pop-bubble");
            string sfxName = isList ? "Mekanik Klavye (Daktilo)" : (isPerson ? "Ding Parlak Çan (Tın)" : "Pop Baloncuk (Kavram)");
            string sfxType = isList ? "keyboard" : (isPerson ? "ding" : "pop");
            string sfxCat = isList || isPerson ? "ui" : "pop";
            double sfxDur = isList ? 0.45 : (isPerson ? 0.90 : 0.25);
            double sfxVol = isList ? 0.50 : 0.55;

            if (existingSfxByBoundId.TryGetValue(ovId, out var prevSfx))
            {
                var clonedSfx = (JsonObject)prevSfx.DeepClone();
                clonedSfx["start"] = startSec;
                clonedSfx["timestamp"] = startSec;
                clonedSfx.Remove("seqStart");
                finalSfx.Add(clonedSfx);
            }
            else
            {
                finalSfx.Add(new JsonObject
                {
                    ["id"] = $"ad_sfx_{ovId}",
                    ["name"] = sfxName,
                    ["title"] = sfxName,
                    ["presetId"] = presetId,
                    ["synthPreset"] = presetId,
                    ["type"] = sfxType,
                    ["category"] = sfxCat,
                    ["sourceUrl"] = $"sfx://{presetId}",
                    ["timestamp"] = startSec,
                    ["start"] = startSec,
                    ["duration"] = sfxDur,
                    ["volume"] = sfxVol,
                    ["boundOverlayId"] = ovId
                });
            }
        }

        foreach (var otherSfx in preservedSfx)
        {
            finalSfx.Add(otherSfx);
        }
        rootNode["sfxClips"] = finalSfx;

        return totalScenarioItems;
    }
}

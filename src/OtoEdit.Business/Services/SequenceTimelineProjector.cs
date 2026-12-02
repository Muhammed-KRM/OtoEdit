using System.Globalization;
using System.Text;
using System.Text.Json;

namespace OtoEdit.Business.Services;

public record KeptTimelineSpan(
    double SourceStart,
    double SourceEnd,
    double RenderStart,
    double RenderDuration);

public record ProjectedTranscriptLine(
    int Index,
    double SourceTimeSec,
    double RenderTimeSec,
    string FormattedRenderTime,
    string Text);

public record TimelineProjectionResult(
    double SourceDurationSec,
    double TotalRenderDurationSec,
    IReadOnlyList<KeptTimelineSpan> KeptSpans,
    IReadOnlyList<ProjectedTranscriptLine> Lines);

/// <summary>
/// Python VideoRenderer (_get_keep_segments + _split_keep_segments_at_transitions + xfade overlap)
/// matematiğini birebir çalıştırarak ham transkript zamanlarını nihai render videosu saniyesine izdüşürür.
/// Kesilen retake/sessizlik kelimelerini ayıklar, böylece YouTube bölümleri (Chapters) 0 sn kayma ile üretilir.
/// </summary>
public static class SequenceTimelineProjector
{
    private const double MinKeepSegmentSec = 0.045;

    public static TimelineProjectionResult Project(JsonElement edlRoot)
    {
        double totalSourceDuration = ReadDouble(edlRoot, "duration") ?? 0.0;

        var rawCuts = ExtractCuts(edlRoot);
        var rawTransitions = ExtractTransitions(edlRoot);
        var rawSegments = ExtractTranscriptSegments(edlRoot);

        if (totalSourceDuration <= 0.0)
        {
            double maxSegEnd = rawSegments.Count > 0 ? rawSegments.Max(s => s.End) : 0.0;
            double maxCutEnd = rawCuts.Count > 0 ? rawCuts.Max(c => c.End) : 0.0;
            totalSourceDuration = Math.Max(maxSegEnd, maxCutEnd);
        }

        double fps = ReadFps(edlRoot);

        // 1. Tutulan (Keep) aralıkları çıkar (VideoRenderer._get_keep_segments birebir karşılığı)
        var keepSegments = ComputeKeepSegments(rawCuts, totalSourceDuration);

        // 2. Klip ortası geçiş noktalarından böl (VideoRenderer._split_keep_segments_at_transitions)
        keepSegments = SplitKeepSegmentsAtTransitions(keepSegments, rawTransitions);

        // 3. FFmpeg kare yuvarlama + duraklatmalı geçiş sürelerini ekleyerek gerçek render spanlarını hesapla
        var keptSpans = ComputeEffectiveRenderSpans(keepSegments, rawTransitions, fps, out double totalRenderDuration);

        // 4. Sadece kesilmemiş (kept) kelimeleri/cümleleri gerçek render saniyesiyle eşle
        var projectedLines = ProjectTranscriptLines(rawSegments, keptSpans);

        return new TimelineProjectionResult(
            SourceDurationSec: Math.Round(totalSourceDuration, 3),
            TotalRenderDurationSec: Math.Round(totalRenderDuration, 3),
            KeptSpans: keptSpans,
            Lines: projectedLines);
    }

    public static double SourceToRenderTime(double sourceSec, IReadOnlyList<KeptTimelineSpan> spans)
    {
        if (spans.Count == 0)
            return Math.Max(0.0, sourceSec);

        foreach (var span in spans)
        {
            if (sourceSec < span.SourceStart)
            {
                return span.RenderStart;
            }

            if (sourceSec <= span.SourceEnd)
            {
                // Klip içi konum sabit ofsettir (video esnemez); sondaki geçiş beklemesi ofseti etkilemez
                double rawLen = Math.Max(0.001, span.SourceEnd - span.SourceStart);
                double offset = Math.Clamp(sourceSec - span.SourceStart, 0.0, rawLen);
                return span.RenderStart + offset;
            }
        }

        var last = spans[^1];
        return last.RenderStart + last.RenderDuration;
    }

    public static double RenderToSourceTime(double renderSec, IReadOnlyList<KeptTimelineSpan> spans)
    {
        if (spans.Count == 0)
            return Math.Max(0.0, renderSec);

        double clamped = Math.Max(0.0, renderSec);
        foreach (var span in spans)
        {
            double spanRenderEnd = span.RenderStart + span.RenderDuration;
            if (clamped <= spanRenderEnd + 0.001)
            {
                double rawLen = Math.Max(0.001, span.SourceEnd - span.SourceStart);
                double offset = Math.Clamp(clamped - span.RenderStart, 0.0, rawLen);
                return Math.Round(span.SourceStart + offset, 3);
            }
        }

        return spans[^1].SourceEnd;
    }

    public static string FormatYoutubeTimestamp(double renderTimeSec)
    {
        int totalSeconds = Math.Max(0, (int)Math.Floor(renderTimeSec));
        int hours = totalSeconds / 3600;
        int minutes = (totalSeconds % 3600) / 60;
        int seconds = totalSeconds % 60;

        return hours > 0
            ? $"{hours}:{minutes:D2}:{seconds:D2}"
            : $"{minutes}:{seconds:D2}";
    }

    public static bool TryParseYoutubeTimestamp(string formatted, out double seconds)
    {
        seconds = 0;
        if (string.IsNullOrWhiteSpace(formatted))
            return false;

        var parts = formatted.Trim().Split(':');
        if (parts.Length == 2 &&
            int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out int m2) &&
            int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out int s2))
        {
            seconds = m2 * 60 + s2;
            return true;
        }

        if (parts.Length == 3 &&
            int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out int h3) &&
            int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out int m3) &&
            int.TryParse(parts[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out int s3))
        {
            seconds = h3 * 3600 + m3 * 60 + s3;
            return true;
        }

        return false;
    }

    private static List<(double Start, double End)> ComputeKeepSegments(
        List<(double Start, double End)> rawCuts,
        double totalDuration)
    {
        var sorted = rawCuts
            .Where(c => c.End > c.Start)
            .OrderBy(c => c.Start)
            .ToList();

        var mergedCuts = new List<(double Start, double End)>();
        foreach (var (s, e) in sorted)
        {
            if (mergedCuts.Count == 0)
            {
                mergedCuts.Add((s, e));
            }
            else
            {
                var last = mergedCuts[^1];
                if (s <= last.End + MinKeepSegmentSec)
                {
                    mergedCuts[^1] = (last.Start, Math.Max(last.End, e));
                }
                else
                {
                    mergedCuts.Add((s, e));
                }
            }
        }

        var keep = new List<(double Start, double End)>();
        double current = 0.0;

        foreach (var (start, end) in mergedCuts)
        {
            double rCur = Math.Round(current, 3);
            double rStart = Math.Round(start, 3);
            if ((rStart - rCur) >= MinKeepSegmentSec)
            {
                keep.Add((rCur, rStart));
            }
            current = Math.Max(current, end);
        }

        if (totalDuration > 0.0)
        {
            double rCur = Math.Round(current, 3);
            double rTot = Math.Round(totalDuration, 3);
            if ((rTot - rCur) >= MinKeepSegmentSec)
            {
                keep.Add((rCur, rTot));
            }
        }

        return keep;
    }

    private static List<(double Start, double End)> SplitKeepSegmentsAtTransitions(
        List<(double Start, double End)> keepSegments,
        List<RawTransitionInfo> transitions)
    {
        if (keepSegments.Count == 0 || transitions.Count == 0)
            return keepSegments;

        var result = new List<(double Start, double End)>(keepSegments);
        foreach (var tr in transitions)
        {
            double? rawBt = tr.BoundaryTime ?? tr.BoundarySourceTime ?? tr.Timestamp;
            if (rawBt == null)
                continue;

            double bTime = Math.Round(rawBt.Value, 3);
            if (bTime <= 0.0)
                continue;

            var next = new List<(double Start, double End)>(result.Count + 1);
            foreach (var (s, e) in result)
            {
                if (s + 0.15 < bTime && bTime < e - 0.15)
                {
                    next.Add((Math.Round(s, 3), bTime));
                    next.Add((bTime, Math.Round(e, 3)));
                }
                else
                {
                    next.Add((s, e));
                }
            }
            result = next;
        }

        return result;
    }

    private static List<KeptTimelineSpan> ComputeEffectiveRenderSpans(
        List<(double Start, double End)> keepSegments,
        List<RawTransitionInfo> transitions,
        double fps,
        out double totalRenderDuration)
    {
        totalRenderDuration = 0.0;
        if (keepSegments.Count == 0)
            return new List<KeptTimelineSpan>();

        double safeFps = fps is >= 15.0 and <= 120.0 ? fps : 30.0;
        var origDurations = keepSegments
            .Select(k =>
            {
                double rawDur = Math.Max(0.0, k.End - k.Start);
                return rawDur > 0.0
                    ? Math.Ceiling(rawDur * safeFps - 1e-6) / safeFps
                    : 0.0;
            })
            .ToArray();
        var effectiveDurations = (double[])origDurations.Clone();

        if (keepSegments.Count >= 2 && transitions.Count > 0)
        {
            var boundaryTimelineTimes = new double[keepSegments.Count - 1];
            double accum = 0.0;
            for (int i = 0; i < keepSegments.Count - 1; i++)
            {
                accum += origDurations[i];
                boundaryTimelineTimes[i] = accum;
            }

            var boundaryTransitions = new Dictionary<int, RawTransitionInfo>();
            foreach (var tr in transitions)
            {
                if (tr.ExplicitSegmentIndex is int expIdx)
                {
                    if (expIdx >= 0 && expIdx < keepSegments.Count - 1)
                    {
                        boundaryTransitions[expIdx] = tr;
                    }
                    continue;
                }

                double? rawTs = tr.BoundaryTime ?? tr.BoundarySourceTime ?? tr.Timestamp;
                bool hasRawSourceTs = tr.BoundaryTime.HasValue || tr.BoundarySourceTime.HasValue;
                if (rawTs.HasValue)
                {
                    double ts = rawTs.Value;
                    int? bestIdx = null;
                    double bestDist = 1.5;

                    for (int bIdx = 0; bIdx < keepSegments.Count - 1; bIdx++)
                    {
                        double dist = Math.Min(
                            Math.Abs(ts - keepSegments[bIdx].End),
                            Math.Abs(ts - keepSegments[bIdx + 1].Start));

                        if (!hasRawSourceTs)
                        {
                            dist = Math.Min(dist, Math.Abs(ts - boundaryTimelineTimes[bIdx]));
                        }

                        if (dist <= bestDist)
                        {
                            bestDist = dist;
                            bestIdx = bIdx;
                        }
                    }

                    if (bestIdx.HasValue)
                    {
                        boundaryTransitions[bestIdx.Value] = tr;
                    }
                }
            }

            // DURAKLATMALI GEÇİŞ: Python VideoRenderer artık geçişte içerik yemiyor; A klibinin sonuna
            // trans_dur saniyelik (donuk kare + sessiz) bekleme ekliyor. Bu yüzden süre kısalmaz, UZAR.
            for (int bIdx = 0; bIdx < keepSegments.Count - 1; bIdx++)
            {
                if (!boundaryTransitions.TryGetValue(bIdx, out var tr))
                    continue;

                if (origDurations[bIdx] < 0.12 || origDurations[bIdx + 1] < 0.12)
                    continue;

                double reqDur = tr.Duration > 0 ? tr.Duration : 0.5;
                double transDur = Math.Max(0.2, Math.Min(reqDur, 1.0));
                effectiveDurations[bIdx] = Math.Round(effectiveDurations[bIdx] + transDur, 3);
            }
        }

        var spans = new List<KeptTimelineSpan>(keepSegments.Count);
        double renderCursor = 0.0;
        for (int i = 0; i < keepSegments.Count; i++)
        {
            double effDur = effectiveDurations[i];
            spans.Add(new KeptTimelineSpan(
                SourceStart: keepSegments[i].Start,
                SourceEnd: keepSegments[i].End,
                RenderStart: Math.Round(renderCursor, 3),
                RenderDuration: Math.Round(effDur, 3)));
            renderCursor += effDur;
        }

        totalRenderDuration = renderCursor;
        return spans;
    }

    private static List<ProjectedTranscriptLine> ProjectTranscriptLines(
        List<RawTranscriptSegment> rawSegments,
        List<KeptTimelineSpan> keptSpans)
    {
        var lines = new List<ProjectedTranscriptLine>();
        if (rawSegments.Count == 0 || keptSpans.Count == 0)
            return lines;

        int lineIdx = 0;
        bool hasAnyWords = rawSegments.Any(s => s.Words.Count > 0);
        if (hasAnyWords)
        {
            var keptWords = new List<(RawTranscriptWord Word, int SpanIdx)>();
            foreach (var seg in rawSegments)
            {
                foreach (var w in seg.Words)
                {
                    if (string.IsNullOrWhiteSpace(w.Word))
                        continue;

                    double mid = (w.Start + w.End) * 0.5;
                    int spanIdx = FindKeptSpanIndex(mid, keptSpans);
                    if (spanIdx >= 0)
                    {
                        keptWords.Add((w, spanIdx));
                    }
                }
            }

            if (keptWords.Count > 0)
            {
                var curWords = new List<RawTranscriptWord>(16);
                int curSpanIdx = -1;
                double lineStartRenderSec = 0.0;

                void FlushSentence()
                {
                    if (curWords.Count == 0) return;
                    var sb = new StringBuilder();
                    foreach (var cw in curWords)
                    {
                        if (sb.Length > 0) sb.Append(' ');
                        sb.Append(cw.Word.Trim());
                    }
                    string cleanText = sb.ToString().Trim();
                    if (!string.IsNullOrWhiteSpace(cleanText))
                    {
                        double firstSource = curWords[0].Start;
                        double rSec = SourceToRenderTime(firstSource, keptSpans);
                        lines.Add(new ProjectedTranscriptLine(
                            Index: lineIdx++,
                            SourceTimeSec: Math.Round(firstSource, 3),
                            RenderTimeSec: Math.Round(rSec, 3),
                            FormattedRenderTime: FormatYoutubeTimestamp(rSec),
                            Text: cleanText));
                    }
                    curWords.Clear();
                }

                foreach (var (w, spanIdx) in keptWords)
                {
                    double wRenderSec = SourceToRenderTime(w.Start, keptSpans);
                    if (curWords.Count > 0)
                    {
                        string prevClean = curWords[^1].Word.TrimEnd('"', '\'', '”', '’', ')');
                        bool spanChanged = spanIdx != curSpanIdx;
                        bool sentenceEnded = prevClean.EndsWith('.') || prevClean.EndsWith('!') ||
                                             prevClean.EndsWith('?') || prevClean.EndsWith('…');
                        bool tooLong = (wRenderSec - lineStartRenderSec) >= 8.0;

                        if (spanChanged || sentenceEnded || tooLong)
                        {
                            FlushSentence();
                        }
                    }

                    if (curWords.Count == 0)
                    {
                        curSpanIdx = spanIdx;
                        lineStartRenderSec = wRenderSec;
                    }
                    curWords.Add(w);
                }

                FlushSentence();
                return lines;
            }
        }

        // Kelime zamanı yoksa segment bazlı yedek akış
        foreach (var seg in rawSegments)
        {
            if (string.IsNullOrWhiteSpace(seg.Text))
                continue;

            double segLen = Math.Max(0.001, seg.End - seg.Start);
            double keptOverlap = 0.0;
            double? firstKeptSource = null;

            foreach (var span in keptSpans)
            {
                if (span.SourceEnd <= seg.Start) continue;
                if (span.SourceStart >= seg.End) break;

                double ovStart = Math.Max(seg.Start, span.SourceStart);
                double ovEnd = Math.Min(seg.End, span.SourceEnd);
                if (ovEnd > ovStart)
                {
                    keptOverlap += (ovEnd - ovStart);
                    firstKeptSource ??= ovStart;
                }
            }

            if (firstKeptSource.HasValue && (keptOverlap >= 0.35 || (keptOverlap / segLen) >= 0.35))
            {
                double renderSec = SourceToRenderTime(firstKeptSource.Value, keptSpans);
                lines.Add(new ProjectedTranscriptLine(
                    Index: lineIdx++,
                    SourceTimeSec: Math.Round(firstKeptSource.Value, 3),
                    RenderTimeSec: Math.Round(renderSec, 3),
                    FormattedRenderTime: FormatYoutubeTimestamp(renderSec),
                    Text: seg.Text.Trim()));
            }
        }

        return lines;
    }

    private static int FindKeptSpanIndex(double t, List<KeptTimelineSpan> spans)
    {
        int lo = 0, hi = spans.Count - 1;
        while (lo <= hi)
        {
            int mid = (lo + hi) >> 1;
            var span = spans[mid];
            if (t < span.SourceStart - 0.015)
            {
                hi = mid - 1;
            }
            else if (t > span.SourceEnd + 0.015)
            {
                lo = mid + 1;
            }
            else
            {
                return mid;
            }
        }
        return -1;
    }

    private static double ReadFps(JsonElement edlRoot)
    {
        double? rawFps = ReadDouble(edlRoot, "fps") ?? ReadDouble(edlRoot, "frameRate");
        if (rawFps is >= 15.0 and <= 120.0)
            return rawFps.Value;
        return 30.0;
    }

    private static List<(double Start, double End)> ExtractCuts(JsonElement root)
    {
        var list = new List<(double Start, double End)>();
        if (!TryGetPropertyCaseInsensitive(root, "cuts", out var cutsEl) || cutsEl.ValueKind != JsonValueKind.Array)
            return list;

        foreach (var item in cutsEl.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            if (ReadBool(item, "suppressedByPadding") == true) continue;

            double s = ReadDouble(item, "start") ?? 0.0;
            double e = ReadDouble(item, "end") ?? 0.0;
            if (e > s)
            {
                list.Add((s, e));
            }
        }

        return list;
    }

    private static List<RawTransitionInfo> ExtractTransitions(JsonElement root)
    {
        var list = new List<RawTransitionInfo>();
        if (!TryGetPropertyCaseInsensitive(root, "transitions", out var trEl) || trEl.ValueKind != JsonValueKind.Array)
            return list;

        foreach (var item in trEl.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;

            int? explicitIdx = ReadInt(item, "segmentIndex")
                               ?? ReadInt(item, "afterSegmentIndex")
                               ?? ReadInt(item, "boundaryIndex")
                               ?? ReadInt(item, "fromClipIndex");

            list.Add(new RawTransitionInfo(
                ExplicitSegmentIndex: explicitIdx,
                BoundaryTime: ReadDouble(item, "boundaryTime"),
                BoundarySourceTime: ReadDouble(item, "boundarySourceTime"),
                Timestamp: ReadDouble(item, "timestamp"),
                Duration: ReadDouble(item, "duration") ?? 0.5));
        }

        return list;
    }

    private static List<RawTranscriptSegment> ExtractTranscriptSegments(JsonElement root)
    {
        var list = new List<RawTranscriptSegment>();
        if (!TryGetPropertyCaseInsensitive(root, "transcript", out var trObj) || trObj.ValueKind != JsonValueKind.Object)
            return list;

        if (!TryGetPropertyCaseInsensitive(trObj, "segments", out var segArr) || segArr.ValueKind != JsonValueKind.Array)
            return list;

        foreach (var seg in segArr.EnumerateArray())
        {
            if (seg.ValueKind != JsonValueKind.Object) continue;

            double s = ReadDouble(seg, "start") ?? 0.0;
            double e = ReadDouble(seg, "end") ?? s;
            string text = ReadString(seg, "text") ?? string.Empty;

            var words = new List<RawTranscriptWord>();
            if (TryGetPropertyCaseInsensitive(seg, "words", out var wordsArr) && wordsArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var w in wordsArr.EnumerateArray())
                {
                    if (w.ValueKind != JsonValueKind.Object) continue;
                    string wordStr = ReadString(w, "word") ?? ReadString(w, "text") ?? string.Empty;
                    double ws = ReadDouble(w, "start") ?? s;
                    double we = ReadDouble(w, "end") ?? ws;
                    if (!string.IsNullOrWhiteSpace(wordStr))
                    {
                        words.Add(new RawTranscriptWord(wordStr, ws, we));
                    }
                }
            }

            list.Add(new RawTranscriptSegment(s, e, text, words));
        }

        return list;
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

    private static double? ReadDouble(JsonElement obj, string name)
    {
        if (!TryGetPropertyCaseInsensitive(obj, name, out var val))
            return null;

        if (val.ValueKind == JsonValueKind.Number && val.TryGetDouble(out double d))
            return d;

        if (val.ValueKind == JsonValueKind.String &&
            double.TryParse(val.GetString(), NumberStyles.Any, CultureInfo.InvariantCulture, out double ds))
            return ds;

        return null;
    }

    private static int? ReadInt(JsonElement obj, string name)
    {
        if (!TryGetPropertyCaseInsensitive(obj, name, out var val))
            return null;

        if (val.ValueKind == JsonValueKind.Number && val.TryGetInt32(out int i))
            return i;

        if (val.ValueKind == JsonValueKind.String &&
            int.TryParse(val.GetString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int isVal))
            return isVal;

        return null;
    }

    private static bool? ReadBool(JsonElement obj, string name)
    {
        if (!TryGetPropertyCaseInsensitive(obj, name, out var val))
            return null;

        if (val.ValueKind == JsonValueKind.True) return true;
        if (val.ValueKind == JsonValueKind.False) return false;
        return null;
    }

    private static string? ReadString(JsonElement obj, string name)
    {
        if (!TryGetPropertyCaseInsensitive(obj, name, out var val))
            return null;

        return val.ValueKind == JsonValueKind.String ? val.GetString() : null;
    }

    private record RawTransitionInfo(
        int? ExplicitSegmentIndex,
        double? BoundaryTime,
        double? BoundarySourceTime,
        double? Timestamp,
        double Duration);

    private record RawTranscriptWord(string Word, double Start, double End);

    private record RawTranscriptSegment(
        double Start,
        double End,
        string Text,
        List<RawTranscriptWord> Words);
}

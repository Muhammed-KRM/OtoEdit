using System.Text.Json;
using FluentAssertions;
using OtoEdit.Business.DTOs.YoutubePackage;
using OtoEdit.Business.Services;
using Xunit;

namespace OtoEdit.UnitTests.Services;

public class YoutubePackageManagerTests
{
    [Fact]
    public void SequenceTimelineProjector_ShouldSubtractCutsAndXfadeTransitions_AndFilterCutWords()
    {
        // 100s ham video:
        // - [10s..30s] kesildi (20s düşer)
        // - [60s..70s] kesildi (10s düşer)
        // Tutulan parçalar: [0..10] (10s), [30..60] (30s), [70..100] (30s) -> toplam 70s
        // İlk sınırda (boundaryTime: 10.0) 0.5s xfade geçişi var -> efektif toplam 69.5s!
        string edlJson = """
        {
          "duration": 100.0,
          "cuts": [
            { "id": "c1", "start": 10.0, "end": 30.0, "reason": "retake" },
            { "id": "c2", "start": 60.0, "end": 70.0, "reason": "silence" }
          ],
          "transitions": [
            { "id": "tr1", "boundaryTime": 10.0, "type": "fade", "duration": 0.5 }
          ],
          "transcript": {
            "segments": [
              {
                "start": 0.5,
                "end": 4.0,
                "text": "Giriş cümlesi burada başlıyor.",
                "words": [
                  { "word": "Giriş", "start": 0.5, "end": 1.2 },
                  { "word": "cümlesi", "start": 1.3, "end": 2.5 }
                ]
              },
              {
                "start": 12.0,
                "end": 25.0,
                "text": "Bu hatalı retake cümlesi tamamen kesildi.",
                "words": [
                  { "word": "hatalı", "start": 12.5, "end": 14.0 },
                  { "word": "retake", "start": 15.0, "end": 18.0 }
                ]
              },
              {
                "start": 35.0,
                "end": 42.0,
                "text": "Libet deneyi burada anlatılıyor.",
                "words": [
                  { "word": "Libet", "start": 35.0, "end": 36.0 },
                  { "word": "deneyi", "start": 36.1, "end": 37.5 }
                ]
              },
              {
                "start": 75.0,
                "end": 82.0,
                "text": "İmam Gazzali sentezi burada.",
                "words": [
                  { "word": "İmam", "start": 75.0, "end": 76.0 },
                  { "word": "Gazzali", "start": 76.1, "end": 77.5 }
                ]
              }
            ]
          }
        }
        """;

        using var doc = JsonDocument.Parse(edlJson);
        var result = SequenceTimelineProjector.Project(doc.RootElement);

        // Duraklatmalı geçiş: 0.5s geçiş süreyi kısaltmaz, A klibinin sonuna +0.5s bekleme ekler -> 70.5s
        result.TotalRenderDurationSec.Should().BeApproximately(70.5, 0.05);
        result.Lines.Should().HaveCount(3, "kesilen retake segmenti elenmeli");
        result.Lines.Select(l => l.Text).Should().NotContain(t => t.Contains("hatalı"));

        // 35.0s ham: B klibi render 10.5s'de başlar (10 + 0.5 bekleme), +5s ofset -> 15.5s (0:15)
        result.Lines[1].RenderTimeSec.Should().BeApproximately(15.5, 0.05);
        result.Lines[1].FormattedRenderTime.Should().Be("0:15");

        // 75.0s ham: C klibi render 40.5s'de başlar (10.5 + 30), +5s ofset -> 45.5s (0:45)
        result.Lines[2].RenderTimeSec.Should().BeApproximately(45.5, 0.05);
        result.Lines[2].FormattedRenderTime.Should().Be("0:45");
    }

    [Fact]
    public void AssembleAndEnforceLimit_ShouldProduceExactSixSectionFormat_AndEnforce5000CharHardCap()
    {
        var projection = new TimelineProjectionResult(
            SourceDurationSec: 1800,
            TotalRenderDurationSec: 1240,
            KeptSpans: new List<KeptTimelineSpan>
            {
                new(0, 600, 0, 600),
                new(800, 1440, 600, 640)
            },
            Lines: new List<ProjectedTranscriptLine>
            {
                new(0, 0, 0, "0:00", "Giriş konuşması"),
                new(1, 55, 55, "0:55", "Libet deneyi")
            });

        var preset = new ChannelYoutubePresetDto();

        // Kasıtlı olarak > 6500 karakterlik devasa bir taslak vererek 5000 karakter kalkanını zorla
        string hugePara1 = "Bilim insanları kararlarımızı önceden okuyabilir mi? Bu videoda, " +
                           string.Concat(Enumerable.Repeat("nörobilim, felsefe, bilinçli veto yetkisi ve kuantum fiziği tartışmalarını ayrıntılı biçimde inceliyoruz. ", 32));
        string hugePara2 = "Modern determinizm iddialarının İslam düşünce tarihindeki karşılıklarını incelerken; " +
                           string.Concat(Enumerable.Repeat("Mevlânâ, İbn Rüşd, İmam Gazzâlî ve Muhammed İkbal üzerinden insanın ahlaki failliğini ortaya koyuyoruz. ", 32));

        var draft = new YoutubePackageManager.LlmYoutubeDraft
        {
            TopHashtags = new List<string> { "özgürirade", "#nörobilim", "#kelam", "#felsefe" },
            SummaryParagraphs = new List<string> { hugePara1, hugePara2 },
            CtaText = "Videoyu beğenmeyi ve Arayış kanalına abone olmayı unutmayın! Yorumlarda buluşalım.",
            Chapters = new List<YoutubePackageManager.LlmChapterItem>
            {
                new() { Time = "0:08", Title = "Giriş: 7 Saniye Önceden Okunan Kararlar" }, // 0:00'a zorlanmalı!
                new() { Time = "0:05", Title = "Çok yakın bölüm elenmeli (<10s)" },
                new() { Time = "0:55", Title = "Benjamin Libet Deneyi (1983) ve Hazırlık Potansiyeli" },
                new() { Time = "11:16", Title = "İmam Gazzâlî'de Kararın Anatomisi" }
            },
            BottomHashtags = Enumerable.Range(1, 22).Select(i => $"#etiket{i}").ToList()
        };

        var dto = YoutubePackageManager.AssembleAndEnforceLimit(
            draft,
            projection,
            preset,
            preset.ReferenceLinks,
            topTagCount: 4,
            bottomTagCount: 16);

        // 1. 5000 karakter sınırı kesinlikle aşılmamalı
        dto.CharCount.Should().BeLessThanOrEqualTo(5000);
        dto.RenderedText.Length.Should().Be(dto.CharCount);

        // 2. İlk bölüm 0:00 olmalı ve <10s çakışan bölüm elenmeli
        dto.Chapters.Should().NotBeEmpty();
        dto.Chapters[0].FormattedTime.Should().Be("0:00");
        dto.Chapters.Select(c => c.FormattedTime).Should().Contain("0:55").And.Contain("11:16");

        // 3. Zorunlu 6 parçanın sırası korunmalı (Üst Etiket -> Özet -> CTA -> Referans Linkleri -> 📌 Bölümler -> Alt Etiket)
        string txt = dto.RenderedText;
        txt.Should().StartWith("#özgürirade #nörobilim #kelam #felsefe");

        int idxSummary = txt.IndexOf("Bu videoda,", StringComparison.Ordinal);
        int idxCta = txt.IndexOf("Yorumlarda buluşalım. 👇", StringComparison.Ordinal);
        int idxRef = txt.IndexOf("🔗 Referans ve Kaynak Bağlantıları:", StringComparison.Ordinal);
        int idxRfrns = txt.IndexOf("https://rfrns.com/", StringComparison.Ordinal);
        int idxChapters = txt.IndexOf("📌 Videonun Bölümleri:\n0:00 ", StringComparison.Ordinal);
        int idxBottomTag = txt.LastIndexOf("#arayış", StringComparison.Ordinal);

        idxSummary.Should().BeGreaterThan(0);
        idxCta.Should().BeGreaterThan(idxSummary);
        idxRef.Should().BeGreaterThan(idxCta);
        idxRfrns.Should().BeGreaterThan(idxRef);
        idxChapters.Should().BeGreaterThan(idxRfrns);
        idxBottomTag.Should().BeGreaterThan(idxChapters);
    }

    [Fact]
    public void SequenceTimelineProjector_ShouldSplitCutSpanningSegments_QuantizeFrames_AndPinLineId()
    {
        // Tek Whisper segmenti [8.0..15.0] ortadaki [10.01..12.0] kesiminden geçiyor:
        // 1) İlk tutulan klip [0..10.01]: 30fps'te ceil(10.01 * 30)/30 = 301/30 = 10.0333s
        // 2) Kesim sonrası ikinci tutulan klip [12.0..15.0]: "Yeni" kelimesi 12.0s -> 10.033s render zamanına düşmeli
        string edlJson = """
        {
          "duration": 60.0,
          "fps": 30,
          "cuts": [
            { "id": "c1", "start": 10.01, "end": 12.0, "reason": "silence" }
          ],
          "transitions": [],
          "transcript": {
            "segments": [
              {
                "start": 8.0,
                "end": 15.0,
                "text": "Eski bitti Yeni konu",
                "words": [
                  { "word": "Eski", "start": 8.5, "end": 9.0 },
                  { "word": "bitti", "start": 9.1, "end": 9.8 },
                  { "word": "kesildi", "start": 10.5, "end": 11.2 },
                  { "word": "Yeni", "start": 12.0, "end": 12.6 },
                  { "word": "konu", "start": 12.7, "end": 13.4 }
                ]
              },
              {
                "start": 40.0,
                "end": 45.0,
                "text": "Sonuç kısmı.",
                "words": [
                  { "word": "Sonuç", "start": 40.0, "end": 41.0 },
                  { "word": "kısmı.", "start": 41.1, "end": 42.0 }
                ]
              }
            ]
          }
        }
        """;

        using var doc = JsonDocument.Parse(edlJson);
        var proj = SequenceTimelineProjector.Project(doc.RootElement);

        // Üç ayrı satır oluşmalı (ilk segment kesim üstünden ikiye bölünmeli!)
        proj.Lines.Should().HaveCount(3);
        proj.Lines[0].Text.Should().Be("Eski bitti");
        proj.Lines[1].Text.Should().Be("Yeni konu");
        proj.Lines[1].SourceTimeSec.Should().BeApproximately(12.0, 0.01);
        proj.Lines[1].RenderTimeSec.Should().BeApproximately(10.033, 0.04);

        // LineId 2 verildiğinde LLM time stringi hafif kayık bile olsa 10s (12.0s source) değerine kilitlenmeli
        var draft = new YoutubePackageManager.LlmYoutubeDraft
        {
            TopHashtags = new List<string> { "#test", "#felsefe", "#bilim", "#arayış" },
            SummaryParagraphs = new List<string> { "Özet paragraf." },
            Chapters = new List<YoutubePackageManager.LlmChapterItem>
            {
                new() { LineId = 1, Time = "0:00", Title = "Giriş: Başlangıç" },
                new() { LineId = 2, Time = "0:05", Title = "Yeni Konu Başlangıcı" }, // time bilerek yanlış 0:05 verildi
                new() { LineId = 3, Time = "0:30", Title = "Sonuç Bölümü" }
            }
        };

        var dto = YoutubePackageManager.AssembleAndEnforceLimit(
            draft,
            proj,
            new ChannelYoutubePresetDto(),
            new List<YoutubeReferenceLinkDto>());

        dto.Chapters.Should().HaveCount(3);
        dto.Chapters[1].FormattedTime.Should().Be("0:10");
        dto.Chapters[1].SourceTimeSec.Should().BeApproximately(12.0, 0.01);
    }
}

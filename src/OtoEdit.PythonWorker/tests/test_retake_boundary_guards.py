import os
from unittest.mock import MagicMock, patch
import pytest

from models.edl_model import CutItem
from models.transcript_model import TranscriptResult, TranscriptSegment, WordTimestamp
from pipeline.take_aligner import RetakeGroup, TakeCandidate
from pipeline.transcript_verifier import TranscriptVerifier


def _make_word(text: str, s: float, e: float) -> WordTimestamp:
    return WordTimestamp(word=text, start=s, end=e, confidence=0.95)


def test_splice_backprune_low_lead_cuts_orphaned_bir_and_restores_onset():
    """
    0.13s–0.15s lead (eski 0.22s eşiğinin altı!) durumunda bile Splice Onarımı çalışmalı:
    - Yeni adanın başına yutulan 'Bir' kelimesini geri eklemeli,
    - Eski adada yetim kalan 'Bir' kelimesini Splice Back-Prune ile kesmeli.
    """
    mock_gemini = MagicMock()
    mock_gemini.is_available.return_value = False
    verifier = TranscriptVerifier(gemini_client=mock_gemini)

    seg1 = TranscriptSegment(
        start=16.61,
        end=18.30,
        text="fincan su",
        words=[
            _make_word("fincan", 16.61, 17.26),
            _make_word("su", 17.26, 17.52),
        ],
    )
    seg0_ext = TranscriptSegment(
        start=10.0,
        end=14.0,
        text="daldırsanız Bir Bir şey",
        words=[
            _make_word("daldırsanız", 10.0, 11.2),
            _make_word("Bir", 12.20, 12.55),   # idx=1: önceki klibin sonunda yetim kalan kopya
            _make_word("Bir", 13.20, 13.72),   # idx=2: bad_c başlangıcı
            _make_word("şey", 13.76, 14.00),   # idx=3
        ],
    )
    tr_ext = TranscriptResult(
        full_text="daldırsanız Bir Bir şey fincan su",
        duration=20.0,
        segments=[seg0_ext, seg1],
        words=list(seg0_ext.words) + list(seg1.words),
    )
    all_words_ext = verifier._extract_flat_words(tr_ext)

    grp = RetakeGroup(
        group_id="GRP_BIR",
        candidates=[
            TakeCandidate(candidate_id="C0", start_word_idx=2, end_word_idx=3, start=13.20, end=14.00, text="Bir şey", is_complete_sentence=False),
            TakeCandidate(candidate_id="C1", start_word_idx=4, end_word_idx=5, start=16.61, end=17.52, text="fincan su", is_complete_sentence=True),
        ],
    )

    fake_reg = MagicMock()
    fake_reg.start = 16.47  # unexplained_lead = 16.61 - 16.47 = 0.14s (< 0.22s!)
    analysis = MagicMock()
    analysis.find_speech_region_for_word.return_value = fake_reg

    cuts = [CutItem(id="cut_retake_1", start=13.20, end=14.20, reason="smart_retake", source="auto")]
    extra = verifier._repair_swallowed_onset_in_transcript(tr_ext, [grp], all_words_ext, analysis, cuts)

    assert seg1.words[0].word == "Bir"
    assert abs(seg1.words[0].start - 16.47) < 0.02
    assert any(c.source == "splice_backprune" and abs(c.start - 12.18) < 0.05 for c in extra)


def test_boundary_duplicate_guard_cuts_stutter_but_preserves_turkish_reduplication():
    """
    'Yani ... Yani' gibi kesim sınırı tekrarını budamalı;
    ancak 'adım ... adım' ve 'tek ... tek' gibi Türkçe ikilemeleri KESİNLİKLE korumalı.
    """
    mock_gemini = MagicMock()
    mock_gemini.is_available.return_value = False
    verifier = TranscriptVerifier(gemini_client=mock_gemini)

    words = [
        _make_word("Kusur", 1.0, 1.4),
        _make_word("Yani", 2.0, 2.3),
        # >= 0.25s kesim/boşluk
        _make_word("Yani", 4.0, 4.3),
        _make_word("insan", 4.4, 4.9),
        _make_word("adım", 6.0, 6.4),
        # >= 0.25s boşluk olsa bile Türkçe ikileme!
        _make_word("adım", 7.0, 7.4),
        _make_word("tek", 8.0, 8.3),
        _make_word("tek", 9.0, 9.4),
    ]
    tr = TranscriptResult(full_text="test", duration=10.0, segments=[TranscriptSegment(start=1.0, end=9.4, text="test", words=words)], words=words)
    all_words = verifier._extract_flat_words(tr)

    dup_cuts = verifier._prune_boundary_duplicate_words(all_words, all_cuts=[])
    assert len(dup_cuts) == 1
    assert dup_cuts[0].source == "boundary_duplicate_guard"
    assert abs(dup_cuts[0].start - 1.98) < 0.05
    assert abs(dup_cuts[0].end - 2.33) < 0.05


def test_boundary_mini_retranscribe_prunes_hidden_duplicate_and_restores_missing_word(tmp_path):
    """
    Katman 2 (İzole Re-STT) testleri:
    1) Uzun videoda yutulmuş 'sütunlar' başlangıcı önceki klibin son kelimesi ('sütunlar') ile aynıysa kesilmeli.
    2) Farklı ise ('Bizler') transkripte ve segments/words listesine geri eklenmeli.
    """
    dummy_audio = tmp_path / "dummy.wav"
    dummy_audio.write_bytes(b"RIFF")

    mock_gemini = MagicMock()
    mock_gemini.is_available.return_value = False
    verifier = TranscriptVerifier(gemini_client=mock_gemini)

    w0 = _make_word("sütunlar", 10.0, 10.5)
    w1 = _make_word("yükselebilir?", 12.20, 12.80)  # lead = 12.20 - 11.75 = 0.45s
    w2 = _make_word("tartmaya", 15.0, 15.5)
    w3 = _make_word("beşeri", 18.40, 18.90)         # lead = 18.40 - 17.95 = 0.45s

    seg0 = TranscriptSegment(start=10.0, end=10.5, text="sütunlar", words=[w0])
    seg1 = TranscriptSegment(start=12.20, end=12.80, text="yükselebilir?", words=[w1])
    seg2 = TranscriptSegment(start=15.0, end=15.5, text="tartmaya", words=[w2])
    seg3 = TranscriptSegment(start=18.40, end=18.90, text="beşeri", words=[w3])
    tr = TranscriptResult(full_text="sütunlar yükselebilir? tartmaya beşeri", duration=20.0, segments=[seg0, seg1, seg2, seg3], words=[w0, w1, w2, w3])
    all_words = verifier._extract_flat_words(tr)

    def fake_reg_lookup(ws, we):
        r = MagicMock()
        if abs(ws - 12.20) < 0.05:
            r.start = 11.75
            return r
        if abs(ws - 18.40) < 0.05:
            r.start = 17.95
            return r
        return None

    analysis = MagicMock()
    analysis.find_speech_region_for_word.side_effect = fake_reg_lookup

    def fake_mini_stt(audio_path, win_start, win_end, api_key):
        if win_start < 13.0:
            return [{"word": "sütunlar", "start": 11.78, "end": 12.16}, {"word": "yükselebilir?", "start": 12.18, "end": 12.78}]
        return [{"word": "Bizler", "start": 17.98, "end": 18.36}, {"word": "beşeri", "start": 18.38, "end": 18.88}]

    with patch.dict(os.environ, {"GROQ_API_KEY": "test_key"}):
        with patch.object(TranscriptVerifier, "_retranscribe_audio_window", side_effect=fake_mini_stt):
            cuts = verifier._boundary_mini_retranscribe_and_prune(
                audio_path=str(dummy_audio),
                transcript=tr,
                all_words=all_words,
                analysis=analysis,
                all_cuts=[],
            )

    assert len(cuts) == 1
    assert cuts[0].source == "boundary_retranscribe"
    assert abs(cuts[0].start - 11.73) < 0.05
    assert abs(cuts[0].end - 12.18) < 0.05
    assert seg3.words[0].word == "Bizler"
    assert seg3.text.startswith("Bizler beşeri")

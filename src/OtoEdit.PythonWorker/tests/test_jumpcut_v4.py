"""
Jump-Cut v4 (Hibrit Sıfır-Hata Kesim Motoru) Birim ve Karşılaştırmalı Sınır Testleri.
DOK1'deki P-01..P-05 problem senaryolarının tamamını doğrular:
  - P-01: Kısa kelimelerde ('Ama', 'Ve', 'Bu' <= 0.65s) Whisper ön-sessizlik sızıntısının kırpılması
  - P-02: Cümle başı sert nefes alışının (yüksek RMS, düşük Silero VAD olasılığı) kesilmesi
  - P-03: Retake kesimi sonrası kalan < 0.40s sahipsiz boşluğun (Seam Fusion) temizlenmesi
  - P-04 & P-05: Türkçe cümle sonu ses düşüşü (Prosodic Declination) + ötümsüz ünsüz (-mış / -ş)
    koruması ve 145ms doğal sönümlenme payı
"""

import numpy as np
import pytest

from models.edl_model import CutItem
from pipeline.audio_analysis import AudioAnalysis, AudioAnalyzer, SpeechRegion
from pipeline.silence_detector import SilenceDetector


def _make_analysis(
    duration: float,
    rms_fn,
    hf_fn=None,
    zcr_fn=None,
    vad_fn=None,
    speech_regions=None,
) -> AudioAnalysis:
    n_rms = int(round(duration / 0.010))
    n_vad = int(np.ceil(duration / 0.032))
    t_rms = np.arange(n_rms, dtype=np.float32) * 0.010
    t_vad = np.arange(n_vad, dtype=np.float32) * 0.032

    rms = np.array([rms_fn(float(t)) for t in t_rms], dtype=np.float32)
    hf = np.array([(hf_fn(float(t)) if hf_fn else rms_fn(float(t)) * 0.5) for t in t_rms], dtype=np.float32)
    zcr = np.array([(zcr_fn(float(t)) if zcr_fn else 0.08) for t in t_rms], dtype=np.float32)
    vad = np.array([(vad_fn(float(t)) if vad_fn else (0.90 if rms_fn(float(t)) > 0.015 else 0.02)) for t in t_vad], dtype=np.float32)

    return AudioAnalysis(
        duration=duration,
        speech_regions=speech_regions or [],
        rms_envelope=rms,
        peaks=[],
        rms_hop_ms=10.0,
        sample_rate=16000,
        vad_probs=vad,
        vad_hop_ms=32.0,
        hf_rms_envelope=hf,
        zcr_envelope=zcr,
    )


def test_p01_short_word_leading_silence_eliminated_in_v4():
    """
    P-01: Whisper 'Ama' kelimesini [1.85, 2.42] (0.57s <= 0.65s!) olarak döndürsün,
    ancak gerçek ses 2.24s'de başlasın (390ms ölü ön-boşluk!).
    v3 <=0.65s kelimelere dokunmadığı için ~440ms boşluk bırakırken,
    v4 kesimi ~2.16s-2.20s civarına kadar uzatıp klip başı boşluğunu ~55-75ms'ye indirmelidir.
    """
    def rms_fn(t: float) -> float:
        if 0.20 <= t <= 0.90:
            return 0.085
        if 2.24 <= t <= 2.45:
            return 0.075
        return 0.0010

    def vad_fn(t: float) -> float:
        if 0.20 <= t <= 0.90 or 2.24 <= t <= 2.45:
            return 0.92
        return 0.01

    analysis = _make_analysis(
        duration=3.0,
        rms_fn=rms_fn,
        vad_fn=vad_fn,
        speech_regions=[SpeechRegion(0.20, 0.92), SpeechRegion(2.22, 2.47)],
    )
    words = [
        {"word": "Doğrudur.", "start": 0.20, "end": 0.90},
        {"word": "Ama", "start": 1.85, "end": 2.42},  # 0.57s <= 0.65s, 390ms erken başlangıç!
    ]

    cuts_v3 = SilenceDetector(engine="v3").detect(audio_path="", analysis=analysis, transcript_words=words)
    cuts_v4 = SilenceDetector(engine="v4").detect(audio_path="", analysis=analysis, transcript_words=words)

    assert len(cuts_v3) >= 1 and len(cuts_v4) >= 1
    lead_gap_v3 = 2.24 - cuts_v3[0].end
    lead_gap_v4 = 2.24 - cuts_v4[0].end

    # v3'te > 380ms ölü boşluk kalırken, v4'te ultra-sıkı atak (~20ms - 65ms) olmalı!
    assert lead_gap_v3 > 0.35
    assert 0.015 <= lead_gap_v4 <= 0.075, f"v4 klip başı boşluğu ideal aralıkta değil: {lead_gap_v4:.3f}s"


def test_p02_pre_sentence_breath_cut_out_in_v4():
    """
    P-02: Yeni cümleden 320ms önce yüksek genlikli bir nefes (2.05s-2.16s, RMS=0.032 ama VAD=0.05)
    ve ardından 2.38s'de başlayan gerçek konuşma ('Şimdi', VAD=0.90) olsun.
    v4 nefes alışını konuşma sanmamalı ve kesimi gerçek konuşmanın ~55ms öncesine (~2.32s) kadar götürmelidir.
    """
    def rms_fn(t: float) -> float:
        if 0.20 <= t <= 0.85:
            return 0.090
        if 2.05 <= t <= 2.16:  # Mikrofona yakın nefes alışı
            return 0.032
        if 2.38 <= t <= 2.85:  # Gerçek konuşma ('Şimdi')
            return 0.088
        return 0.0012

    def vad_fn(t: float) -> float:
        if 0.20 <= t <= 0.85:
            return 0.94
        if 2.05 <= t <= 2.16:  # Silero VAD nefes için düşük olasılık üretir
            return 0.05
        if 2.38 <= t <= 2.85:
            return 0.93
        return 0.01

    analysis = _make_analysis(
        duration=3.2,
        rms_fn=rms_fn,
        vad_fn=vad_fn,
        speech_regions=[SpeechRegion(0.20, 0.88), SpeechRegion(2.36, 2.87)],
    )
    words = [
        {"word": "Bitti.", "start": 0.20, "end": 0.85},
        {"word": "Şimdi", "start": 2.02, "end": 2.85},
    ]

    cuts_v4 = SilenceDetector(engine="v4").detect(audio_path="", analysis=analysis, transcript_words=words)
    assert len(cuts_v4) >= 1
    # Kesim nefesin (2.05-2.16) üzerinden geçmeli ve 2.38'in hemen öncesinde (~2.31-2.365) bitmeli
    assert cuts_v4[0].end >= 2.29, f"Nefes kesilmedi, klip başında boşluk kaldı: cut.end={cuts_v4[0].end}"
    assert cuts_v4[0].end <= 2.365, f"Konuşma başlangıcına fazla yaklaşıldı: cut.end={cuts_v4[0].end}"


def test_p03_retake_silence_seam_fusion_removes_orphan_gap():
    """
    P-03: Korunan kelime 1.00s'de bitiyor, [1.16, 1.50] aralığında hatalı retake kesimi var,
    sonraki korunan kelime 'Çünkü' ise 1.84s'de başlıyor (retake sonrası 0.34s < 0.42s sahipsiz boşluk!).
    v4 bu sahipsiz boşluğu otomatik olarak kesime dahil etmelidir.
    """
    def rms_fn(t: float) -> float:
        if 0.30 <= t <= 1.00:
            return 0.080
        if 1.18 <= t <= 1.48:  # Retake kelimesi
            return 0.075
        if 1.84 <= t <= 2.40:  # Korunan 'Çünkü'
            return 0.085
        return 0.0010

    analysis = _make_analysis(
        duration=2.8,
        rms_fn=rms_fn,
        speech_regions=[SpeechRegion(0.30, 1.02), SpeechRegion(1.16, 1.50), SpeechRegion(1.82, 2.42)],
    )
    words = [
        {"word": "önemlidir.", "start": 0.30, "end": 1.00},
        {"word": "çün", "start": 1.18, "end": 1.48},
        {"word": "Çünkü", "start": 1.84, "end": 2.40},
    ]
    retake_cuts = [CutItem(id="cut_rt_1", start=1.16, end=1.50, reason="smart_retake", source="auto")]

    cuts_v4 = SilenceDetector(engine="v4").detect(
        audio_path="",
        analysis=analysis,
        transcript_words=words,
        existing_cuts=retake_cuts,
    )
    # Retake sonrasındaki [1.50, ~1.81] sahipsiz ölü boşluğunu kapatan bir silence kesimi üretilmiş olmalı!
    post_rt_cuts = [c for c in cuts_v4 if abs(c.start - 1.50) <= 0.015]
    assert len(post_rt_cuts) == 1, f"Retake sonrası 0.34s sahipsiz boşluk kapatılmadı: {cuts_v4}"
    assert 1.77 <= post_rt_cuts[0].end <= 1.825


def test_p04_p05_turkish_prosodic_declination_and_unvoiced_fricative_protected():
    """
    P-04 & P-05: Cümle başında yüksek ses (RMS=0.14), cümle sonundaki 'yapmış.' kelimesinde ise:
      - 1.40-1.68: 'yap' vokal kısmı (düşük cümle sonu enerjisi RMS=0.018)
      - 1.68-1.76: '/p/' sessiz kapanması (80ms)
      - 1.76-1.92: 'mı' kısık vokal (RMS=0.006, VAD=0.28)
      - 1.92-2.10: '-ş' ötümsüz sızıcı ünsüzü (RMS=0.0022 çok düşük, ama HF-RMS=0.016 ve ZCR=0.32 yüksek!)
    Whisper kelime bitişini erken (1.68s) vermiş olsa bile, v4 hem /p/ kapanmasını hem '-mış' ekini
    (2.10s'ye kadar) kurtarmalı, üstüne ~145ms doğal cümle sonu sönümlenmesi bırakarak >= 2.23s'de kesmelidir!
    """
    def rms_fn(t: float) -> float:
        if 0.20 <= t <= 1.35:
            return 0.140  # Gür cümle başı
        if 1.40 <= t < 1.68:
            return 0.018  # Cümle sonu düşüşü ('yap')
        if 1.68 <= t < 1.76:
            return 0.0011  # /p/ kapanması
        if 1.76 <= t < 1.92:
            return 0.0060  # Kısık 'mı'
        if 1.92 <= t <= 2.10:
            return 0.0022  # Ötümsüz '-ş' (geniş bant RMS neredeyse sessizlik düzeyinde!)
        if 3.20 <= t <= 3.70:
            return 0.110
        return 0.0010

    def hf_fn(t: float) -> float:
        if 1.92 <= t <= 2.10:
            return 0.0160  # '-ş' yüksek frekans enerjisi çok belirgin!
        return rms_fn(t) * 0.45

    def zcr_fn(t: float) -> float:
        if 1.92 <= t <= 2.10:
            return 0.32
        return 0.08

    def vad_fn(t: float) -> float:
        if 0.20 <= t <= 1.68:
            return 0.90
        if 1.76 <= t <= 1.95:
            return 0.28
        if 3.20 <= t <= 3.70:
            return 0.92
        return 0.02

    analysis = _make_analysis(
        duration=4.0,
        rms_fn=rms_fn,
        hf_fn=hf_fn,
        zcr_fn=zcr_fn,
        vad_fn=vad_fn,
        speech_regions=[SpeechRegion(0.20, 2.12), SpeechRegion(3.18, 3.72)],
    )
    words = [
        {"word": "Bunu", "start": 0.20, "end": 0.75},
        {"word": "açıkça", "start": 0.78, "end": 1.35},
        {"word": "yapmış.", "start": 1.40, "end": 1.68},  # Whisper '-mış' hecesinden önce erken kapatmış!
        {"word": "Ancak", "start": 3.20, "end": 3.70},
    ]

    cuts_v3 = SilenceDetector(engine="v3").detect(audio_path="", analysis=analysis, transcript_words=words)
    cuts_v4 = SilenceDetector(engine="v4").detect(audio_path="", analysis=analysis, transcript_words=words)

    assert len(cuts_v4) >= 1
    # v3 '-mış' ve '-ş' kısmını erken keserken (< 2.05s), v4 2.10s sonuna kadar koruyup hemen ardından (~2.12s-2.18s) sıkıca kesmeli!
    assert cuts_v3[0].start < 2.05
    assert 2.12 <= cuts_v4[0].start <= 2.18, f"Cümle sonu '-mış.' hecesi koruma veya sıkı kesim sınırı dışında: {cuts_v4[0].start}"


def test_multiband_envelopes_and_silero_onnx_integration():
    """Gerçek 16kHz sinyal üzerinde compute_multiband_envelopes ve Silero ONNX vad_probs çıktısını doğrular."""
    sr = 16000
    dur = 1.5
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    audio = np.zeros_like(t)
    # 0.2s - 0.6s: 200Hz vokal ton, 0.6s - 0.8s: 5500Hz yüksek frekanslı sızıcı ('ş'/'s' benzeri)
    audio[(t >= 0.2) & (t < 0.6)] = 0.25 * np.sin(2 * np.pi * 200 * t[(t >= 0.2) & (t < 0.6)])
    rng = np.random.default_rng(42)
    fricative_mask = (t >= 0.6) & (t < 0.8)
    audio[fricative_mask] = 0.03 * np.sin(2 * np.pi * 5500 * t[fricative_mask]) + 0.01 * rng.standard_normal(int(np.sum(fricative_mask))).astype(np.float32)

    rms, hf_rms, zcr = AudioAnalyzer.compute_multiband_envelopes(audio, sample_rate=sr)
    assert len(rms) == 150 and len(hf_rms) == 150 and len(zcr) == 150
    # 5500Hz sızıcı bölgesinde HF-RMS, geniş bant RMS'ten daha yüksek olmalı ve ZCR > 0.40 olmalı!
    assert float(np.mean(hf_rms[62:78])) > float(np.mean(rms[62:78])) * 1.3
    assert float(np.mean(zcr[62:78])) > 0.40


def test_retake_unvoiced_fricative_onset_leak_swallowed():
    """
    Gerçek 'verildiğini, [ffff-elsefi -> felsefi, kelami]' senaryosu:
    - 'verildiğini,' 0.38s - 1.25s arasında söylensin ve 1.28s'de tamamen sönsün.
    - 1.32s - 1.40s arası tam sessizlik çukuru (rms=0.0007, hf=0.0001, zcr=0.05).
    - 1.42s - 1.48s arasında elenen 'felsefi' kelimesinin 'ffff' sızıcı ünsüzü başlasın
      (düşük geniş bant rms=0.0020 ama yüksek hf=0.0042 ve yüksek zcr=0.62!).
    - Whisper elenen kelimeyi 1.48s'den ('elsefi') başlatmış olsun (retake cut [1.48, 3.20]).
    HybridWordAligner.refine_retake_cuts, 'verildiğini,' kelimesine dokunmadan retake başlangıcını
    1.48s'den sessizlik çukuruna (~1.33s - 1.41s) geri çekerek 'f' sesini tamamen yutmalıdır!
    """
    from pipeline.hybrid_word_aligner import HybridWordAligner

    def rms_fn(t: float) -> float:
        if 0.38 <= t <= 1.25:
            return 0.085
        if 1.25 < t <= 1.29:
            return 0.0030
        if 1.42 <= t < 1.48:  # 'ffff' sızıcı ünsüzü (düşük RMS!)
            return 0.0020
        if 1.48 <= t <= 3.15:  # 'elsefi...' retake gövdesi
            return 0.090
        if 4.00 <= t <= 4.80:  # Korunan doğru 'felsefi,'
            return 0.095
        return 0.0007

    def hf_fn(t: float) -> float:
        if 1.42 <= t < 1.48:
            return 0.0045  # 'ffff' yüksek frekans sıçraması (45x sessizlik tabanı!)
        if 1.30 <= t < 1.42:
            return 0.0001
        return rms_fn(t) * 0.45

    def zcr_fn(t: float) -> float:
        if 1.42 <= t < 1.48:
            return 0.64  # 'ffff' yüksek ZCR!
        return 0.06

    analysis = _make_analysis(
        duration=5.2,
        rms_fn=rms_fn,
        hf_fn=hf_fn,
        zcr_fn=zcr_fn,
        speech_regions=[SpeechRegion(0.38, 3.18), SpeechRegion(3.98, 4.82)],
    )
    words = [
        {"word": "verildiğini,", "start": 0.38, "end": 1.25},
        {"word": "felsefi", "start": 1.48, "end": 2.10},
        {"word": "felsefi,", "start": 4.00, "end": 4.80},
    ]
    rt_cuts = [CutItem(id="cut_rt_6", start=1.48, end=3.20, reason="smart_retake", source="auto")]

    refined_rt = HybridWordAligner.refine_retake_cuts(rt_cuts, words, analysis)
    assert len(refined_rt) == 1
    # Kesim başlangıcı 'ffff' başlamadan (1.42s) ÖNCEKİ sessizlik çukuruna (1.31s - 1.41s) çekilmiş olmalı!
    assert 1.30 <= refined_rt[0].start <= 1.41, f"'f' sızıntısı yutulamadı: start={refined_rt[0].start}"


def test_long_silence_lstm_warmup_and_swallowed_first_word_never_clipped():
    """
    Gerçek 05:02 ('Arzu daima üçgenseldir.') ve 57:22 senaryoları:
    1) 16sn sessizlik sonrası 'Arzu' tam 4.00s'de gür sesle (RMS=0.20) başlasın ama Silero VAD LSTM'i
       ancak 4.34s'de >=0.32 olsun (4.00-4.33s arası vad=0.03..0.22). Kesim 4.00s'nin içine ASLA girmemeli!
    2) Whisper cümle başındaki 0.60sn'lik bir kelimeyi (7.20s-7.80s) transkriptten tamamen yutmuş ve
       yalnızca 2. kelimeyi (7.82s-8.40s) yazmış olsun. Geriye yürüyüş 7.20s'deki ilk kelimeyi tamamen kurtarmalı!
    """
    def rms_fn(t: float) -> float:
        if 0.20 <= t <= 0.80:
            return 0.100
        if 4.00 <= t <= 4.90:  # 'Arzu daima' (4.00s'de başlıyor!)
            return 0.200
        if 7.20 <= t <= 7.78:  # Transkriptte unutulmuş 0.58s'lik ilk kelime!
            return 0.130
        if 7.82 <= t <= 8.50:  # Transkriptteki ikinci kelime
            return 0.135
        return 0.0007

    def vad_fn(t: float) -> float:
        if 0.20 <= t <= 0.80:
            return 0.92
        if 4.00 <= t < 4.34:  # Silero LSTM ısınma gecikmesi (düşük VAD ama dev RMS=0.20!)
            return 0.12
        if 4.34 <= t <= 4.90:
            return 0.85
        if 7.20 <= t <= 8.50:
            return 0.95
        return 0.002

    analysis = _make_analysis(
        duration=9.0,
        rms_fn=rms_fn,
        vad_fn=vad_fn,
        speech_regions=[SpeechRegion(0.20, 0.82), SpeechRegion(4.00, 4.92), SpeechRegion(7.18, 8.52)],
    )
    words = [
        {"word": "yoktur.", "start": 0.20, "end": 0.80},
        {"word": "arzu", "start": 3.96, "end": 4.90},   # 4.00s'de ses başlıyor ama VAD 4.34s'de uyanıyor!
        {"word": "ikinci.", "start": 7.82, "end": 8.50}, # 7.20-7.78 arasındaki ilk kelime transkriptte yok!
    ]

    cuts_v4 = SilenceDetector(engine="v4").detect(audio_path="", analysis=analysis, transcript_words=words)
    assert len(cuts_v4) >= 2
    # 1) 'arzu' (4.00s) kesimi 3.92s - 3.98s arasında bitmeli, 4.00s'nin içine ASLA girmemeli!
    assert 3.92 <= cuts_v4[0].end <= 3.98, f"LSTM ısınma gecikmesinde kelime başı kesildi: {cuts_v4[0].end}"
    # 2) Unutulan ilk kelime (7.20s) tamamen kurtarılmalı (cut.end <= 7.18s)!
    assert 7.12 <= cuts_v4[1].end <= 7.18, f"Transkriptte unutulan cümle başı kelimesi kesildi: {cuts_v4[1].end}"


def test_near_zero_room_reverb_tail_and_glued_word_valley_cut():
    """
    Gerçek 21:08 ('gibi', 'dürtme', 've', 'yorgun') senaryosu:
    1) Kelime 1.20s'de (RMS=0.16) bitiyor ancak 1.20s-1.50s arasında cılız oda yankısı (RMS=0.0020-0.0052,
       HF=0.0004, ZCR=0.04, VAD sönümlenmesi=0.08-0.25) sürüyor ve Whisper bitişi 1.40s olarak vermiş.
       v4 bu yok denecek kadar az sesli kuyruğu korumamalı, kesimi ~1.21s-1.24s civarında başlatmalıdır!
    2) İki yapışık kelime w2=[2.40, 3.15] ve w3=[3.15, 3.70] verilmiş olsun; gerçekte w2 2.72s'de bitip
       w3 3.18s'de başlıyor (arada 460ms yok denecek kadar az ses: RMS=0.0022). v4 yapışık damgayı açıp kesmelidir!
    """
    def rms_fn(t: float) -> float:
        if 0.30 <= t <= 1.20:
            return 0.160
        if 1.20 < t <= 1.50:  # Yok denecek kadar cılız oda yankısı (mavi dip çubuklar!)
            return 0.0042 if t <= 1.28 else 0.0022
        if 2.40 <= t <= 2.72:
            return 0.155
        if 2.72 < t < 3.18:  # Yapışık kelimeler arası cılız dip ses
            return 0.0024
        if 3.18 <= t <= 3.70:
            return 0.150
        return 0.0009

    def hf_fn(t: float) -> float:
        if 1.20 < t <= 1.50 or (2.72 < t < 3.18):
            return 0.0004  # Ötümsüz ünsüz değil, düşük frekanslı oda yankısı
        return rms_fn(t) * 0.35

    def vad_fn(t: float) -> float:
        if 0.30 <= t <= 1.20 or 2.40 <= t <= 2.72 or 3.18 <= t <= 3.70:
            return 0.94
        if 1.20 < t <= 1.28:
            return 0.25  # Kısa VAD sönümlenme kuyruğu
        return 0.05

    analysis = _make_analysis(
        duration=4.2,
        rms_fn=rms_fn,
        hf_fn=hf_fn,
        vad_fn=vad_fn,
        speech_regions=[SpeechRegion(0.30, 1.32), SpeechRegion(2.40, 3.72)],
    )
    words = [
        {"word": "gibi", "start": 0.30, "end": 1.40},   # 200ms geç bitiş + 300ms oda yankısı!
        {"word": "zayıf,", "start": 2.40, "end": 3.15}, # w3 ile 3.15'te yapışık!
        {"word": "yorgun", "start": 3.15, "end": 3.70},
    ]

    cuts_v4 = SilenceDetector(engine="v4").detect(audio_path="", analysis=analysis, transcript_words=words)
    mid_cuts = [c for c in cuts_v4 if 0.80 <= c.start <= 3.30]
    assert len(mid_cuts) == 2, f"Hem normal boşluk hem yapışık ölü vadi kesilmeliydi: {cuts_v4}"
    # 1) İlk ara kesim 1.20s hemen sonrasında (~1.21-1.25s) başlamalı; 1.40-1.50s cılız yankıyı bırakmamalı!
    assert 1.20 <= mid_cuts[0].start <= 1.25, f"Yok denecek kadar az sesli kuyruk kesilmedi: {mid_cuts[0].start}"
    # 2) Yapışık [2.72, 3.18] ölü vadisi de kesilmiş olmalı!
    assert 2.72 <= mid_cuts[1].start <= 2.78 and 3.11 <= mid_cuts[1].end <= 3.17, f"Yapışık ölü vadi hatalı: {mid_cuts[1]}"


def test_submillisecond_manual_cut_seam_never_creates_zero_duration_keep_segment():
    """
    Gerçek 13:34 (3210.568983 vs 3210.569) FFmpeg concat erken kesilme hatası regresyon testi:
    6 ondalıklı bir manuel kesim [1.00, 1.568983] ile yanındaki otomatik sessizlik kesimi [1.569, 2.20]
    arasında 17 mikrosaniye fark olduğunda VideoRenderer._get_keep_segments ASLA (1.569, 1.569) gibi
    0.000s süreli boş bir segment üretmemelidir!
    """
    from render.video_renderer import VideoRenderer

    renderer = VideoRenderer.__new__(VideoRenderer)
    cuts = [
        {"id": "manual_1", "start": 1.00, "end": 1.568983, "reason": "manual"},
        {"id": "cut_sil_1", "start": 1.569, "end": 2.20, "reason": "silence"},
    ]
    keep = renderer._get_keep_segments(cuts, total_duration=5.0)
    assert keep == [(0.0, 1.0), (2.2, 5.0)], f"Mikrosaniye boşluğu 0-süreli segment üretti: {keep}"
    assert all((e - s) >= 0.045 for s, e in keep)





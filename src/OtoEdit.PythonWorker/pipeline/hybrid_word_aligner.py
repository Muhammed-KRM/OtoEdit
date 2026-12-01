"""
OtoEdit Hibrit Kelime Sınırı Hizalayıcı (HybridWordAligner - Jump-Cut v4)

Üç katmanlı hibrit mimari ile hem 'klip başında boşluk kalması' (Whisper Leading Silence Bleed)
hem de 'cümle sonu kısık hece / Türkçe ötümsüz ünsüz yutulması' sorunlarını çözer:

1. Katman (Hazır Açık Kaynak Kütüphane Katmanı):
   - Ortamda `stable-ts` (`stable_whisper`) yüklüyse `WhisperResult.adjust_by_silence(vad=True)` çalıştırır;
     yüklü değilse `stable-ts`'in `q_levels=20, k_size=5` dalga kuantizasyonu maskesini SciPy/NumPy ile uygular.
2. Katman (İleri Yönlü Fonem Atak Kilidi - Kısa <= 0.65s Kelimeler Dahil):
   - Duraklama sonrası başlayan TÜM kelimelerde ('Ve', 'Ama', 'Bu', 'Şimdi' dahil) `Silero VAD v6` (`32ms` olasılık)
     ve bitişik ünsüz patlaması (<= 140ms ön-sızıcı/patlayıcı) analiz edilerek nefes sesleri dışarıda bırakılır
     ve başlangıç gerçek ilk harfe ileri doğru kilitlenir.
3. Katman (Yerel Prosodic Declination + 2.5-7.5 kHz Türkçe Ünsüz Kuyruk Kilidi):
   - Cümle sonlarında global medyan yerine son 1.2 saniyenin yerel enerjisi ve yerel gürültü tabanı kullanılır;
     `Silero VAD`, yerel `RMS` ve yüksek frekanslı `HF-RMS + ZCR` (/s, ş, ç, t, k, p, f, h/) üçlü sensörü
     tamamen sönümlenene kadar kelime bitişi korunur.
"""

import importlib.util
from typing import List, Optional, Tuple
import numpy as np

from config import Config
from pipeline.audio_analysis import AudioAnalysis, AudioAnalyzer
from pipeline.word_refiner import LONG_WORD_SEC, _speech_clusters, compute_thresholds
from utils.logger import get_logger

logger = get_logger("HybridWordAligner")


class HybridWordAligner:
    """Jump-Cut v4 için çok-sensörlü (stable-ts + Silero VAD v6 + HF-Spectral) kelime hizalayıcı."""

    MIN_WORD_DUR_SEC = 0.075
    PLOSIVE_PRE_CLOSURE_SEC = 0.022
    CONSONANT_LEAD_MAX_SEC = 0.135
    MAX_TAIL_CLOSURE_BRIDGE_SEC = 0.230
    MAX_TAIL_EXTEND_SEC = 1.250
    MAX_HEAD_EXTEND_SEC = 0.170

    @classmethod
    def refine_spans(
        cls,
        spans: List[Tuple[float, float]],
        analysis: Optional[AudioAnalysis],
        duration: Optional[float] = None,
        texts: Optional[List[str]] = None,
    ) -> List[Tuple[float, float]]:
        """
        Kronolojik `(start, end)` kelime aralıklarını çok-bantlı akustik zarfa ve Silero VAD olasılık
        eğrisine göre milisaniye hassasiyetinde kilitler.
        """
        if not spans or analysis is None:
            return list(spans or [])

        rms = getattr(analysis, "rms_envelope", None)
        if rms is None or len(rms) == 0:
            return list(spans)

        hop_sec = float(getattr(analysis, "rms_hop_ms", 10.0)) / 1000.0
        total = float(duration if duration is not None else getattr(analysis, "duration", spans[-1][1]))
        n = len(spans)

        # Çok bantlı zarfları hazırla (testlerde yalnızca rms verilmişse otomatik türet veya güvenli yedek kullan)
        hf_rms = getattr(analysis, "hf_rms_envelope", None)
        zcr = getattr(analysis, "zcr_envelope", None)
        pcm = getattr(analysis, "pcm_samples", None)
        if (hf_rms is None or len(hf_rms) != len(rms)) and pcm is not None and len(pcm) >= int(analysis.sample_rate * 0.02):
            _, hf_rms, zcr = AudioAnalyzer.compute_multiband_envelopes(pcm, sample_rate=analysis.sample_rate)

        has_hf = hf_rms is not None and len(hf_rms) == len(rms)
        has_zcr = zcr is not None and len(zcr) == len(rms)

        vad_probs = getattr(analysis, "vad_probs", None)
        vad_hop_sec = float(getattr(analysis, "vad_hop_ms", 32.0)) / 1000.0
        has_vad = vad_probs is not None and len(vad_probs) > 0
        speech_regions = getattr(analysis, "speech_regions", None) or []

        thresholds = compute_thresholds(analysis)
        if thresholds is None:
            return list(spans)
        global_high, global_low = thresholds
        global_floor_rms = float(np.percentile(rms, 12))
        global_floor_hf = float(np.percentile(hf_rms, 12)) if has_hf else global_floor_rms

        vad_onset_thresh = float(getattr(Config, "JUMPCUT_V4_VAD_ONSET_PROB", 0.32))
        vad_tail_thresh = float(getattr(Config, "JUMPCUT_V4_VAD_TAIL_PROB", 0.24))

        def _vad_at(t_sec: float) -> float:
            if not has_vad:
                return 0.0
            vi = max(0, min(len(vad_probs) - 1, int(t_sec / vad_hop_sec)))
            return float(vad_probs[vi])

        # 0. Kaba küme kırpması + tüm kelimelerde son-yankı ön temizliği
        # (word_refiner Stage-2'nin zero_floor=0.0015 oda yankısı uzatmasını devreye sokmadan yalnızca gerçek kümeyi seçer)
        coarse_spans = cls._coarse_cluster_trim(
            spans=spans,
            analysis=analysis,
            rms=rms,
            hf_rms=hf_rms if has_hf else None,
            zcr=zcr if has_zcr else None,
            vad_at_fn=_vad_at if has_vad else None,
            hop_sec=hop_sec,
            total=total,
            high_thresh=global_high,
            global_floor_rms=global_floor_rms,
            global_floor_hf=global_floor_hf,
            texts=texts,
        )

        # 1. Opsiyonel `stable-ts` (stable_whisper) entegrasyonu:
        # Kuruluysa harici kelime listesini WhisperResult.adjust_by_silence ile ön-sıkılaştır
        coarse_spans = cls._apply_optional_stable_ts(coarse_spans, texts, analysis, vad_probs, vad_hop_sec)

        def _max_vad_in(t0: float, t1: float) -> float:
            if not has_vad or t1 <= t0:
                return _vad_at(t0)
            v0 = max(0, int(t0 / vad_hop_sec))
            v1 = min(len(vad_probs), int(np.ceil(t1 / vad_hop_sec)) + 1)
            if v1 <= v0:
                return _vad_at(t0)
            return float(np.max(vad_probs[v0:v1]))

        def _in_vad_region(t_sec: float, pad: float = 0.06) -> bool:
            for reg in speech_regions:
                if reg.start - pad <= t_sec <= reg.end + pad:
                    return True
            return False

        # --- AŞAMA 2: TÜM KELİMELERDE (KISA <= 0.65s DAHİL) İLERİ VE GERİ ONSET KİLİDİ ---
        onset_locked: List[Tuple[float, float]] = []
        for i, (ws, we) in enumerate(coarse_spans):
            orig_ws, orig_we = spans[i]
            prev_we = onset_locked[-1][1] if onset_locked else 0.0
            gap_before = ws - prev_we
            word_dur = we - ws

            s_idx = max(0, int(ws / hop_sec))
            e_idx = min(len(rms), max(s_idx + 1, int(np.ceil(we / hop_sec))))
            w_rms = rms[s_idx:e_idx]
            w_peak_rms = float(np.max(w_rms)) if len(w_rms) > 0 else global_high
            w_peak_hf = float(np.max(hf_rms[s_idx:e_idx])) if (has_hf and e_idx > s_idx) else w_peak_rms

            # Yerel ön-sessizlik tabanı
            pre_s = max(0, int(max(0.0, prev_we + 0.03) / hop_sec))
            pre_e = min(len(rms), max(pre_s + 1, int(min(we - 0.05, ws + 0.35) / hop_sec)))
            if pre_e - pre_s >= 5:
                local_floor_rms = float(np.percentile(rms[pre_s:pre_e], 20))
                local_floor_hf = float(np.percentile(hf_rms[pre_s:pre_e], 20)) if has_hf else local_floor_rms
            else:
                local_floor_rms = global_floor_rms
                local_floor_hf = global_floor_hf

            onset_rms_th = max(0.0045, local_floor_rms * 3.0, local_floor_rms + 0.13 * max(0.0, w_peak_rms - local_floor_rms))
            onset_hf_th = max(0.0028, local_floor_hf * 3.0, local_floor_hf + 0.12 * max(0.0, w_peak_hf - local_floor_hf))

            new_ws = ws

            # 2A. İLERİ DOĞRU SIKIŞTIRMA (Whisper erken başlama / nefes boşluğu temizliği):
            # Kısa kelimeler ('Ve', 'Ama', 'Bu', 'Şimdi') dahil, önünde duraklama (i==0 veya gap>=0.18s)
            # veya uzun süre (>0.50s) varsa kelimenin başındaki ölü sessizliği ileri doğru kırp!
            if (i == 0 or gap_before >= 0.18 or word_dur >= 0.50) and word_dur > 0.12:
                max_trim_idx = max(s_idx, e_idx - int(cls.MIN_WORD_DUR_SEC / hop_sec))
                has_strong_vad_in_word = has_vad and (_max_vad_in(ws, we) >= vad_onset_thresh)

                def _is_contiguous_to_vad(start_k: int, max_look_sec: float) -> bool:
                    """start_k karesinden ilk VAD>=vad_onset_thresh karesine kadar >=30ms ölü boşluk olmadığını doğrular."""
                    end_t = min(we + 0.08, start_k * hop_sec + max_look_sec)
                    if _max_vad_in(start_k * hop_sec, end_t) < vad_onset_thresh:
                        return False
                    # İlk VAD>=vad_onset_thresh anını bul
                    first_vad_t = end_t
                    probe_t = start_k * hop_sec
                    while probe_t <= end_t:
                        if _vad_at(probe_t) >= vad_onset_thresh:
                            first_vad_t = probe_t
                            break
                        probe_t += 0.016
                    end_k = min(len(rms), int(np.ceil(first_vad_t / hop_sec)) + 1)
                    consec_dead = 0
                    for m in range(start_k, end_k):
                        is_dead = rms[m] < local_floor_rms * 2.0 and (not has_hf or hf_rms[m] < local_floor_hf * 2.2)
                        if is_dead:
                            consec_dead += 1
                            if consec_dead >= 3:  # >= 30ms tam sessizlik çukuru -> bu bir ayrık nefestir!
                                return False
                        else:
                            consec_dead = 0
                    return True

                found_onset_idx: Optional[int] = None
                strong_vocal_rms_th = max(0.016, local_floor_rms * 6.0, w_peak_rms * 0.18)
                for k in range(s_idx, max_trim_idx + 1):
                    t_k = k * hop_sec
                    if has_strong_vad_in_word:
                        # 0) Silero VAD LSTM Isınma Koruması (kesintisiz yüksek genlik -> VAD karesine kopmadan bağlanmalı):
                        if rms[k] >= strong_vocal_rms_th and _is_contiguous_to_vad(k, 0.45):
                            found_onset_idx = k
                            break
                        # 1) Doğrudan vokal fonasyon başladı mı?
                        if _vad_at(t_k) >= vad_onset_thresh and (
                            rms[k] >= local_floor_rms * 1.8 or (has_hf and hf_rms[k] >= local_floor_hf * 2.0)
                        ):
                            found_onset_idx = k
                            break
                        # 2) Vokal fonasyona kesintisiz (<= 180ms) bağlanan ötümsüz ünsüz (/ş, s, ç, p, t, k, f, h/):
                        is_cons_energy = (
                            rms[k] >= onset_rms_th
                            or (has_hf and hf_rms[k] >= onset_hf_th and (not has_zcr or zcr[k] >= 0.12))
                        )
                        if is_cons_energy and _is_contiguous_to_vad(k, 0.18):
                            found_onset_idx = k
                            break
                    else:
                        # VAD olasılığı yoksa veya fısıltı kelimesiyse çok-bantlı enerji eşiği kullan
                        if rms[k] >= onset_rms_th or (has_hf and hf_rms[k] >= onset_hf_th):
                            found_onset_idx = k
                            break

                if found_onset_idx is not None and found_onset_idx > s_idx + 1:
                    # Gerçek akustik başlangıca tam kilitle (55ms güvenlik/kapanma payı SilenceDetector.detect_v4 tarafından tek seferde eklenir)
                    candidate_ws = max(ws, found_onset_idx * hop_sec - 0.005)
                    if we - candidate_ws >= cls.MIN_WORD_DUR_SEC:
                        new_ws = candidate_ws

            # 2B. GERİ DOĞRU ATAK KORUMASI (Whisper kelimeye geç girdiyse ilk ünsüzü kurtar):
            # Yalnızca kesintisiz fonasyon/ünsüz varsa geri yürü; >= 40ms boşluk aşarak nefese birleşme!
            head_floor = max(prev_we + 0.015, orig_ws - cls.MAX_HEAD_EXTEND_SEC, 0.0)
            if new_ws > head_floor + hop_sec:
                cur_idx = int(new_ws / hop_sec) - 1
                min_idx = int(np.ceil(head_floor / hop_sec))
                dips = 0
                best_back_ws = new_ws
                while cur_idx >= min_idx:
                    t_c = cur_idx * hop_sec
                    active_back = (
                        (has_vad and _vad_at(t_c) >= vad_onset_thresh)
                        or (
                            rms[cur_idx] >= max(0.016, local_floor_rms * 6.0, w_peak_rms * 0.18)
                            and (not has_vad or _max_vad_in(t_c, min(we + 0.06, t_c + 0.42)) >= vad_onset_thresh)
                        )
                        or (
                            (rms[cur_idx] >= onset_rms_th * 0.85 or (has_hf and hf_rms[cur_idx] >= onset_hf_th * 0.90 and (not has_zcr or zcr[cur_idx] >= 0.14)))
                            and (not has_vad or _max_vad_in(t_c, min(we + 0.05, t_c + 0.22)) >= vad_onset_thresh)
                        )
                    )
                    if active_back:
                        dips = 0
                        best_back_ws = cur_idx * hop_sec
                    else:
                        dips += 1
                        if dips > 2:  # En fazla 20ms mikro-çukur köprülenir; ayrık nefese atlanmaz!
                            break
                    cur_idx -= 1
                new_ws = min(new_ws, best_back_ws)

            onset_locked.append((round(new_ws, 3), round(max(new_ws + 0.05, we), 3)))

        # --- AŞAMA 3: YEREL PROSODIC DECLINATION + TÜRKÇE ÖTÜMSÜZ ÜNSÜZ KUYRUK KİLİDİ + GERİYE YANKI KIRPMA ---
        final_spans: List[Tuple[float, float]] = []
        max_closure_frames = int(round(cls.MAX_TAIL_CLOSURE_BRIDGE_SEC / hop_sec))

        for i, (ws, we) in enumerate(onset_locked):
            orig_we = spans[i][1]
            next_ws = onset_locked[i + 1][0] if i < n - 1 else total
            gap_after = next_ws - we
            new_we = we

            w_s_idx = max(0, int(ws / hop_sec))
            w_e_idx = min(len(rms), max(w_s_idx + 1, int(np.ceil(we / hop_sec))))
            w_peak_rms = float(np.max(rms[w_s_idx:w_e_idx])) if w_e_idx > w_s_idx else global_high
            w_peak_hf = float(np.max(hf_rms[w_s_idx:w_e_idx])) if (has_hf and w_e_idx > w_s_idx) else w_peak_rms

            # 1) Cümlenin son 1.2 saniyesindeki YEREL konuşma enerjisini ve kelime tepe genliğini birlikte ölç:
            #    - Kısık/fısıltılı kelimede (örn. w_peak_rms=0.018) eşik otomatik olarak 0.0032'ye iner (hece yutulmaz).
            #    - Gür kelimede (örn. w_peak_rms=0.16) eşik ~0.0105'e çıkarak kelimeden sonraki 0.0015-0.0065
            #      düzeyindeki cılız oda yankısını/nefes kuyruğunu (mavi dip çubukları) tamamen dışarıda bırakır!
            loc_s = max(0, int(max(0.0, ws - 1.20) / hop_sec))
            loc_e = min(len(rms), max(loc_s + 1, int(np.ceil(we / hop_sec))))
            loc_rms_slice = rms[loc_s:loc_e]
            loc_hf_slice = hf_rms[loc_s:loc_e] if has_hf else loc_rms_slice

            gap_s = min(len(rms) - 1, max(0, int(we / hop_sec)))
            gap_e = min(len(rms), max(gap_s + 1, int(min(total, next_ws) / hop_sec)))
            if gap_e - gap_s >= 8:
                local_noise_rms = float(np.percentile(rms[gap_s:gap_e], 20))
                local_noise_hf = float(np.percentile(hf_rms[gap_s:gap_e], 20)) if has_hf else local_noise_rms
            else:
                local_noise_rms = global_floor_rms
                local_noise_hf = global_floor_hf

            active_loc_rms = loc_rms_slice[loc_rms_slice > local_noise_rms * 2.0]
            local_speech_rms = float(np.percentile(active_loc_rms, 55)) if len(active_loc_rms) >= 3 else float(np.max(loc_rms_slice))
            active_loc_hf = loc_hf_slice[loc_hf_slice > local_noise_hf * 2.0]
            local_speech_hf = float(np.percentile(active_loc_hf, 55)) if len(active_loc_hf) >= 3 else float(np.max(loc_hf_slice))

            ref_speech_rms = min(w_peak_rms, local_speech_rms) if w_peak_rms > 0 else local_speech_rms
            ref_speech_hf = min(w_peak_hf, local_speech_hf) if w_peak_hf > 0 else local_speech_hf

            tail_rms_th = max(
                0.0030,
                local_noise_rms * 3.2,
                min(0.0108, local_noise_rms + 0.082 * max(0.0, ref_speech_rms - local_noise_rms)),
            )
            tail_hf_th = max(
                0.0026,
                local_noise_hf * 3.2,
                min(0.0042, local_noise_hf + 0.080 * max(0.0, ref_speech_hf - local_noise_hf)),
            )

            # 3A. İLERİ DOĞRU HECE / KAPANMA / ÖTÜMSÜZ ÜNSÜZ KURTARMA
            if gap_after >= 0.16:
                tail_limit = min(we + cls.MAX_TAIL_EXTEND_SEC, next_ws - 0.030, total)
                idx = max(0, int(we / hop_sec))
                max_idx = min(len(rms), int(tail_limit / hop_sec))
                dips = 0
                last_voiced_or_vad_sec = we

                while idx < max_idx:
                    t_cur = idx * hop_sec
                    v_prob = _vad_at(t_cur)
                    has_min_acoustic = (
                        rms[idx] >= tail_rms_th * 0.85
                        or (
                            has_hf
                            and hf_rms[idx] >= tail_hf_th
                            and ((not has_zcr or zcr[idx] >= 0.16) or hf_rms[idx] >= rms[idx] * 0.55)
                        )
                    )
                    is_vad_active = has_vad and (v_prob >= vad_tail_thresh) and has_min_acoustic
                    is_rms_active = rms[idx] >= tail_rms_th
                    # Türkçe ötümsüz ünsüz kuyruğu (-ş, -s, -k, -t, -p, -ç, -f, -h, -r):
                    # Vokal bitişinden en fazla 220ms sonrasına kadar kesintisiz yüksek frekans sızıcı/patlayıcı enerjisi!
                    is_hf_consonant = (
                        has_hf
                        and (t_cur - last_voiced_or_vad_sec) <= 0.22
                        and hf_rms[idx] >= tail_hf_th
                        and ((not has_zcr or zcr[idx] >= 0.15) or hf_rms[idx] >= rms[idx] * 0.55)
                    )

                    if is_vad_active or is_rms_active:
                        last_voiced_or_vad_sec = (idx + 1) * hop_sec

                    if is_vad_active or is_rms_active or is_hf_consonant:
                        dips = 0
                        new_we = (idx + 1) * hop_sec
                    else:
                        dips += 1
                        # Kelime içi/sonu sessiz ünsüz kapanması köprüsü (/k, t, p, ç/ -> örn. 'yapmış', 'karşılaşmaktayız')
                        allow_bridge = False
                        if dips <= max_closure_frames:
                            rem_end = min(max_idx, idx + 1 + max_closure_frames)
                            if rem_end > idx + 2:
                                rem_t0 = (idx + 1) * hop_sec
                                rem_t1 = rem_end * hop_sec
                                rem_rms = rms[idx + 1 : rem_end]
                                rem_hf = hf_rms[idx + 1 : rem_end] if has_hf else rem_rms
                                has_syllable_after = (
                                    has_vad
                                    and (_max_vad_in(rem_t0, rem_t1) >= max(0.26, vad_tail_thresh + 0.04))
                                    and (
                                        int(np.sum(rem_rms >= tail_rms_th * 0.90)) >= 2
                                        or int(np.sum(rem_hf >= tail_hf_th * 1.30)) >= 2
                                    )
                                )
                                has_energy_after = (
                                    int(np.sum(rem_rms >= tail_rms_th * 1.6)) >= 4
                                    or (
                                        dips <= 16  # <= 160ms kapanma sonrası -k/-t/-p/-ş/-s patlaması veya sızıcısı
                                        and int(np.sum(rem_hf >= tail_hf_th * 1.85)) >= 2
                                        and (_in_vad_region(t_cur, pad=0.10) or rem_t0 <= orig_we + 0.12 or not speech_regions)
                                    )
                                )
                                if has_syllable_after or (has_energy_after and (_in_vad_region(rem_t0, pad=0.05) or not speech_regions)):
                                    allow_bridge = True

                        if not allow_bridge and dips >= 4:  # 40ms boyunca 3 sensör de tamamen sustu -> kelime bitti
                            break
                    idx += 1
            else:
                # Bitişik kelimeler arası hızlı geçiş (yalnızca gerçek fonasyon sürüyorsa ilerlet)
                tail_limit = min(we + 0.18, next_ws - 0.01, total)
                idx = max(0, int(we / hop_sec))
                max_idx = min(len(rms), int(tail_limit / hop_sec))
                dips = 0
                while idx < max_idx:
                    if rms[idx] >= max(global_low, tail_rms_th):
                        dips = 0
                        new_we = (idx + 1) * hop_sec
                    else:
                        dips += 1
                        if dips > 2:
                            break
                    idx += 1

            # 3B. GERİYE DOĞRU CILIZ YANKI / YOK DENECEK KADAR AZ SES KIRPMA (TÜM KELİMELERDE):
            # Whisper kelime sonunu oda yankısının / mikro nefesin içine (100-350ms geç) koymuşsa,
            # gerçek vokal veya ötümsüz ünsüz (-ş, -s, -t, -k, -r, -n) bittiği milisaniyeye geri çek!
            min_end_idx = max(0, int(np.ceil((ws + cls.MIN_WORD_DUR_SEC) / hop_sec)))
            cur_end_idx = min(len(rms) - 1, int(round(new_we / hop_sec)) - 1)
            vad_strong_back_rms = max(0.0028, min(0.0095, ref_speech_rms * 0.072))
            while cur_end_idx >= min_end_idx:
                t_b = cur_end_idx * hop_sec
                is_real_vocal = rms[cur_end_idx] >= tail_rms_th
                is_real_vad = (
                    has_vad
                    and (_vad_at(t_b) >= max(0.32, vad_tail_thresh + 0.08))
                    and rms[cur_end_idx] >= vad_strong_back_rms
                )
                is_real_hf_cons = (
                    has_hf
                    and hf_rms[cur_end_idx] >= tail_hf_th
                    and ((not has_zcr or zcr[cur_end_idx] >= 0.16) or hf_rms[cur_end_idx] >= rms[cur_end_idx] * 0.55)
                )
                if is_real_vocal or is_real_vad or is_real_hf_cons:
                    new_we = (cur_end_idx + 1) * hop_sec
                    break
                cur_end_idx -= 1
            else:
                new_we = max(ws + cls.MIN_WORD_DUR_SEC, min_end_idx * hop_sec)

            new_we = max(ws + 0.05, new_we)
            if i < n - 1 and new_we > next_ws - 0.005:
                new_we = max(ws + 0.04, next_ws - 0.005)
            final_spans.append((round(ws, 3), round(new_we, 3)))

        return final_spans

    @classmethod
    def _coarse_cluster_trim(
        cls,
        spans: List[Tuple[float, float]],
        analysis: AudioAnalysis,
        rms: np.ndarray,
        hf_rms: Optional[np.ndarray],
        zcr: Optional[np.ndarray],
        vad_at_fn,
        hop_sec: float,
        total: float,
        high_thresh: float,
        global_floor_rms: float,
        global_floor_hf: float,
        texts: Optional[List[str]] = None,
    ) -> List[Tuple[float, float]]:
        """
        1) > 0.65s şişkin Whisper kelimelerinde gerçek konuşma kümesini seçer (word_refiner Stage-2'nin
           -56dB oda yankısı uzatmasını çalıştırmaz).
        2) Tüm kelimelerde (<= 0.65s kısa kelimeler dahil) kelime sonuna yapışmış yok denecek kadar cılız
           oda yankısını ön-temizler; böylece yapışık kelimeler (w1.end == w2.start) arasındaki gerçek
           boşluk AŞAMA 2 (Onset Kilidi) öncesinde görünür hale gelir.
        """
        n = len(spans)
        expected_lens: Optional[List[float]] = None
        if texts is not None and len(texts) == n:
            expected_lens = [max(0.25, 0.06 * sum(ch.isalpha() for ch in (t or ""))) for t in texts]

        cluster_margin = 0.035
        trimmed: List[Tuple[float, float]] = []

        for i, (ws, we) in enumerate(spans):
            c_ws, c_we = ws, we
            if (we - ws) > LONG_WORD_SEC:
                s_idx = max(0, int(ws / hop_sec))
                e_idx = min(len(rms), int(we / hop_sec))
                w_rms = rms[s_idx:e_idx]
                merged = _speech_clusters(w_rms, high_thresh, hop_sec) if len(w_rms) else []
                if merged:
                    if len(merged) == 1:
                        best_s, best_e = merged[0]
                    else:
                        prev_end = spans[i - 1][1] if i > 0 else 0.0
                        next_start = spans[i + 1][0] if i < n - 1 else total
                        dist_prev = abs(ws - prev_end)
                        dist_next = abs(next_start - we)
                        c0_dur = (merged[0][1] - merged[0][0]) * hop_sec
                        cl_dur = (merged[-1][1] - merged[-1][0]) * hop_sec
                        max_internal_gap = max(
                            (merged[k + 1][0] - merged[k][1]) * hop_sec
                            for k in range(len(merged) - 1)
                        )
                        total_span_dur = (merged[-1][1] - merged[0][0]) * hop_sec

                        if max_internal_gap <= 0.30 and total_span_dur <= 1.65:
                            if dist_prev <= 0.15 and c0_dur < 0.26 and (merged[-1][1] - merged[1][0]) * hop_sec >= 0.25:
                                best_s, best_e = merged[1][0], merged[-1][1]
                            else:
                                best_s, best_e = merged[0][0], merged[-1][1]
                        elif dist_prev <= 0.15 and c0_dur >= 0.15:
                            best_s, best_e = merged[0]
                        elif dist_next <= 0.15 and cl_dur >= 0.15:
                            best_s, best_e = merged[-1]
                        elif c0_dur < 0.14 and (merged[1][0] - merged[0][1]) * hop_sec >= 0.28:
                            best_s, best_e = merged[-1]
                        elif cl_dur < 0.22 and (merged[-1][0] - merged[-2][1]) * hop_sec >= 0.30:
                            best_s, best_e = merged[0]
                        else:
                            best_s, best_e = max(merged, key=lambda c: c[1] - c[0])

                        if expected_lens is not None:
                            expected = expected_lens[i]
                            picked_dur = (best_e - best_s) * hop_sec
                            if picked_dur < 0.45 * expected:
                                fitting = [c for c in merged if (c[1] - c[0]) * hop_sec >= 0.55 * expected]
                                if fitting:
                                    best_s, best_e = min(fitting, key=lambda c: abs((c[1] - c[0]) * hop_sec - expected))

                    cand_ws = max(ws, ws + best_s * hop_sec - cluster_margin)
                    cand_we = min(we, ws + (best_e + 1) * hop_sec + cluster_margin)
                    if cand_we > cand_ws + 0.04:
                        c_ws, c_we = cand_ws, cand_we

            # Tüm kelimelerde (kısa kelimeler dahil) kelime sonundaki yok denecek kadar cılız yankıyı geri kırp
            if (c_we - c_ws) > cls.MIN_WORD_DUR_SEC + 0.03:
                si = max(0, int(c_ws / hop_sec))
                ei = min(len(rms), max(si + 1, int(np.ceil(c_we / hop_sec))))
                wp_rms = float(np.max(rms[si:ei])) if ei > si else high_thresh
                pre_tail_rms_th = max(0.0030, global_floor_rms * 3.0, min(0.0098, wp_rms * 0.072))
                pre_tail_hf_th = max(0.0026, global_floor_hf * 3.0)
                min_ei = max(si + 1, int(np.ceil((c_ws + cls.MIN_WORD_DUR_SEC) / hop_sec)))
                k = ei - 1
                while k >= min_ei:
                    r_ok = rms[k] >= pre_tail_rms_th
                    hf_ok = (
                        hf_rms is not None
                        and hf_rms[k] >= pre_tail_hf_th
                        and ((zcr is None or zcr[k] >= 0.16) or hf_rms[k] >= rms[k] * 0.55)
                    )
                    v_ok = (
                        vad_at_fn is not None
                        and vad_at_fn(k * hop_sec) >= 0.30
                        and rms[k] >= max(0.0026, min(0.0085, wp_rms * 0.060))
                    )
                    if r_ok or hf_ok or v_ok:
                        c_we = min(we, (k + 1) * hop_sec)
                        break
                    k -= 1

            trimmed.append((round(c_ws, 3), round(max(c_ws + 0.05, c_we), 3)))

        return trimmed

    @classmethod
    def _apply_optional_stable_ts(
        cls,
        spans: List[Tuple[float, float]],
        texts: Optional[List[str]],
        analysis: AudioAnalysis,
        vad_probs: Optional[np.ndarray],
        vad_hop_sec: float,
    ) -> List[Tuple[float, float]]:
        """
        Ortamda `stable_whisper` (`stable-ts`) kuruluysa ve ham PCM verisi mevcutsa
        `WhisperResult.adjust_by_silence` çalıştırır. Kelime sonlarını erken kırpmaması için
        yalnızca VAD tarafından sessiz olduğu doğrulanan başlangıç daraltmalarını kabul eder.
        """
        pcm = getattr(analysis, "pcm_samples", None)
        if (
            pcm is None
            or len(pcm) < 3200
            or texts is None
            or len(texts) != len(spans)
            or importlib.util.find_spec("stable_whisper") is None
        ):
            return spans

        try:
            import stable_whisper  # type: ignore

            word_dicts = [
                {
                    "word": f" {t.strip()}",
                    "start": float(s),
                    "end": float(e),
                    "probability": 1.0,
                }
                for (s, e), t in zip(spans, texts)
            ]
            res = stable_whisper.WhisperResult([word_dicts])
            res.adjust_by_silence(
                audio=pcm.astype(np.float32),
                vad=False,  # Silero ONNX vad_probs kontrolünü biz doğrudan 32ms çözünürlükle uyguluyoruz
                q_levels=20,
                k_size=5,
                min_word_dur=cls.MIN_WORD_DUR_SEC,
                verbose=False,
            )
            adj_words = res.all_words()
            if len(adj_words) != len(spans):
                return spans

            merged: List[Tuple[float, float]] = []
            has_vad = vad_probs is not None and len(vad_probs) > 0
            for (orig_s, orig_e), aw in zip(spans, adj_words):
                cand_s = float(getattr(aw, "start", orig_s))
                cand_e = float(getattr(aw, "end", orig_e))
                # Başlangıç daraltmasını yalnızca daraltılan bölgede VAD konuşma görmüyorsa kabul et
                use_s = orig_s
                if cand_s > orig_s + 0.02 and (orig_e - cand_s) >= cls.MIN_WORD_DUR_SEC:
                    if not has_vad:
                        use_s = cand_s
                    else:
                        v0 = max(0, int(orig_s / vad_hop_sec))
                        v1 = min(len(vad_probs), int(np.ceil(cand_s / vad_hop_sec)))
                        if v1 <= v0 or float(np.max(vad_probs[v0:v1])) < 0.26:
                            use_s = cand_s
                # Bitiş genişletmesini kabul et, ancak erken kesmeyi asla kabul etme (Üçlü Kilit korur)
                use_e = max(orig_e, cand_e)
                merged.append((round(use_s, 3), round(use_e, 3)))
            return merged
        except Exception as ex:
            logger.debug(f"Opsiyonel stable-ts ön-hizalama atlandı: {ex}")
            return spans

    @classmethod
    def refine_retake_cuts(
        cls,
        retake_cuts: List,
        all_words: Optional[List],
        analysis: Optional[AudioAnalysis],
    ) -> List:
        """
        Retake ('smart_retake' / 'uncertain_retake') kesimlerinin başlangıç ve bitiş sınırlarını
        çok-bantlı akustik zarf (`RMS + 3*HF_RMS + ZCR + Silero VAD`) ile genişleterek tam sessizlik
        çukuruna (valley) oturtur.

        Çözdüğü sorun:
        Whisper iptal edilen bir kelimenin ('felsefi...') başlangıcını ünlü harften ('e' -> 82.48s)
        başlattığında dışarıda kalan ötümsüz ünsüz ('ffff' -> 82.42s-82.48s, düşük RMS ama yüksek HF ve ZCR)
        korunan klibin sonuna sızıyordu. Bu metot korunan komşu kelimenin gerçek bitişine asla taşmadan
        retake kesimini sessizlik çukuruna (örn. 82.38s) kadar geriye/ileriye genişletir.
        """
        if not retake_cuts or analysis is None:
            return list(retake_cuts or [])

        rms = getattr(analysis, "rms_envelope", None)
        if rms is None or len(rms) == 0:
            return list(retake_cuts)

        hop = float(getattr(analysis, "rms_hop_ms", 10.0)) / 1000.0
        total_dur = float(getattr(analysis, "duration", len(rms) * hop))

        hf_rms = getattr(analysis, "hf_rms_envelope", None)
        zcr = getattr(analysis, "zcr_envelope", None)
        pcm = getattr(analysis, "pcm_samples", None)
        if (hf_rms is None or len(hf_rms) != len(rms)) and pcm is not None and len(pcm) >= int(analysis.sample_rate * 0.02):
            _, hf_rms, zcr = AudioAnalyzer.compute_multiband_envelopes(pcm, sample_rate=analysis.sample_rate)

        has_hf = hf_rms is not None and len(hf_rms) == len(rms)
        has_zcr = zcr is not None and len(zcr) == len(rms)
        vad_probs = getattr(analysis, "vad_probs", None)
        vad_hop = float(getattr(analysis, "vad_hop_ms", 32.0)) / 1000.0
        has_vad = vad_probs is not None and len(vad_probs) > 0

        comb_env = rms + (3.0 * hf_rms if has_hf else 0.0)

        # Korunan (retake dışı) kelimeleri çıkar ve gerçek akustik sınırlarını bul
        rt_ranges = [(float(c.start), float(c.end)) for c in retake_cuts if float(c.end) > float(c.start)]
        parsed_kept: List[Tuple[float, float, str]] = []
        for w in (all_words or []):
            ws = float(w.get("start", 0.0) if isinstance(w, dict) else getattr(w, "start", 0.0))
            we = float(w.get("end", 0.0) if isinstance(w, dict) else getattr(w, "end", 0.0))
            wt = str(w.get("word", "") if isinstance(w, dict) else getattr(w, "word", "")).strip()
            if not wt or we < ws:
                continue
            w_mid = 0.5 * (ws + we)
            in_rt = any((rs - 0.04 <= ws and we <= re + 0.04) or (rs - 0.015 <= w_mid <= re + 0.015) for rs, re in rt_ranges)
            if not in_rt:
                parsed_kept.append((ws, we, wt))

        parsed_kept.sort(key=lambda x: x[0])
        if parsed_kept:
            ref_kept_spans = cls.refine_spans(
                [(s, e) for s, e, _ in parsed_kept],
                analysis=analysis,
                duration=total_dur,
                texts=[t for _, _, t in parsed_kept],
            )
            # (orig_s, orig_e, ref_s, ref_e, word_text) olarak sakla:
            # Böylece ref_e retake sızıntısının içine uzansa bile orig_e koruma duvarı asla kaybolmaz!
            kept_words = [
                (os_, oe_, rs, re, wt)
                for (os_, oe_, wt), (rs, re) in zip(parsed_kept, ref_kept_spans)
            ]
        else:
            kept_words = []

        def _vad_at(t_s: float) -> float:
            if not has_vad:
                return 0.0
            vi = max(0, min(len(vad_probs) - 1, int(t_s / vad_hop)))
            return float(vad_probs[vi])

        expanded_count = 0
        for c in retake_cuts:
            rsn = str(getattr(c, "reason", "") or "")
            if "retake" not in rsn:
                continue

            cs = float(c.start)
            ce = float(c.end)
            orig_cs, orig_ce = cs, ce

            # --- 1) SOL SINIR (Retake Başlangıcındaki /f, s, ş, ç, k, p, t, h/ ve Nefes Sızıntısını Yut) ---
            prev_kw = max(
                (kw for kw in kept_words if 0.5 * (kw[0] + kw[1]) < cs),
                key=lambda kw: kw[1],
                default=None,
            )
            if prev_kw is not None and (cs - prev_kw[1]) <= 0.60:
                # Korunan kelimenin orijinal bitişinin (orig_e + 20ms) gerisine ASLA geçme!
                eff_pw_end = prev_kw[3] if prev_kw[3] <= cs - 0.02 else prev_kw[1]
                pw_safe_end = min(cs, max(prev_kw[1], eff_pw_end)) + 0.020
                search_s = max(pw_safe_end, cs - 0.42)
            else:
                search_s = max(0.0, cs - 0.35)

            if cs - search_s >= 0.020:
                i0 = max(0, int(search_s / hop))
                i1 = min(len(comb_env), int(np.ceil(cs / hop)) + 1)
                if i1 - i0 >= 2:
                    sub_comb = comb_env[i0:i1]
                    v_rel = int(np.argmin(sub_comb))
                    v_idx = i0 + v_rel
                    valley_t = v_idx * hop
                    valley_comb = float(comb_env[v_idx])
                    valley_hf = float(hf_rms[v_idx]) if has_hf else float(rms[v_idx])
                    valley_rms = float(rms[v_idx])

                    # Sessizlik çukuru (valley) ile cs arasında retake kelimesine ait ünsüz/ses enerjisi başlamış mı?
                    has_retake_onset_leak = False
                    for k in range(v_idx + 1, min(len(comb_env), i1 + 1)):
                        t_k = k * hop
                        if (
                            comb_env[k] >= max(0.0026, valley_comb * 2.2)
                            or (has_zcr and has_hf and zcr[k] >= 0.24 and hf_rms[k] >= max(0.0012, valley_hf * 2.4))
                            or (has_vad and _vad_at(t_k) >= 0.15 and rms[k] >= max(0.0018, valley_rms * 1.8))
                        ):
                            has_retake_onset_leak = True
                            break

                    if has_retake_onset_leak and (cs - valley_t) >= 0.015:
                        cs = round(valley_t, 3)

            # --- 2) SAĞ SINIR (Retake Sonundaki Yarıda Kesilmiş Ünsüz / İç Çekme Kuyruğunu Yut) ---
            next_kw = min(
                (kw for kw in kept_words if 0.5 * (kw[0] + kw[1]) > ce),
                key=lambda kw: kw[0],
                default=None,
            )
            if next_kw is not None and (next_kw[0] - ce) <= 0.60:
                eff_nw_start = next_kw[2] if next_kw[2] >= ce + 0.02 else next_kw[0]
                nw_safe_start = max(ce, min(next_kw[0], eff_nw_start)) - 0.055
                search_e = min(nw_safe_start, ce + 0.42)
            else:
                search_e = min(total_dur, ce + 0.35)

            if search_e - ce >= 0.020:
                j0 = max(0, int(ce / hop))
                j1 = min(len(comb_env), int(np.ceil(search_e / hop)) + 1)
                if j1 - j0 >= 2:
                    sub_comb_r = comb_env[j0:j1]
                    # En sağdaki düşük enerjili çukuru tercih et ki sönümlenen tüm retake kuyruğu yutulsun
                    min_val_r = float(np.min(sub_comb_r))
                    quiet_candidates = np.where(sub_comb_r <= max(min_val_r * 1.35, min_val_r + 0.0008))[0]
                    vr_rel = int(quiet_candidates[0]) if len(quiet_candidates) > 0 else int(np.argmin(sub_comb_r))
                    vr_idx = j0 + vr_rel
                    valley_tr = vr_idx * hop
                    valley_comb_r = float(comb_env[vr_idx])
                    valley_hf_r = float(hf_rms[vr_idx]) if has_hf else float(rms[vr_idx])

                    has_retake_tail_leak = False
                    for k in range(j0, vr_idx):
                        if (
                            comb_env[k] >= max(0.0026, valley_comb_r * 2.2)
                            or (has_zcr and has_hf and zcr[k] >= 0.24 and hf_rms[k] >= max(0.0012, valley_hf_r * 2.4))
                        ):
                            has_retake_tail_leak = True
                            break

                    if has_retake_tail_leak and (valley_tr - ce) >= 0.015:
                        ce = round(valley_tr, 3)

            if abs(cs - orig_cs) >= 0.010 or abs(ce - orig_ce) >= 0.010:
                c.start = round(cs, 3)
                c.end = round(max(cs + 0.03, ce), 3)
                expanded_count += 1

        if expanded_count > 0:
            logger.info(f"🛡️ HybridWordAligner: {expanded_count} retake kesim sınırı sessizlik çukuruna genişletildi (ünsüz sızıntısı önlendi).")

        return retake_cuts

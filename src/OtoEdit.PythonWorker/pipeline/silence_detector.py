"""
OtoEdit Jump-Cut & Sessizlik Algılama Motoru (v2 / v3)
- Silero VAD konuşma bölgeleri referans alınır.
- 300ms'den kısa yetim konuşma adaları birleştirilerek mikro-klipler/çıtırtılar önlenir.
- Doğal nefes araları (JUMPCUT_MIN_SILENCE_MS) korunur.
- Konuşma başı/sonu için içe padding (JUMPCUT_PAD_MS) uygulanır.
- Kelime zamanları varsa Sıfır-Taban (Zero-Floor) Sönümlenme Takipçisi ve GUARD_MS ile mutlak kelime koruması sağlanır.
- Tık/patlama seslerini önlemek için kenarlar RMS lokal minimumuna (Adım 6.5) oturtulur.
"""

from pathlib import Path
from typing import List, Tuple, Optional, Any
import numpy as np

from config import Config
from models.edl_model import CutItem
from pipeline.audio_analysis import AudioAnalysis, AudioAnalyzer, SpeechRegion
from pipeline.hybrid_word_aligner import HybridWordAligner
from pipeline.word_refiner import compute_thresholds, compute_zero_floor, refine_word_boundaries
from utils.logger import get_logger

logger = get_logger("SilenceDetector")


class SilenceDetector:
    """Videodaki veya sesteki uzun sessizlikleri (jump-cut) tespit eden motor."""

    def __init__(
        self,
        min_silence_len: int = 0,
        silence_thresh: int = 0,
        padding_sec: float = 0.0,
        pad_lead_sec: float = 0.0,
        pad_trailing_sec: float = 0.0,
        engine: str = None
    ):
        self.engine = engine or Config.JUMPCUT_ENGINE
        self._explicit_min_silence_ms = min_silence_len if (min_silence_len and min_silence_len > 0) else None
        self.min_silence_ms = min_silence_len or Config.JUMPCUT_MIN_SILENCE_MS

        default_lead = getattr(Config, "JUMPCUT_PAD_LEAD_MS", 350) / 1000.0
        default_trailing = getattr(Config, "JUMPCUT_PAD_TRAILING_MS", 200) / 1000.0

        if padding_sec > 0:
            self._pad_lead_sec = pad_lead_sec if pad_lead_sec > 0 else padding_sec
            self._pad_trailing_sec = pad_trailing_sec if pad_trailing_sec > 0 else padding_sec
        else:
            self._pad_lead_sec = pad_lead_sec if pad_lead_sec > 0 else default_lead
            self._pad_trailing_sec = pad_trailing_sec if pad_trailing_sec > 0 else default_trailing

        self.word_guard_sec = Config.JUMPCUT_WORD_GUARD_MS / 1000.0
        self.min_island_sec = Config.JUMPCUT_MIN_ISLAND_MS / 1000.0

        # Legacy pydub parametreleri
        self.legacy_silence_thresh = silence_thresh or Config.SILENCE_THRESH_DBFS
        self.legacy_min_silence_len = min_silence_len or Config.SILENCE_MIN_LEN_MS

    @property
    def pad_lead_sec(self) -> float:
        return self._pad_lead_sec

    @pad_lead_sec.setter
    def pad_lead_sec(self, val: float):
        self._pad_lead_sec = val

    @property
    def pad_trailing_sec(self) -> float:
        return self._pad_trailing_sec

    @pad_trailing_sec.setter
    def pad_trailing_sec(self, val: float):
        self._pad_trailing_sec = val

    @property
    def pad_sec(self) -> float:
        return self._pad_trailing_sec

    @pad_sec.setter
    def pad_sec(self, val: float):
        self._pad_trailing_sec = val
        self._pad_lead_sec = val

    def detect(
        self,
        audio_path: str,
        analysis: Optional[AudioAnalysis] = None,
        transcript_words: Optional[List[Any]] = None,
        existing_cuts: Optional[List[CutItem]] = None
    ) -> List[CutItem]:
        """Sessiz kesim bölgelerini döner (v4, v3, v2 veya legacy motoru ile)."""
        if self.engine == "legacy":
            return self._detect_legacy(audio_path)

        if transcript_words and len(transcript_words) >= 2:
            if self.engine == "v4":
                return self.detect_v4(
                    audio_path=audio_path,
                    analysis=analysis,
                    transcript_words=transcript_words,
                    existing_cuts=existing_cuts,
                )
            return self.detect_v3(
                audio_path,
                analysis=analysis,
                transcript_words=transcript_words,
                existing_cuts=existing_cuts
            )

        return self.detect_v2(audio_path, analysis=analysis, transcript_words=transcript_words)

    def detect_v4(
        self,
        audio_path: Optional[str] = None,
        analysis: Optional[AudioAnalysis] = None,
        transcript_words: Optional[List[Any]] = None,
        existing_cuts: Optional[List[CutItem]] = None,
    ) -> List[CutItem]:
        """
        Jump-Cut v4: Hibrit Sıfır-Hata Kesim Motoru (HybridWordAligner + Silero VAD v6 + HF-Spectral)
        1. Tüm korunan kelimeler HybridWordAligner ile gerçek ilk foneme (kısa <=0.65s kelimeler dahil)
           ve yerel cümle sonu + 2.5-7.5 kHz Türkçe ötümsüz ünsüz bitişine kilitlenir.
        2. Cümle sonlarında Üçlü Kilit + doğal sönümlenme (145ms Release), cümle içi duraksamalarda
           65ms akıcı çıkış ve tüm klip başlarında nefeslerden arındırılmış sıkı 55ms giriş (Attack) bırakılır.
        3. Retake-Silence Seam Fusion: Bir retake kesimi ile komşu korunan kelimeler arasında kalan
           < 0.42s sahipsiz ölü boşluklar otomatik olarak kesime dahil edilir (dikiş sonrası sıfır boşluk).
        4. Kenarlar 1ms hassasiyetle (round(..., 3)) yalnızca sessizliğin içine doğru minimum enerjiye yaslanır.
        """
        if analysis is None:
            if not audio_path:
                raise ValueError("detect_v4 için ya audio_path ya da analysis nesnesi verilmelidir.")
            analyzer = AudioAnalyzer()
            analysis = analyzer.analyze(audio_path)

        if not transcript_words or len(transcript_words) < 2:
            logger.info("Transkript kelimeleri yetersiz, v2 VAD fallback çalışıyor...")
            return self.detect_v2(audio_path, analysis=analysis, transcript_words=transcript_words)

        all_parsed: List[Tuple[float, float, str]] = []
        for w in transcript_words:
            if isinstance(w, dict):
                ws = float(w.get("start", 0.0))
                we = float(w.get("end", 0.0))
                wt = str(w.get("word", "")).strip()
            else:
                ws = float(getattr(w, "start", 0.0))
                we = float(getattr(w, "end", 0.0))
                wt = str(getattr(w, "word", "")).strip()
            if wt and we >= ws:
                all_parsed.append((ws, we, wt))

        all_parsed.sort(key=lambda x: x[0])

        rt_cuts = existing_cuts or []
        rt_intervals = self._merge_intervals([(float(c.start), float(c.end)) for c in rt_cuts if float(c.end) > float(c.start)])

        preserved_words: List[Tuple[float, float, str]] = []
        for ws, we, wt in all_parsed:
            w_mid = (ws + we) * 0.5
            in_rt = any(
                (s - 0.05 <= ws and we <= e + 0.05) or (s - 0.02 <= w_mid <= e + 0.02)
                for s, e in rt_intervals
            )
            if not in_rt:
                preserved_words.append((ws, we, wt))

        if getattr(analysis, "rms_envelope", None) is not None and len(analysis.rms_envelope) > 0 and preserved_words:
            raw_spans = [(ws, we) for ws, we, _ in preserved_words]
            raw_texts = [wt for _, _, wt in preserved_words]
            refined_spans = HybridWordAligner.refine_spans(
                raw_spans,
                analysis,
                duration=getattr(analysis, "duration", None),
                texts=raw_texts,
            )
            clamped_preserved: List[Tuple[float, float, str]] = []
            for (orig_s, orig_e, wt), (r_s, r_e) in zip(preserved_words, refined_spans):
                for rts, rte in rt_intervals:
                    # Kelime sonu mevcut (manuel veya retake) kesimin içine uzanıyorsa tam kesim başına kenetle
                    if r_s < rts - 0.02 and r_e > rts:
                        r_e = max(r_s + 0.04, rts)
                    elif orig_e <= rts + 0.04 and r_e > rts:
                        r_e = max(orig_s + 0.04, rts - 0.005)
                    # Kelime başı mevcut kesimin içinden başlıyorsa tam kesim sonuna kenetle
                    if r_e > rte + 0.02 and r_s < rte:
                        r_s = min(r_e - 0.04, rte)
                    elif orig_s >= rte - 0.04 and r_s < rte:
                        r_s = min(r_e - 0.04, rte + 0.005)
                clamped_preserved.append((r_s, max(r_s + 0.04, r_e), wt))
            preserved_words = clamped_preserved

        if len(preserved_words) < 2:
            return self.detect_v2(audio_path, analysis=analysis, transcript_words=transcript_words)

        if self._explicit_min_silence_ms is not None:
            sent_min_gap = max(0.25, self._explicit_min_silence_ms / 1000.0)
            clause_min_gap = (
                sent_min_gap
                if self._explicit_min_silence_ms > 750
                else min(sent_min_gap, float(getattr(Config, "JUMPCUT_V4_MIN_CLAUSE_GAP_MS", 280)) / 1000.0)
            )
        else:
            sent_min_gap = float(getattr(Config, "JUMPCUT_V4_MIN_SENTENCE_GAP_MS", 360)) / 1000.0
            clause_min_gap = min(sent_min_gap, float(getattr(Config, "JUMPCUT_V4_MIN_CLAUSE_GAP_MS", 280)) / 1000.0)

        lead_pad = float(getattr(Config, "JUMPCUT_V4_LEAD_MS", 30)) / 1000.0
        clause_trail_pad = float(getattr(Config, "JUMPCUT_V4_CLAUSE_TRAIL_MS", 20)) / 1000.0
        sent_trail_pad = float(getattr(Config, "JUMPCUT_V4_SENTENCE_TRAIL_MS", 35)) / 1000.0
        seam_merge_enabled = bool(getattr(Config, "JUMPCUT_V4_RETAKE_SEAM_MERGE", True))

        logger.info(
            f"✂️ Jump-Cut v4 (Hibrit) başlıyor: Toplam={len(all_parsed)}, Korunan={len(preserved_words)}, "
            f"Retake={len(rt_intervals)} | SentGap={sent_min_gap*1000:.0f}ms, ClauseGap={clause_min_gap*1000:.0f}ms, "
            f"Lead={lead_pad*1000:.0f}ms, SentTrail={sent_trail_pad*1000:.0f}ms"
        )

        # (start, end, is_sent_end) aday sessizlik listesi
        candidate_silences: List[Tuple[float, float, bool]] = []

        # 1. Video başı boşluğu (ilk kelimenin gerçek atağından lead_pad öncesine kadar)
        first_ws = preserved_words[0][0]
        if first_ws >= clause_min_gap or (rt_intervals and rt_intervals[0][0] < first_ws and first_ws >= 0.12):
            intro_ce = max(0.0, first_ws - lead_pad)
            if intro_ce >= 0.06:
                candidate_silences.append((0.0, round(intro_ce, 3), False))

        # 2. Korunan kelimeler arası boşluklar + Retake dikiş birleştirme (Seam Fusion)
        run_end = preserved_words[0][1]
        for i in range(len(preserved_words) - 1):
            w1_s, w1_e, w1_txt = preserved_words[i]
            w2_s, w2_e, w2_txt = preserved_words[i + 1]
            run_end = max(run_end, w1_e)
            gap = w2_s - run_end

            hard_sent_end = w1_txt.rstrip("\"'”’)").endswith((".", "!", "?", ":", "…"))
            is_sent_end = (
                hard_sent_end
                or gap >= 1.10
                or (bool(w2_txt) and w2_txt[0].isupper() and gap >= 0.52)
            )
            eff_min_gap = sent_min_gap if hard_sent_end else clause_min_gap

            has_rt_between = seam_merge_enabled and any(
                rts < w2_s - 0.01 and rte > run_end + 0.01
                for rts, rte in rt_intervals
            )

            if gap < eff_min_gap and not has_rt_between:
                continue

            # Eğer kelimenin sonu doğrudan bir manuel/retake kesimine yaslanmışsa ikinci kez pad_trail ekleme!
            left_touches_cut = any(abs(run_end - rts) <= 0.015 or (rts <= run_end <= rte) for rts, rte in rt_intervals)
            right_touches_cut = any(abs(w2_s - rte) <= 0.015 or (rts <= w2_s <= rte) for rts, rte in rt_intervals)

            pad_trail = 0.0 if left_touches_cut else (sent_trail_pad if is_sent_end else clause_trail_pad)
            eff_lead_pad = 0.0 if right_touches_cut else lead_pad
            cs = run_end + pad_trail
            ce = w2_s - eff_lead_pad
            min_cut_dur = 0.040 if (has_rt_between or left_touches_cut or right_touches_cut) else 0.080
            if (ce - cs) >= min_cut_dur:
                candidate_silences.append((round(cs, 3), round(ce, 3), is_sent_end))

        # 2.5 Kelime içi yapışık ölü boşluk taraması:
        # Whisper nadiren iki ayrı söz öbeğini tek bir kelime aralığına gömdüğünde veya w1.end == w2.start
        # olarak bıraktığında içeride kalan >= 320ms sıfıra yakın (yok denecek kadar az sesli) vadileri yakalar.
        rms_env = getattr(analysis, "rms_envelope", None)
        hf_env = getattr(analysis, "hf_rms_envelope", None)
        vad_env = getattr(analysis, "vad_probs", None)
        if rms_env is not None and len(rms_env) >= 40:
            hop_s = float(getattr(analysis, "rms_hop_ms", 10.0)) / 1000.0
            vad_hop_s = float(getattr(analysis, "vad_hop_ms", 32.0)) / 1000.0
            g_floor_r = float(np.percentile(rms_env, 12))
            g_floor_hf = float(np.percentile(hf_env, 12)) if (hf_env is not None and len(hf_env) == len(rms_env)) else g_floor_r
            dead_r_th = max(0.0045, g_floor_r * 3.2)
            dead_hf_th = max(0.0025, g_floor_hf * 3.2)
            min_dead_frames = max(30, int(round(max(clause_min_gap + 0.06, 0.30) / hop_s)))

            existing_cand = self._merge_intervals([(s, e) for s, e, _ in candidate_silences] + rt_intervals)
            dead_run_s: Optional[int] = None
            for fi in range(len(rms_env)):
                t_f = fi * hop_s
                r_low = rms_env[fi] < dead_r_th
                hf_low = (hf_env is None or len(hf_env) != len(rms_env)) or (hf_env[fi] < dead_hf_th)
                v_low = True
                if vad_env is not None and len(vad_env) > 0:
                    vi = min(len(vad_env) - 1, max(0, int(t_f / vad_hop_s)))
                    v_low = float(vad_env[vi]) < 0.20
                if r_low and hf_low and v_low:
                    if dead_run_s is None:
                        dead_run_s = fi
                else:
                    if dead_run_s is not None and (fi - dead_run_s) >= min_dead_frames:
                        ds = dead_run_s * hop_s + clause_trail_pad
                        de = fi * hop_s - lead_pad
                        if (de - ds) >= 0.090 and not any(es - 0.04 <= ds and de <= ee + 0.04 for es, ee in existing_cand):
                            candidate_silences.append((round(ds, 3), round(de, 3), False))
                    dead_run_s = None

        candidate_silences.sort(key=lambda x: x[0])

        # 3. Video sonu boşluğu
        last_we = max(run_end, preserved_words[-1][1])
        if (analysis.duration - last_we) >= sent_min_gap:
            outro_cs = min(analysis.duration, last_we + sent_trail_pad)
            if (analysis.duration - outro_cs) >= 0.08:
                candidate_silences.append((round(outro_cs, 3), round(analysis.duration, 3), True))

        def touches_rt(t: float) -> bool:
            return any(abs(t - s) < 0.008 or abs(t - e) < 0.008 for s, e in rt_intervals)

        # 4. ÖNCE Retake aralıklarını aday sessizliklerden çıkar:
        # Böylece silinecek retake kelimelerinin sesi Üçlü Kilit tarafından 'korunan konuşma' sanılıp
        # retake sonrasında sahipsiz boşluk bırakılmaz!
        split_candidates: List[Tuple[float, float, bool]] = []
        for cs, ce, is_sent in candidate_silences:
            if rt_intervals:
                pieces = self._subtract_intervals([(cs, ce)], rt_intervals, min_piece_sec=0.040)
            else:
                pieces = [(cs, ce)]
            for ps, pe in pieces:
                split_candidates.append((ps, pe, is_sent))

        # 5. Üçlü Kilit Akustik Güvenlik Ağı (yalnızca korunan kelimelere bakan kenarları korur; retake dikişine dokunmaz)
        final_candidates: List[Tuple[float, float]] = []
        for cs, ce, is_sent in split_candidates:
            ps, pe = self._protect_edges_v4(
                cs=cs,
                ce=ce,
                is_sent_end=is_sent,
                analysis=analysis,
                lead_pad=lead_pad,
                trail_pad=(sent_trail_pad if is_sent else clause_trail_pad),
                lock_left=touches_rt(cs),
                lock_right=touches_rt(ce),
            )
            min_keep = 0.040 if (touches_rt(cs) or touches_rt(ce)) else 0.075
            if (pe - ps) >= min_keep:
                final_candidates.append((ps, pe))

        # 6. Sıfır-Tık Kenar Oturtma (yalnızca sessizliğin içine doğru 20ms pencerede minimum enerjiye yasla)

        def snap_to_rt(t: float) -> Optional[float]:
            for s_rt, e_rt in rt_intervals:
                if abs(t - s_rt) < 0.020:
                    return s_rt
                if abs(t - e_rt) < 0.020:
                    return e_rt
            return None

        refined_intervals: List[Tuple[float, float]] = []
        for s, e in final_candidates:
            snapped_s = snap_to_rt(s)
            if s <= 0.04:
                s_ref = 0.0
            elif snapped_s is not None:
                s_ref = snapped_s
            else:
                s_ref = round(analysis.find_energy_minimum(s, search_window_sec=0.020, direction="forward_only"), 3)

            snapped_e = snap_to_rt(e)
            if e >= (analysis.duration - 0.04):
                e_ref = analysis.duration
            elif snapped_e is not None:
                e_ref = snapped_e
            else:
                e_ref = round(analysis.find_energy_minimum(e, search_window_sec=0.020, direction="backward_only"), 3)

            min_dur = 0.040 if (snapped_s is not None or snapped_e is not None) else 0.075
            if (e_ref - s_ref) >= min_dur:
                refined_intervals.append((s_ref, e_ref))

        cuts: List[CutItem] = []
        for idx, (c_start, c_end) in enumerate(refined_intervals, start=1):
            cuts.append(CutItem(
                id=f"cut_silence_{idx}",
                start=c_start,
                end=c_end,
                reason="silence",
                source="auto",
            ))

        # Son akustik vadi güvenlik geçişi (kelime ortası veya kısık çıkışların taşmasını %100 önler)
        cuts, _ = HybridWordAligner.snap_cuts_to_acoustic_valleys(
            cuts=cuts,
            words=transcript_words,
            analysis=analysis,
            duration=getattr(analysis, "duration", None),
        )

        logger.info(
            f"✅ Jump-Cut v4 tamamlandı: {len(cuts)} sessiz kesim üretildi. "
            f"Toplam kesilen sessizlik: {sum(c.end - c.start for c in cuts):.1f}s"
        )
        return cuts

    @staticmethod
    def _protect_edges_v4(
        cs: float,
        ce: float,
        is_sent_end: bool,
        analysis: AudioAnalysis,
        lead_pad: float = 0.055,
        trail_pad: float = 0.145,
        lock_left: bool = False,
        lock_right: bool = False,
    ) -> Tuple[float, float]:
        """
        Jump-Cut v4 Üçlü Kilit Sınır Koruyucusu:
        - Sol kenar (`cs`, önceki kelimenin kuyruğu): Eğer `cs - trail_pad` noktasından `cs` içine taşan
          kesintisiz `Silero VAD` (`>= 0.16`) veya yerel `HF-RMS` / `RMS` konuşma enerjisi hâlâ sürüyorsa,
          kesim başlangıcını bu sesin bittiği noktanın `trail_pad` sonrasına iter (cümle asla yarım kesilmez).
        - Sağ kenar (`ce`, sonraki kelimenin başı): Yalnızca gerçek vokal fonasyon (`vad_prob >= 0.30` veya
          130ms içinde vokal fonasyona bağlanan ünsüz patlaması) `ce`'nin içine girmişse `ce` geri çekilir;
          ayrık nefes alışları (`vad_prob < 0.20`) kesim içinde bırakılır (klip başında nefes boşluğu kalmaz).
        """
        rms = getattr(analysis, "rms_envelope", None)
        if rms is None or len(rms) == 0 or ce <= cs:
            return round(cs, 3), round(ce, 3)

        hop = float(getattr(analysis, "rms_hop_ms", 10.0)) / 1000.0
        hf_rms = getattr(analysis, "hf_rms_envelope", None)
        has_hf = hf_rms is not None and len(hf_rms) == len(rms)
        vad_probs = getattr(analysis, "vad_probs", None)
        vad_hop = float(getattr(analysis, "vad_hop_ms", 32.0)) / 1000.0
        has_vad = vad_probs is not None and len(vad_probs) > 0

        vad_onset_th = float(getattr(Config, "JUMPCUT_V4_VAD_ONSET_PROB", 0.32))
        vad_tail_th = float(getattr(Config, "JUMPCUT_V4_VAD_TAIL_PROB", 0.16))

        i0 = max(0, int(cs / hop))
        i1 = min(len(rms), int(np.ceil(ce / hop)))
        if i1 - i0 < 3:
            return round(cs, 3), round(ce, 3)

        global_r_p15 = float(np.percentile(rms, 15))
        gap_rms_floor = min(float(np.percentile(rms[i0:i1], 15)), global_r_p15 * 1.6 + 0.0005)
        if has_hf:
            global_hf_p15 = float(np.percentile(hf_rms, 15))
            gap_hf_floor = min(float(np.percentile(hf_rms[i0:i1], 15)), global_hf_p15 * 1.6 + 0.0004)
        else:
            gap_hf_floor = gap_rms_floor

        def _vad_at(t_s: float) -> float:
            if not has_vad:
                return 0.0
            vi = max(0, min(len(vad_probs) - 1, int(t_s / vad_hop)))
            return float(vad_probs[vi])

        new_s, new_e = cs, ce

        # 1) Sol Kenar (Cümle / Kelime Sonu Üçlü Kilidi — Retake dikişi değilse çalışır)
        if cs > 0.02 and not lock_left:
            # Önceki konuşmanın yerel genliğini ölç: gür konuşma sonrası cılız oda yankısı (rms=0.002-0.008)
            # konuşma sanılmazken, kısık cümle sonları ve ötümsüz ünsüzler (-ş, -s, -t, -k, -r) tam korunur.
            prev_s_idx = max(0, int(max(0.0, cs - 0.85) / hop))
            prev_e_idx = max(prev_s_idx + 1, min(len(rms), int(cs / hop)))
            prev_r_slice = rms[prev_s_idx:prev_e_idx]
            active_prev_r = prev_r_slice[prev_r_slice > gap_rms_floor * 2.5]
            prev_speech_rms = float(np.percentile(active_prev_r, 65)) if len(active_prev_r) >= 3 else float(np.max(prev_r_slice))
            if has_hf:
                prev_hf_slice = hf_rms[prev_s_idx:prev_e_idx]
                active_prev_hf = prev_hf_slice[prev_hf_slice > gap_hf_floor * 2.5]
                prev_speech_hf = float(np.percentile(active_prev_hf, 65)) if len(active_prev_hf) >= 3 else float(np.max(prev_hf_slice))
            else:
                prev_speech_hf = prev_speech_rms

            zcr = getattr(analysis, "zcr_envelope", None)
            has_zcr = zcr is not None and len(zcr) == len(rms)

            local_vocal_floor = max(
                0.0034,
                gap_rms_floor * 3.2,
                min(0.0108, gap_rms_floor + 0.075 * max(0.0, prev_speech_rms - gap_rms_floor)),
            )
            local_hf_floor = max(
                0.0026,
                gap_hf_floor * 3.2,
                min(0.0042, gap_hf_floor + 0.080 * max(0.0, prev_speech_hf - gap_hf_floor)),
            )

            probe_start = max(0, int(max(0.0, cs - min(trail_pad, 0.04)) / hop))
            # Transkriptte unutulmuş 2-4 saniyelik kesintisiz cümleleri bile tam koruyabilmek için i1'e kadar izin ver;
            # normal cılız yankılarda/sessizliklerde zaten 4 karede (40ms) anında durur!
            probe_limit = i1
            last_speech_sec: Optional[float] = None
            dips = 0
            for k in range(probe_start, probe_limit):
                t_k = k * hop
                has_min_energy = (
                    rms[k] >= local_vocal_floor * 0.85
                    or (
                        has_hf
                        and hf_rms[k] >= local_hf_floor
                        and ((not has_zcr or zcr[k] >= 0.16) or hf_rms[k] >= rms[k] * 0.55)
                    )
                )
                v_ok = has_vad and (_vad_at(t_k) >= vad_tail_th) and has_min_energy
                r_ok = rms[k] >= local_vocal_floor and (not has_vad or _vad_at(t_k) >= 0.16)
                hf_ok = (
                    has_hf
                    and hf_rms[k] >= local_hf_floor
                    and ((not has_zcr or zcr[k] >= 0.16) or hf_rms[k] >= rms[k] * 0.55)
                    and (not has_vad or _vad_at(max(0.0, t_k - 0.14)) >= vad_tail_th)
                )
                if v_ok or r_ok or hf_ok:
                    dips = 0
                    if t_k >= cs - 0.015:
                        last_speech_sec = (k + 1) * hop
                else:
                    dips += 1
                    # Kesintisiz konuşma içindeki <= 180ms ünsüz kapanmasını köprüle (yalnızca hemen ardından güçlü VAD konuşma sürüyorsa!)
                    can_bridge_fwd = False
                    if dips <= 18 and has_vad and (k + 2) < probe_limit:
                        look_e = min(probe_limit, k + 19)
                        if analysis.get_max_vad_prob_in((k + 1) * hop, look_e * hop) >= 0.45:
                            rem_r = rms[k + 1 : look_e]
                            if len(rem_r) > 0 and float(np.max(rem_r)) >= max(0.015, local_vocal_floor * 1.6):
                                can_bridge_fwd = True
                    if not can_bridge_fwd and dips >= 4:
                        break
            if last_speech_sec is not None:
                eff_trail = min(trail_pad, 0.030 if is_sent_end else 0.015)
                new_s = min(new_e, max(new_s, last_speech_sec + eff_trail))

        # 2) Sağ Kenar (Sonraki Kelime Başı — Geriye Doğru Kesintisiz Konuşma & LSTM Isınma Koruması)
        # Eğer Whisper cümle başındaki bir kelimeyi transkriptten atlamışsa (örn. 0.5-1.0sn süren ilk kelime)
        # veya uzun sessizlik sonrası Silero LSTM ısınırken konuşma daha erken başlamışsa, new_e'den GERİYE doğru
        # kesintisiz konuşma boyunca yürüyerek gerçek cümle başlangıcının tamamını kurtarır (ayrık nefeslere atlamaz!).
        if new_e > new_s + 0.05 and not lock_right:
            anchor_end_idx = min(len(rms) - 1, int((new_e + 0.04) / hop))
            anchor_start_idx = max(int(new_s / hop), int(max(new_s, new_e - 0.24) / hop))
            # Sağ kenarın hemen solunda (<= 240ms) gerçek konuşma var mı kontrol et
            def _contiguous_to_right_vad(start_k: int, max_look_sec: float) -> bool:
                if not has_vad:
                    return True
                t_start = start_k * hop
                t_lim = min(analysis.duration, t_start + max_look_sec)
                if analysis.get_max_vad_prob_in(t_start, t_lim) < vad_onset_th:
                    return False
                first_vt = t_lim
                pt = t_start
                while pt <= t_lim:
                    if _vad_at(pt) >= vad_onset_th:
                        first_vt = pt
                        break
                    pt += 0.016
                end_k = min(len(rms), int(np.ceil(first_vt / hop)) + 1)
                c_dead = 0
                for m in range(start_k, end_k):
                    if rms[m] < max(0.0022, gap_rms_floor * 2.0) and (not has_hf or hf_rms[m] < max(0.0016, gap_hf_floor * 2.2)):
                        c_dead += 1
                        if c_dead >= 3:
                            return False
                    else:
                        c_dead = 0
                return True

            has_speech_near_right = False
            seed_idx = anchor_end_idx
            for k in range(anchor_end_idx, anchor_start_idx - 1, -1):
                t_k = k * hop
                is_strong_r = rms[k] >= max(0.014, gap_rms_floor * 5.5) and _contiguous_to_right_vad(k, 0.45)
                is_vad_r = has_vad and (_vad_at(t_k) >= vad_onset_th) and rms[k] >= max(0.003, gap_rms_floor * 2.0)
                is_cons_r = (
                    (rms[k] >= max(0.007, gap_rms_floor * 4.5) or (has_hf and hf_rms[k] >= max(0.005, gap_hf_floor * 4.5)))
                    and _contiguous_to_right_vad(k, 0.18)
                )
                if is_vad_r or is_strong_r or is_cons_r:
                    has_speech_near_right = True
                    seed_idx = k
                    break

            if has_speech_near_right:
                # Bu konuşma bloğunun gerçek başlangıcını bulmak için 1.45 sn'ye kadar GERİYE yürü:
                # Kelime içi kısa ünsüz kapanmalarını (<= 160ms, öncesinde güçlü VAD varsa) köprüle,
                # ancak nefes ile konuşma arasındaki gerçek sessizlikte dur!
                walk_floor_idx = max(int(new_s / hop), int(max(new_s, new_e - 1.45) / hop))
                earliest_speech_idx = seed_idx
                quiet_dips = 0
                cur_k = seed_idx
                while cur_k >= walk_floor_idx:
                    t_c = cur_k * hop
                    v_active = has_vad and (_vad_at(t_c) >= 0.22) and (
                        rms[cur_k] >= max(0.0028, gap_rms_floor * 2.0)
                        or (has_hf and hf_rms[cur_k] >= max(0.0020, gap_hf_floor * 2.2))
                    )
                    r_vocal_active = (
                        rms[cur_k] >= max(0.012, gap_rms_floor * 4.8)
                        and _contiguous_to_right_vad(cur_k, 0.45)
                    )
                    hf_cons_active = (
                        has_hf
                        and hf_rms[cur_k] >= max(0.0045, gap_hf_floor * 4.2)
                        and quiet_dips <= 2
                        and (not has_vad or analysis.get_max_vad_prob_in(t_c, min(analysis.duration, t_c + 0.22)) >= vad_onset_th)
                    )
                    if v_active or r_vocal_active or hf_cons_active:
                        quiet_dips = 0
                        earliest_speech_idx = cur_k
                    else:
                        quiet_dips += 1
                        # Kelime/ifade içi sessiz ünsüz kapanması mı? (Solunda <= 160ms içinde gerçek VAD>=0.38 konuşma varsa köprüle!)
                        can_bridge_back = False
                        if quiet_dips <= 16 and has_vad:
                            prev_win_s = max(walk_floor_idx * hop, (cur_k - 16) * hop)
                            if analysis.get_max_vad_prob_in(prev_win_s, t_c) >= 0.38:
                                prev_r_slice = rms[max(walk_floor_idx, cur_k - 16):cur_k]
                                if len(prev_r_slice) > 0 and float(np.max(prev_r_slice)) >= max(0.012, gap_rms_floor * 4.5):
                                    can_bridge_back = True
                        if not can_bridge_back and quiet_dips >= 3:  # 30ms gerçek sessizlik -> konuşma başı bulundu!
                            break
                    cur_k -= 1

                first_true_onset_sec = earliest_speech_idx * hop
                new_e = max(new_s, min(new_e, first_true_onset_sec - lead_pad))

        return round(new_s, 3), round(new_e, 3)

    def detect_v3(
        self,
        audio_path: Optional[str] = None,
        analysis: Optional[AudioAnalysis] = None,
        transcript_words: Optional[List[Any]] = None,
        existing_cuts: Optional[List[CutItem]] = None
    ) -> List[CutItem]:
        """
        Jump-Cut v3: Kelime Tabanlı Duraklama Sıkıştırma Motoru
        1. Kelimeler word_refiner ile gerçek fonasyona ve sıfır-taban (zero-floor) sönümlenme
           sonuna kilitlenir (küme kırpması + ünsüz kapanması köprüsü + zero-floor kuyruk takibi).
        2. Tutulan (retake dışı) ardışık kelimeler arasındaki boşluk (>= MIN_GAP) kesilir:
           - kelimeye bitişik sönümlenen ses (örn. 'çıkamaz', 'hudûuuus') sıfır tabanına inene kadar korunur,
           - kelime bittikten >= 0.3sn-1sn sonra gelen ve transkriptte kelimesi olmayan ayrık nefes/tık sesleri kesilir.
        3. Retake kesimleri sessizlikten ÇIKARILIR (subtract). Böylece retake bloğu
           yalnızca elenen kelimeleri kapsar; aradaki duraklamalar 'silence' olarak kalır.
        4. Kenarlar RMS minimumuna yalnızca sessizliğin İÇİNE doğru (kelimeye taşmadan) yaslanır.
        """
        if analysis is None:
            if not audio_path:
                raise ValueError("detect_v3 için ya audio_path ya da analysis nesnesi verilmelidir.")
            analyzer = AudioAnalyzer()
            analysis = analyzer.analyze(audio_path)

        if not transcript_words or len(transcript_words) < 2:
            logger.info("Transkript kelimeleri yetersiz, v2 VAD fallback çalışıyor...")
            return self.detect_v2(audio_path, analysis=analysis, transcript_words=transcript_words)

        # 1. Kelimeleri parse et ve Retake kesimleri dışındakileri (korunan kelimeler) filtrele
        all_parsed = []
        for w in transcript_words:
            if isinstance(w, dict):
                ws = float(w.get("start", 0.0))
                we = float(w.get("end", 0.0))
                wt = str(w.get("word", "")).strip()
            else:
                ws = float(getattr(w, "start", 0.0))
                we = float(getattr(w, "end", 0.0))
                wt = str(getattr(w, "word", "")).strip()
            if wt and we >= ws:
                all_parsed.append((ws, we, wt))

        all_parsed.sort(key=lambda x: x[0])

        # ÖNCE Retake kesimleri dışındaki (korunan) kelimeleri ham zaman damgalarıyla filtrele:
        # Böylece retake içinde kalan bir kelimenin kuyruğu sönümlenme takibiyle uzayıp
        # yanlışlıkla 'korunan kelime' (preserved_word) sınıfına sızamaz!
        rt_cuts = existing_cuts or []
        rt_intervals = self._merge_intervals([(float(c.start), float(c.end)) for c in rt_cuts])

        preserved_words = []
        for ws, we, wt in all_parsed:
            w_mid = (ws + we) * 0.5
            in_rt = any(
                (s - 0.05 <= ws and we <= e + 0.05) or (s - 0.02 <= w_mid <= e + 0.02)
                for s, e in rt_intervals
            )
            if not in_rt:
                preserved_words.append((ws, we, wt))

        # Korunan kelimelerin sınırlarını Sıfır-Taban (Zero-Floor) Sönümlenme Takipçisi ile gerçek fonasyon sonuna kilitle:
        # Böylece 'çıkamaz' ('-maz' hecesi ve 'ç' kapanması) veya 'hudûuuus' gibi uzatmalı/yumuşak bitişler
        # ses tamamen sıfırlanana kadar kelimeye dahil edilir; 0.3sn-1sn sonra gelen ayrık sesler ise dışarıda bırakılır.
        if getattr(analysis, "rms_envelope", None) is not None and len(analysis.rms_envelope) > 0 and preserved_words:
            raw_spans = [(ws, we) for ws, we, _ in preserved_words]
            raw_texts = [wt for _, _, wt in preserved_words]
            refined_spans = refine_word_boundaries(
                raw_spans,
                analysis,
                duration=getattr(analysis, "duration", None),
                texts=raw_texts,
            )
            clamped_preserved = []
            for (orig_s, orig_e, wt), (r_s, r_e) in zip(preserved_words, refined_spans):
                # Retake kesim sınırlarının içine taşmayı engelle
                for rts, rte in rt_intervals:
                    if orig_e <= rts + 0.04 and r_e > rts:
                        r_e = max(orig_s + 0.04, rts - 0.01)
                    if orig_s >= rte - 0.04 and r_s < rte:
                        r_s = min(r_e - 0.04, rte + 0.01)
                clamped_preserved.append((r_s, r_e, wt))
            preserved_words = clamped_preserved

        if len(preserved_words) < 2:
            return self.detect_v2(audio_path, analysis=analysis, transcript_words=transcript_words)

        logger.info(
            f"✂️ Jump-Cut v3 başlıyor: Toplam {len(all_parsed)} kelime, "
            f"Korunan {len(preserved_words)} kelime, {len(rt_cuts)} retake kesimi | Süre={analysis.duration:.1f}s"
        )

        SENT_MIN_GAP = max(0.55, min(0.75, (self.min_silence_ms or 650) / 1000.0))
        # Cümle ortasında (noktalama yokken) 0.42s - 0.69s arası tam sıfır-enerji donmaları (örn. 0.62s, 0.67s düz çizgi)
        # kesilir; özel yüksek eşik (>750ms) verilmişse o eşiğe saygı duyulur.
        MID_CLAUSE_MIN_GAP = SENT_MIN_GAP if (self.min_silence_ms and self.min_silence_ms > 750) else min(SENT_MIN_GAP, 0.40)
        candidate_silences: List[Tuple[float, float]] = []

        # Video başı boşluğu
        first_ws = preserved_words[0][0]
        if first_ws >= SENT_MIN_GAP:
            candidate_silences.append((0.0, max(0.0, first_ws - 0.055)))

        # Tutulan kelimeler arası duraklamalar (aradaki retake'ler sonradan çıkarılır)
        # NOT: word_refiner kelimelerin bitişini zaten zero-floor sönümlenme sonuna,
        # başlangıcını da akustik hece/ünsüz atağına kilitlemiştir; bu nedenle ikinci kez
        # 200-250ms ölü sessizlik payı bırakılmaz, yalnızca doğal mikro geçiş payı bırakılır.
        run_end = preserved_words[0][1]
        for i in range(len(preserved_words) - 1):
            w1_s, w1_e, w1_txt = preserved_words[i]
            w2_s, w2_e, w2_txt = preserved_words[i + 1]
            run_end = max(run_end, w1_e)
            gap = w2_s - run_end

            hard_sent_end = w1_txt.rstrip("\"'”’)").endswith(('.', '!', '?', ':'))
            eff_min_gap = SENT_MIN_GAP if hard_sent_end else MID_CLAUSE_MIN_GAP
            if gap < eff_min_gap:
                continue

            is_sent_end = (
                hard_sent_end or
                gap >= 1.5 or
                (bool(w2_txt) and w2_txt[0].isupper())
            )
            # Kelime sonu mikro sönümlenme payı (zero-floor sonrası 25ms - 35ms)
            pad_trail = 0.035 if is_sent_end else 0.025
            # Sonraki kelime başı ünsüz/atak güvenlik payı (45ms - 60ms)
            pad_lead = 0.060 if is_sent_end else 0.045

            cs = run_end + pad_trail
            ce = w2_s - pad_lead
            if (ce - cs) >= 0.08:
                candidate_silences.append((round(cs, 3), round(ce, 3)))

        # Video sonu boşluğu
        last_we = max(run_end, preserved_words[-1][1])
        if (analysis.duration - last_we) >= SENT_MIN_GAP:
            candidate_silences.append((last_we + 0.035, analysis.duration))

        # Akustik güvenlik ağı: Whisper kelime zamanı hatalı olsa bile kesim kenarı sürekli
        # konuşma enerjisinin içine düşemez. (Kenara değen konuşma korunur; uzun duraklamanın
        # ortasındaki izole tik/nefes/yarım deneme adacıkları kesilmeye devam eder.)
        # ÖNEMLİ: Retake çıkarma işleminden ÖNCE çalıştırılır ki retake sınırına değen sessizlik
        # kenarları yanlışlıkla geri itilip 0 word'lü nefes/artık klipler üretmesin!
        thresholds = compute_thresholds(analysis)
        if thresholds is not None:
            zero_floor = compute_zero_floor(analysis, thresholds[1])
            protected: List[Tuple[float, float]] = []
            for s, e in candidate_silences:
                ps, pe = self._protect_speech_edges(
                    s, e, analysis, thresholds[0], zero_floor=zero_floor
                )
                if (pe - ps) >= 0.08:
                    protected.append((ps, pe))
            candidate_silences = protected

        # Retake aralıklarını sessizlikten çıkar: retake = elenen kelimeler, silence = geri kalan boşluk
        if rt_intervals:
            candidate_silences = self._subtract_intervals(candidate_silences, rt_intervals)

        # Kenar İnce Ayarı: RMS minimumuna yalnızca sessizliğin içine doğru yaslama
        # (başlangıç ileri, bitiş geri → asla kelimeye taşmaz). Retake'e değen kenarlar sabit kalır.
        def touches_rt(t: float) -> bool:
            return any(abs(t - s) < 0.005 or abs(t - e) < 0.005 for s, e in rt_intervals)

        refined_intervals: List[Tuple[float, float]] = []
        for s, e in candidate_silences:
            if s <= 0.05:
                s_ref = 0.0
            elif touches_rt(s):
                s_ref = s
            else:
                s_ref = analysis.find_energy_minimum(s, search_window_sec=0.03, direction="forward_only")
            if e >= (analysis.duration - 0.05):
                e_ref = analysis.duration
            elif touches_rt(e):
                e_ref = e
            else:
                e_ref = analysis.find_energy_minimum(e, search_window_sec=0.03, direction="backward_only")
            if (e_ref - s_ref) >= 0.08:
                refined_intervals.append((round(s_ref, 3), round(e_ref, 3)))

        cuts: List[CutItem] = []
        for idx, (c_start, c_end) in enumerate(refined_intervals, start=1):
            cuts.append(CutItem(
                id=f"cut_silence_{idx}",
                start=round(c_start, 2),
                end=round(c_end, 2),
                reason="silence",
                source="auto"
            ))

        logger.info(
            f"✅ Jump-Cut v3 tamamlandı: {len(cuts)} sessiz kesim bölgesi üretildi. "
            f"Toplam kesilen sessizlik: {sum(c.end - c.start for c in cuts):.1f}s"
        )
        return cuts

    def detect_v2(
        self,
        audio_path: Optional[str] = None,
        analysis: Optional[AudioAnalysis] = None,
        transcript_words: Optional[List[Any]] = None,
        existing_cuts: Optional[List[CutItem]] = None
    ) -> List[CutItem]:
        """
        Jump-Cut v2 Algoritması:
        1. VAD konuşma bölgeleri arasındaki boşlukları aday sessizlik olarak al
        2. İki sessizlik arasındaki konuşma adası min_island_sec'den kısaysa (ve kelime içermiyorsa) sessizlikleri birleştir
        3. min_silence_ms'den kısa olanları ele (doğal nefes araları kalsın)
        4. İki ucundan asimetrik pad kadar içeri çek (konuşma başı pad_lead_sec, konuşma sonu pad_trailing_sec)
        5. Kelime koruması: [word.start - guard, word.end + guard] aralıklarıyla çakışan kısımları çıkar
        6. Kenar ince ayarı: RMS zarfının lokal minimumuna tek yönlü (sessizliğin içine doğru) oturt
        """
        # Eğer kelimeler verilmişse yapılandırılan hassas motora (v4 veya v3) delege et
        if transcript_words and len(transcript_words) >= 2:
            if self.engine == "v4":
                return self.detect_v4(
                    audio_path=audio_path,
                    analysis=analysis,
                    transcript_words=transcript_words,
                    existing_cuts=existing_cuts,
                )
            return self.detect_v3(
                audio_path=audio_path,
                analysis=analysis,
                transcript_words=transcript_words,
                existing_cuts=existing_cuts
            )

        if analysis is None:
            if not audio_path:
                raise ValueError("detect_v2 için ya audio_path ya da analysis nesnesi verilmelidir.")
            analyzer = AudioAnalyzer()
            analysis = analyzer.analyze(audio_path)

        logger.info(
            f"✂️ Jump-Cut v2 başlıyor: Süre={analysis.duration:.1f}s | "
            f"MinSessizlik={self.min_silence_ms}ms | PadLead={self.pad_lead_sec*1000:.0f}ms | "
            f"PadTrailing={self.pad_trailing_sec*1000:.0f}ms | Guard={self.word_guard_sec*1000:.0f}ms | "
            f"KelimeSayısı={len(transcript_words or [])}"
        )

        # 1. Korumalı kelime aralıklarını hazırla
        protected_intervals: List[Tuple[float, float]] = []
        if transcript_words:
            for w in transcript_words:
                w_start = getattr(w, "start", None)
                w_end = getattr(w, "end", None)
                if w_start is None and isinstance(w, dict):
                    w_start = w.get("start", 0.0)
                    w_end = w.get("end", 0.0)
                if w_start is not None and w_end is not None and w_end >= w_start:
                    g_start = max(0.0, float(w_start) - self.word_guard_sec)
                    g_end = min(analysis.duration, float(w_end) + self.word_guard_sec)
                    protected_intervals.append((g_start, g_end))

            protected_intervals = self._merge_intervals(protected_intervals)

        # 2. VAD boşluklarından ham sessizlikleri al
        raw_silences = analysis.get_silence_regions(min_silence_sec=0.0)

        # 3. Küçük Konuşma Adalarını Birleştirme (Micro-Island Merging)
        merged_silences: List[Tuple[float, float]] = []
        for s_curr, e_curr in raw_silences:
            if not merged_silences:
                merged_silences.append((s_curr, e_curr))
                continue

            s_prev, e_prev = merged_silences[-1]
            island_gap = s_curr - e_prev  # İki sessizlik arasındaki ses adacığının süresi

            # Aradaki adacıkta korunan bir kelime var mı?
            has_word = False
            for p_s, p_e in protected_intervals:
                if p_e > e_prev and p_s < s_curr:
                    has_word = True
                    break

            if island_gap < self.min_island_sec and not has_word:
                # Konuşma adacığı çok kısa (çıtırtı / nefes / parazit), birleştir
                merged_silences[-1] = (s_prev, e_curr)
            else:
                merged_silences.append((s_curr, e_curr))

        # 4. Minimum sessizlik süresi filtresi (doğal nefes araları elenir)
        min_silence_sec = self.min_silence_ms / 1000.0
        candidate_silences = [
            (s, e) for s, e in merged_silences
            if (e - s) >= min_silence_sec
        ]

        # 5. İki ucundan asimetrik pad kadar içeri çek (Video başlangıcı ve bitişinde sıfıra/sona tam yasla)
        # s_raw: Önceki konuşmanın bitişi -> pad_trailing kadar ileri çek (konuşma sonu nefes payı)
        # e_raw: Sonraki konuşmanın başlangıcı -> pad_lead kadar geri çek (konuşma başı atak/hece payı)
        padded_intervals: List[Tuple[float, float]] = []
        for s_raw, e_raw in candidate_silences:
            s_pad = s_raw if s_raw <= 0.05 else (s_raw + self.pad_trailing_sec)
            e_pad = e_raw if e_raw >= (analysis.duration - 0.05) else (e_raw - self.pad_lead_sec)
            # Güvenlik payı uygulandıktan sonra en az 100ms sessizlik kalmalı
            if (e_pad - s_pad) >= 0.10:
                padded_intervals.append((round(s_pad, 4), round(e_pad, 4)))

        # 6. Kelime Koruması (Word Guard): kesimlerden korumalı aralıkları çıkar
        if protected_intervals:
            padded_intervals = self._subtract_intervals(padded_intervals, protected_intervals)

        # 7. Kenar İnce Ayarı (RMS Lokal Enerji Minimumuna Tek Yönlü Kaydırma)
        refined_intervals: List[Tuple[float, float]] = []
        for s, e in padded_intervals:
            s_ref = 0.0 if s <= 0.08 else analysis.find_energy_minimum(s, search_window_sec=0.05, direction="forward_only")
            e_ref = analysis.duration if e >= (analysis.duration - 0.08) else analysis.find_energy_minimum(e, search_window_sec=0.05, direction="backward_only")
            if (e_ref - s_ref) >= 0.10:
                refined_intervals.append((round(s_ref, 3), round(e_ref, 3)))

        # CutItem listesine dönüştür
        cuts: List[CutItem] = []
        for idx, (c_start, c_end) in enumerate(refined_intervals, start=1):
            cuts.append(CutItem(
                id=f"cut_silence_{idx}",
                start=round(c_start, 2),
                end=round(c_end, 2),
                reason="silence",
                source="auto"
            ))

        logger.info(
            f"✅ Jump-Cut v2 tamamlandı: {len(cuts)} sessiz kesim bölgesi üretildi. "
            f"Toplam kesilen sessizlik: {sum(c.end - c.start for c in cuts):.1f}s"
        )
        return cuts

    @staticmethod
    def _protect_speech_edges(
        s: float,
        e: float,
        analysis: AudioAnalysis,
        speech_thresh: float,
        edge_zone: float = 0.24,
        min_run: float = 0.08,
        join_gap: float = 0.22,
        pad_after: float = 0.03,
        pad_before: float = 0.055,
        max_edge_shift: float = 0.85,
        zero_floor: Optional[float] = None,
    ) -> Tuple[float, float]:
        """
        Kesim aralığı [s, e] içinde, kenarlara edge_zone kadar yakın sürekli konuşma
        enerjisi (>= min_run) varsa kenarı o konuşmanın dışına iter.
        Ayrıca sol kenarda (kelime bitişi) zero_floor üstü bitişik sönümlenen ses varsa
        tamamen sıfırlanana kadar kesim başlangıcını ileri taşır; ortadaki ayrık seslere dokunmaz.
        """
        rms = analysis.rms_envelope
        hop = analysis.rms_hop_ms / 1000.0
        i0 = max(0, int(s / hop))
        i1 = min(len(rms), int(e / hop))
        if i1 <= i0:
            return s, e

        active = rms[i0:i1] >= speech_thresh
        runs: List[Tuple[int, int]] = []
        start = None
        for k, v in enumerate(active):
            if v and start is None:
                start = k
            elif not v and start is not None:
                runs.append((start, k))
                start = None
        if start is not None:
            runs.append((start, len(active)))

        joined: List[Tuple[int, int]] = []
        for a, b in runs:
            if joined and (a - joined[-1][1]) * hop < join_gap:
                joined[-1] = (joined[-1][0], b)
            else:
                joined.append((a, b))

        speech = [(i0 * hop + a * hop, i0 * hop + b * hop) for a, b in joined if (b - a) * hop >= min_run]
        new_s, new_e = s, e
        # s == 0.0 ise video başı pre-roll boşluğudur; öncesinde korunan kelime olmadığı için
        # mikrofon/nefes tıkı yüzünden 0.0 başlangıcını ileri itme!
        if s > 0.02:
            for rs, re_ in speech:
                if rs - new_s <= edge_zone and (re_ + pad_after - s) <= max_edge_shift:
                    new_s = max(new_s, re_ + pad_after)
                else:
                    break
        for rs, re_ in reversed(speech):
            if new_e - re_ <= edge_zone and (e - (rs - pad_before)) <= max_edge_shift:
                new_e = min(new_e, rs - pad_before)
            else:
                break

        # Sol kenarda (kelime sonu) zero_floor üstü bitişik sönümlenme varsa sıfıra inene kadar ileri yürü
        if s > 0.02 and zero_floor is not None and new_s < new_e:
            z_idx = max(0, int(new_s / hop))
            z_max = min(int(new_e / hop), z_idx + int(0.45 / hop))
            z_dips = 0
            last_above = new_s
            while z_idx < z_max:
                if rms[z_idx] >= zero_floor:
                    z_dips = 0
                    last_above = (z_idx + 1) * hop
                else:
                    z_dips += 1
                    if z_dips > 4:
                        break
                z_idx += 1
            if last_above > new_s:
                new_s = min(new_e, last_above + 0.025)

        return round(new_s, 3), round(new_e, 3)

    def _merge_intervals(self, intervals: List[Tuple[float, float]]) -> List[Tuple[float, float]]:
        """Çakışan veya ardışık aralıkları birleştirir."""
        if not intervals:
            return []
        sorted_ints = sorted(intervals, key=lambda x: x[0])
        merged = [sorted_ints[0]]
        for cur_s, cur_e in sorted_ints[1:]:
            prev_s, prev_e = merged[-1]
            if cur_s <= prev_e:
                merged[-1] = (prev_s, max(prev_e, cur_e))
            else:
                merged.append((cur_s, cur_e))
        return merged

    def _subtract_intervals(
        self,
        base_intervals: List[Tuple[float, float]],
        to_remove: List[Tuple[float, float]],
        min_piece_sec: float = 0.08,
    ) -> List[Tuple[float, float]]:
        """base_intervals aralıklarından to_remove aralıklarını çıkarır."""
        if not to_remove:
            return base_intervals

        result: List[Tuple[float, float]] = []
        for b_start, b_end in base_intervals:
            current_pieces = [(b_start, b_end)]
            for r_start, r_end in to_remove:
                next_pieces = []
                for p_start, p_end in current_pieces:
                    # Çakışma yok
                    if r_end <= p_start or r_start >= p_end:
                        next_pieces.append((p_start, p_end))
                    else:
                        # Sol parça
                        if r_start > p_start and (r_start - p_start) >= min_piece_sec:
                            next_pieces.append((p_start, r_start))
                        # Sağ parça
                        if r_end < p_end and (p_end - r_end) >= min_piece_sec:
                            next_pieces.append((r_end, p_end))
                current_pieces = next_pieces
            result.extend(current_pieces)

        return result

    def _detect_legacy(self, audio_path: str) -> List[CutItem]:
        """Eski pydub tabanlı sessizlik tespiti."""
        logger.info(f"[Legacy] Sessizlik algılama başlıyor: {audio_path}")
        cuts = []
        try:
            import importlib
            pydub_mod = importlib.import_module("pydub")
            pydub_silence = importlib.import_module("pydub.silence")
            AudioSegment = pydub_mod.AudioSegment
            detect_silence = pydub_silence.detect_silence

            ext = Path(audio_path).suffix.lower()
            if ext == ".mp3":
                audio = AudioSegment.from_mp3(audio_path)
            elif ext in (".wav", ".wave"):
                audio = AudioSegment.from_wav(audio_path)
            else:
                audio = AudioSegment.from_file(audio_path)

            silent_ranges_ms = detect_silence(
                audio,
                min_silence_len=self.legacy_min_silence_len,
                silence_thresh=self.legacy_silence_thresh
            )

            merged_silences = []
            for current in silent_ranges_ms:
                if not merged_silences:
                    merged_silences.append(current)
                else:
                    prev = merged_silences[-1]
                    gap = current[0] - prev[1]
                    if gap < 50.0:
                        merged_silences[-1] = (prev[0], current[1])
                    else:
                        merged_silences.append(current)

            for idx, (start_ms, end_ms) in enumerate(merged_silences, start=1):
                start_sec = max(0.0, (start_ms / 1000.0) + self.pad_sec)
                end_sec = max(start_sec, (end_ms / 1000.0) - self.pad_sec)
                if end_sec - start_sec >= 0.2:
                    cuts.append(CutItem(
                        id=f"cut_silence_{idx}",
                        start=round(start_sec, 2),
                        end=round(end_sec, 2),
                        reason="silence",
                        source="auto"
                    ))
        except Exception as e:
            logger.error(f"[Legacy] Sessizlik algılama hatası: {e}", exc_info=True)

        return cuts

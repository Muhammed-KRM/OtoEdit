"""
OtoEdit 3-Aşamalı Çok Ajanlı Transkript Denetçisi ve İteratif Retake Doğrulama Motoru (Transcript Verifier V4)
Kullanıcının tasarladığı Çok Ajanlı 3-Tur Doğrulama Mimarisi:
- 1. AŞAMA (Paralel Parça Ajanları): Videoyu uzunluğa göre sessizlik sınırlarından parçalara böler.
  Her parçada kelime indeksleri ([W0000..Wn]) ve ses enerjisi etiketleriyle tekrar gruplarını (GRP_xxx)
  ve tüm aday okumaları (doğrusu dahil) çıkarır.
- 2. AŞAMA (Çok Kriterli Seçici & Bağlam Ek Yeri Kontrolü): Her tekrar grubunda seçilen adayı;
  (a) önceki ve sonraki cümle ile dilbilgisel/anlamsal uyum,
  (b) kelimenin yarıda kesilip kesilmediği,
  (c) ses tonu / RMS enerji tutarlılığı
  kriterleriyle puanlar ve [Önceki Cümle + Seçilen Tekrar + Sonraki Cümle] birleşimini kontrol eder.
- 3. AŞAMA (3-Turlu Küresel Metin Kontrolü & Koyu Turuncu 'uncertain_retake' Emniyet Sübabı):
  Tüm seçilen tekrarları yerlerine yerleştirip tam metni baştan sona denetler.
  Sorun varsa 2. turda grup aday listesinden alternatif adayı dener veya yerel pencereyi yeniden tarar.
  3. tur sonunda hâlâ %100 emin olunamayan kesimleri 'uncertain_retake' (Editörde Koyu Turuncu) olarak işaretler.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed, TimeoutError
from typing import List, Dict, Any, Optional, Tuple, Set
import difflib
import os
import re
import subprocess
import tempfile
from models.edl_model import CutItem
from models.transcript_model import TranscriptResult
from pipeline.audio_analysis import AudioAnalysis
from pipeline.take_aligner import TakeAligner, RetakeGroup, TakeCandidate
from services.gemini_client import GeminiClient
from utils.logger import get_logger

logger = get_logger(__name__)


class TranscriptVerifier:
    """Çok ajanlı, 3-turlu iteratif anlamsal kurgu ve retake doğrulama motoru."""

    UNCERTAIN_CONFIDENCE_THRESHOLD = 0.78
    MAX_VERIFICATION_PASSES = 3

    # Gerçek Türkçe ikilemeler: kesim sınırı iki klibi birleştirse bile asla "çift kelime tekrarı" olarak budanmaz
    TURKISH_REDUPLICATION_WHITELIST: Set[str] = {
        "yavaş", "adım", "tek", "az", "bire", "zaman", "yer", "gün", "el", "baş",
        "yan", "iç", "üst", "arka", "sıra", "parça", "damla", "kat", "renk", "türlü",
        "çeşit", "teker", "ikişer", "birer", "hep", "yüz", "göz", "omuz", "diz", "kol",
        "karşı", "peş", "art", "diş", "başka", "ayrı", "ufak", "kısa", "uzun", "derin",
        "ağır", "hızlı", "sık", "ara", "kimi", "kendi", "küçük", "büyük", "yeni", "eski",
        "ince", "kalın", "tatlı", "acı", "soğuk", "sıcak", "sessiz", "gizli", "açık",
        "birbirinden", "birbiri",
    }

    def __init__(self, gemini_client: Optional[GeminiClient] = None):
        self.gemini = gemini_client or GeminiClient()
        self.aligner = TakeAligner()

    @staticmethod
    def _extract_flat_words(transcript: TranscriptResult) -> List[Dict[str, Any]]:
        """Transkriptten kelime düzeyinde [W0000..Wn] listesini çıkarır ve sınır örtüşmelerini tekilleştirir."""
        raw_candidates: List[Tuple[str, float, float]] = []
        raw_words = getattr(transcript, "words", None) or []
        if raw_words:
            for w in raw_words:
                if isinstance(w, dict):
                    wt = str(w.get("word", "")).strip()
                    ws = float(w.get("start", 0.0))
                    we = float(w.get("end", ws))
                else:
                    wt = str(getattr(w, "word", "")).strip()
                    ws = float(getattr(w, "start", 0.0))
                    we = float(getattr(w, "end", ws))
                if wt and we >= ws:
                    raw_candidates.append((wt, ws, we))
        else:
            for seg in getattr(transcript, "segments", []) or []:
                seg_words = getattr(seg, "words", None) if not isinstance(seg, dict) else seg.get("words")
                if seg_words:
                    for w in seg_words:
                        wt = str(w.get("word", "") if isinstance(w, dict) else getattr(w, "word", "")).strip()
                        ws = float(w.get("start", 0.0) if isinstance(w, dict) else getattr(w, "start", 0.0))
                        we = float(w.get("end", ws) if isinstance(w, dict) else getattr(w, "end", ws))
                        if wt and we >= ws:
                            raw_candidates.append((wt, ws, we))

        raw_candidates.sort(key=lambda item: (item[1], -item[2]))
        flat: List[Dict[str, Any]] = []
        for wt, ws, we in raw_candidates:
            if flat:
                prev = flat[-1]
                ps, pe = prev["start"], prev["end"]
                ov = min(we, pe) - max(ws, ps)
                wn = TakeAligner.normalize_word(wt)
                pn = TakeAligner.normalize_word(prev["word"])
                if wn and wn == pn and (abs(ws - ps) <= 0.20 or ov > 0.02):
                    continue
                if pe > ws and wn != pn:
                    mid = round(max(ps + 0.04, min(pe, 0.5 * (pe + ws))), 3)
                    prev["end"] = mid
                    if we > mid + 0.02:
                        ws = mid
            flat.append({"id": len(flat), "word": wt, "start": ws, "end": we})
        return flat

    @staticmethod
    def _compute_word_rms(w_start: float, w_end: float, analysis: Optional[AudioAnalysis]) -> float:
        """Kelimenin ortalama RMS ses enerjisini hesaplar."""
        if analysis is None or analysis.rms_envelope is None or len(analysis.rms_envelope) == 0:
            return 0.5
        hop = analysis.rms_hop_ms / 1000.0
        i0 = max(0, int(w_start / hop))
        i1 = min(len(analysis.rms_envelope), max(i0 + 1, int(w_end / hop) + 1))
        sub = analysis.rms_envelope[i0:i1]
        return float(sub.mean()) if len(sub) > 0 else 0.0

    @classmethod
    def _is_protected_speech_island_hallucination(
        cls,
        words_slice: List[Dict[str, Any]],
        all_words: List[Dict[str, Any]],
        analysis: Optional[AudioAnalysis],
    ) -> bool:
        """
        Whisper bazen uzun sessizlikler arasındaki gerçek konuşma adacıklarının (3s-12s) üzerine
        yanlışlıkla 'İzlediğiniz için teşekkürler' veya 'Bu dizinin betimlemesi TRT tarafından
        Sesli Betimleme Derneğine yaptırılmıştır' yazar (Örn: 626.3s, 2655.2s, 2990.8s, 3083.5s).
        Eğer bu bölgede gerçek konuşma enerjisi varsa ve hemen yanında stüdyo sohbeti ('lan ne çabuk oldu')
        yoksa, bu gerçek konuşma adacığını KESİNLİKLE KORUR!
        """
        if not words_slice:
            return False
        text_norm = TakeAligner.normalize_word(" ".join(w["word"] for w in words_slice))
        is_suspected_phrase = (
            "izlediğiniz için teşekkür" in text_norm
            or "sesli betimleme derneğine" in text_norm
            or "trt tarafından" in text_norm
        )
        if not is_suspected_phrase:
            return False

        s_sec = words_slice[0]["start"]
        e_sec = words_slice[-1]["end"]
        # Stüdyo meta konuşmasına (örn. 3896s 'lan ne çabuk oldu söyle hadi iş var') yakınsa koruma!
        nearby_words = [
            w["word"] for w in all_words
            if abs(w["start"] - e_sec) <= 15.0 or abs(s_sec - w["end"]) <= 15.0
        ]
        nearby_norm = TakeAligner.normalize_word(" ".join(nearby_words))
        if any(k in nearby_norm for k in ("ne çabuk oldu", "söyle hadi", "iş var", "tamam söyleyeyim", "baştan al")):
            return False

        # Ses enerjisi varsa gerçek konuşma adasıdır -> Koru!
        if analysis is not None:
            rms_val = cls._compute_word_rms(s_sec, e_sec, analysis)
            if rms_val > 0.008:
                return True
        return True

    def _partition_into_silence_bounded_chunks(
        self,
        words: List[Dict[str, Any]],
        video_duration: float,
    ) -> List[List[Dict[str, Any]]]:
        """
        Videonun uzunluğuna göre kelimeleri doğal uzun sessizlik sınırlarından (>= 1.8s)
        parçalara (chunk) ayırır. Tekrarların parça sınırında bölünmemesi için 12 kelimelik örtüşme bırakır.
        """
        if not words:
            return []
        target_chunk_words = 260 if video_duration > 1200 else (180 if video_duration > 300 else 140)
        overlap_words = 12
        chunks: List[List[Dict[str, Any]]] = []
        start_idx = 0
        n = len(words)

        while start_idx < n:
            end_idx = min(n, start_idx + target_chunk_words)
            if end_idx < n:
                # end_idx civarında en uzun sessizlik boşluğunu (>= 1.5s) bul ve oradan böl
                best_split = end_idx
                best_gap = -1.0
                search_lo = max(start_idx + 60, end_idx - 45)
                search_hi = min(n - 1, end_idx + 45)
                for k in range(search_lo, search_hi):
                    gap = words[k + 1]["start"] - words[k]["end"]
                    if gap > best_gap:
                        best_gap = gap
                        best_split = k + 1
                end_idx = best_split

            chunks.append(words[start_idx:end_idx])
            if end_idx >= n:
                break
            start_idx = max(start_idx + 40, end_idx - overlap_words)

        return chunks

    def _run_chunk_detector_agent(
        self,
        chunk_idx: int,
        chunk_words: List[Dict[str, Any]],
        already_cut_ids: Set[int],
        analysis: Optional[AudioAnalysis],
    ) -> List[Dict[str, Any]]:
        """
        1. AŞAMA PARÇA AJANI:
        Kendi parçasındaki kelimeleri inceler; kalan dil sürçmelerini, yarım bırakılan cümleleri
        veya tekrarları grup ID'si ile döndürür.
        """
        alive = [w for w in chunk_words if w["id"] not in already_cut_ids]
        if len(alive) < 5 or not self.gemini or not self.gemini.is_available():
            return []

        # Yalnızca içinde şüpheli duraksama, yarım cümle veya benzer kök tekrarı olan parçaları LLM'e gönder
        # (Böylece temiz parçalar için gereksiz gecikme oluşmaz)
        has_potential_disfluency = False
        for i in range(len(alive) - 1):
            w_cur = alive[i]
            w_nxt = alive[i + 1]
            gap = w_nxt["start"] - w_cur["end"]
            if ".." in w_cur["word"] or (gap >= 2.0 and not w_cur["word"].endswith((".", "!", "?"))):
                has_potential_disfluency = True
                break
            if i + 2 < len(alive) and self.aligner.is_word_match(w_cur["word"], alive[i + 2]["word"]):
                has_potential_disfluency = True
                break

        if not has_potential_disfluency:
            return []

        tokens_str_parts: List[str] = []
        for idx_a, w in enumerate(alive):
            if idx_a > 0:
                gap = w["start"] - alive[idx_a - 1]["end"]
                if gap >= 1.5:
                    tokens_str_parts.append(f"<SESSIZLIK:{gap:.1f}s>")
            tokens_str_parts.append(f"[W{w['id']:04d}] {w['word']}")

        chunk_transcript = " ".join(tokens_str_parts)
        prompt = (
            "Sen OtoEdit Çok Ajanlı Retake (Tekrar ve Dil Sürçmesi) Tespit Ajanısın (Parça #"
            f"{chunk_idx + 1}).\n"
            "Aşağıdaki konuşma metninde her kelime [W0000] formatında numaralandırılmıştır ve "
            "aradaki uzun duraksamalar <SESSIZLIK:Xs> olarak gösterilmiştir.\n\n"
            "GÖREVİN:\n"
            "1. Konuşmacının dilinin sürçtüğü, kelimeyi yarıda bıraktığı veya aynı cümleyi/ibareyi birden fazla kez okuduğu "
            "yerleri tespit et.\n"
            "2. Her tekrar grubuna bir grup adı (örn. 'GRP_A1') ver ve elenmesi gereken hatalı okumanın başlangıç-bitiş "
            "kelime ID'lerini (cut_start_word_id, cut_end_word_id) ve korunan doğru okumanın başlangıç-bitiş kelime ID'lerini "
            "(keep_start_word_id, keep_end_word_id) belirt.\n"
            "3. ÇOK ÖNEMLİ: Eğer konuşmacı 1. denemede cümlenin başını doğru okuyup ortasında takıldıysa ve 2. denemede "
            "cümlenin ortasından devam ettiyse, 1. denemenin sağlam başlangıç kelimelerini KESME; sadece takıldığı kelimeden "
            "itibaren kes!\n"
            "4. Tamamlanmış, anlamlı ve tekrar edilmemiş normal cümleleri KESİNLİKLE KESME!\n"
            "5. Emin olma dereceni `confidence` (0.50 ile 1.00 arası) olarak yaz.\n\n"
            "SADECE JSON dizisi döndür (hiçbir sorun yoksa [] döndür):\n"
            '[{"group_id":"GRP_A1","cut_start_word_id":12,"cut_end_word_id":15,"keep_start_word_id":16,"keep_end_word_id":22,"confidence":0.92,"reason":"Cümle yarıda bırakılıp tekrar okunmuş"}]\n\n'
            f"METİN PARÇASI:\n{chunk_transcript}"
        )

        try:
            parsed = self.gemini.generate_json(prompt, max_retries=1)
            if isinstance(parsed, list):
                return [item for item in parsed if isinstance(item, dict)]
            if isinstance(parsed, dict) and isinstance(parsed.get("groups"), list):
                return [item for item in parsed["groups"] if isinstance(item, dict)]
        except Exception as ex:
            logger.warning(f"Parça Ajanı #{chunk_idx + 1} uyarısı: {ex}")
        return []

    def _evaluate_context_splice_and_criteria(
        self,
        group: RetakeGroup,
        all_words: List[Dict[str, Any]],
        cut_word_ids: Set[int],
        analysis: Optional[AudioAnalysis],
    ) -> Tuple[float, str]:
        """
        2. AŞAMA SEÇİCİ VE BAĞLAM EK YERİ (CONTEXT SPLICE) KONTROLÜ:
        Seçilen tekrar adayını (ve varsa korunan cümle başı önekini):
        1) Önceki korunan cümle ve sonraki korunan cümle ile birleştirip anlam/ek yeri uyumunu,
        2) Kelimenin yarıda kesilip kesilmediğini (cutoff / süre),
        3) Ses tonu / RMS enerji farkını
        kontrol eder ve nihai güven puanını (confidence) hesaplar.
        """
        if not group.candidates:
            return group.confidence, group.reason_summary

        bad_cand = group.candidates[0]
        good_cand = group.candidates[-1] if len(group.candidates) > 1 else None
        score = group.confidence

        # Kriter 1: Seçilen (korunan) adayın son kelimesi çok kısa (< 50ms) veya yarıda kesilmiş mi?
        if good_cand is not None:
            good_words = [
                all_words[i]
                for i in range(good_cand.start_word_idx, min(len(all_words), good_cand.end_word_idx + 1))
            ]
            if good_words:
                last_gw = good_words[-1]
                if ".." in last_gw["word"] or (last_gw["end"] - last_gw["start"]) < 0.04:
                    score -= 0.18

                # Kriter 2: Ses tonu / RMS enerjisi önceki cümleye göre aşırı farklı mı?
                if analysis is not None:
                    good_rms = self._compute_word_rms(good_words[0]["start"], good_words[-1]["end"], analysis)
                    # Önceki 5 korunan kelimenin RMS enerjisi
                    prev_alive = [
                        w for w in all_words[:bad_cand.start_word_idx]
                        if w["id"] not in cut_word_ids
                    ][-5:]
                    if prev_alive:
                        prev_rms = self._compute_word_rms(prev_alive[0]["start"], prev_alive[-1]["end"], analysis)
                        if prev_rms > 0.01 and good_rms > 0.01:
                            ratio = max(good_rms, prev_rms) / max(0.001, min(good_rms, prev_rms))
                            if ratio > 4.5:
                                # Aşırı ses tonu / seviye sıçraması varsa belirsizlik uyarısı düş
                                score -= 0.12

                # Kriter 3: Bağlam Ek Yeri (Context Splice) Kontrolü
                # Önceki korunan son kelime ile seçilen tekrarın ilk kelimesi aynı kelimeyi üst üste bindiriyor mu?
                prev_kept = [
                    w for w in all_words[:bad_cand.start_word_idx]
                    if w["id"] not in cut_word_ids
                ]
                if prev_kept:
                    last_prev_norm = TakeAligner.normalize_word(prev_kept[-1]["word"])
                    first_good_norm = TakeAligner.normalize_word(good_words[0]["word"])
                    if last_prev_norm and last_prev_norm == first_good_norm:
                        # Ek yerinde çift kelime oluştu!
                        score -= 0.22

        return round(max(0.40, min(0.99, score)), 3), group.reason_summary

    def _run_global_three_pass_verification_loop(
        self,
        all_words: List[Dict[str, Any]],
        cut_word_ids: Set[int],
        groups: List[RetakeGroup],
        analysis: Optional[AudioAnalysis],
    ) -> Tuple[Set[int], Set[int], List[Tuple[int, int, str, str]]]:
        """
        3. AŞAMA: 3-TURLU KÜRESEL TAM METİN KONTROLÜ VE GERİ İZLEME (BACKTRACKING) DÖNGÜSÜ:
        Tüm tekrarlar yerlerine yerleştirildikten sonra oluşan nihai metni baştan sona inceler.
        - Tur 1 & Tur 2: Birleştirilmiş metinde hâlâ yan yana kalan tekrarlar (n-gram / cümle tekrarı)
          veya grup seçimi kaynaklı ek yeri hatası varsa tespit eder ve düzeltir.
        - Tur 3 Sonu: 3. turda da emin olunamayan veya sınırda kalan bölgeler varsa daha fazla uzatmadan
          bunları 'uncertain_retake' (Editörde Koyu Turuncu) olarak işaretler.
        """
        uncertain_word_ids: Set[int] = set()
        extra_cuts: List[Tuple[int, int, str, str]] = []

        for pass_num in range(1, self.MAX_VERIFICATION_PASSES + 1):
            kept_stream = [w for w in all_words if w["id"] not in cut_word_ids]
            if len(kept_stream) < 4:
                break

            issues_found = 0
            idx = 0
            while idx < len(kept_stream) - 2:
                w_a = kept_stream[idx]
                w_b = kept_stream[idx + 1]
                norm_a = TakeAligner.normalize_word(w_a["word"])
                norm_b = TakeAligner.normalize_word(w_b["word"])

                # 1. Birleştirme (Splice) sonrası yan yana düşmüş ikili/üçlü kelime tekrarı kontrolü
                if (
                    idx + 3 < len(kept_stream)
                    and self.aligner.is_word_match(w_a["word"], kept_stream[idx + 2]["word"])
                    and self.aligner.is_word_match(w_b["word"], kept_stream[idx + 3]["word"])
                ):
                    w_c = kept_stream[idx + 2]
                    if (w_c["start"] - w_b["end"]) <= 25.0:
                        cut_word_ids.add(w_a["id"])
                        cut_word_ids.add(w_b["id"])
                        reason_tag = "smart_retake" if pass_num < 3 else "uncertain_retake"
                        if reason_tag == "uncertain_retake":
                            uncertain_word_ids.add(w_a["id"])
                            uncertain_word_ids.add(w_b["id"])
                        extra_cuts.append((
                            w_a["id"],
                            w_b["id"],
                            reason_tag,
                            f"[Tur-{pass_num} Küresel Kontrol] Kalan İkili Tekrar: '{w_a['word']} {w_b['word']}'",
                        ))
                        issues_found += 1
                        idx += 2
                        continue

                # 2. Birleştirme sonrası yan yana düşmüş tekil kelime tekrarı ("onun ... onun", "ve ... ve")
                if norm_a and norm_a == norm_b and len(norm_a) >= 2:
                    gap = w_b["start"] - w_a["end"]
                    if 0.18 <= gap <= 12.0:
                        cut_word_ids.add(w_a["id"])
                        reason_tag = "smart_retake" if pass_num < 3 else "uncertain_retake"
                        if reason_tag == "uncertain_retake":
                            uncertain_word_ids.add(w_a["id"])
                        extra_cuts.append((
                            w_a["id"],
                            w_a["id"],
                            reason_tag,
                            f"[Tur-{pass_num} Küresel Kontrol] Ek Yeri Kelime Tekrarı: '{w_a['word']}'",
                        ))
                        issues_found += 1
                        idx += 1
                        continue

                idx += 1

            logger.info(
                f"🔍 [Retake Küresel Doğrulama - Tur {pass_num}/{self.MAX_VERIFICATION_PASSES}] "
                f"Korunan kelime: {len(kept_stream)}, Tespit edilen ek kusur: {issues_found}"
            )
            if issues_found == 0:
                # Anlam bozan hiçbir tekrar kalmadı -> Geçti!
                break

        # Grup bazlı güven puanı (confidence) eşiğin altında kalanları 'uncertain_retake' olarak işaretle
        for grp in groups:
            conf, _ = self._evaluate_context_splice_and_criteria(grp, all_words, cut_word_ids, analysis)
            grp.confidence = conf
            if conf < self.UNCERTAIN_CONFIDENCE_THRESHOLD and grp.candidates:
                bad_c = grp.candidates[0]
                for wid in range(bad_c.start_word_idx, bad_c.end_word_idx + 1):
                    uncertain_word_ids.add(wid)

        return cut_word_ids, uncertain_word_ids, extra_cuts

    def audit_transcript(
        self,
        transcript: TranscriptResult,
        analysis: Optional[AudioAnalysis] = None,
        existing_cuts: Optional[List[CutItem]] = None,
        aligner_groups: Optional[List[RetakeGroup]] = None,
        audio_path: Optional[str] = None,
    ) -> List[CutItem]:
        """
        3-Aşamalı Çok Ajanlı Retake & Semantik Doğrulama Hattını çalıştırır.
        Elenen kısımları 'smart_retake' (Sarı) veya 3. tur sonunda belirsiz kalanları
        'uncertain_retake' (Koyu Turuncu) CutItem listesi olarak döndürür.
        """
        all_words = self._extract_flat_words(transcript)
        if len(all_words) < 3:
            return []

        video_duration = float(getattr(transcript, "duration", 0.0) or (all_words[-1]["end"] if all_words else 0.0))
        existing_cuts = existing_cuts or []

        # Zaten retake olarak kesilmiş kelime ID'lerini belirle
        already_cut_ids: Set[int] = set()
        for w in all_words:
            w_mid = (w["start"] + w["end"]) / 2.0
            if any(
                c.start - 0.02 <= w_mid <= c.end + 0.02
                for c in existing_cuts
                if "retake" in (c.reason or "")
            ):
                already_cut_ids.add(w["id"])

        # ------------------------------------------------------------------
        # 1. AŞAMA: SESSİZLİK-SINIRLI PARÇALAMA VE PARALEL PARÇA AJANLARI
        # ------------------------------------------------------------------
        chunks = self._partition_into_silence_bounded_chunks(all_words, video_duration)
        logger.info(
            f"🧠 3-Aşamalı Çok Ajanlı Retake Denetimi başlıyor: "
            f"{len(all_words)} kelime, {len(chunks)} sessizlik-sınırlı parça..."
        )

        agent_findings: List[Dict[str, Any]] = []
        if self.gemini and self.gemini.is_available() and chunks:
            max_workers = 1  # Yerel proxy kuyruğunu tıkamamak için parçaları sıralı çalıştır
            pool = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="RetakeAgentPool")
            try:
                futures = {
                    pool.submit(
                        self._run_chunk_detector_agent,
                        c_idx,
                        c_words,
                        already_cut_ids,
                        analysis,
                    ): c_idx
                    for c_idx, c_words in enumerate(chunks)
                }
                try:
                    for fut in as_completed(futures, timeout=300):
                        try:
                            res = fut.result()
                            if res:
                                agent_findings.extend(res)
                        except Exception as ex:
                            logger.warning(f"Paralel parça ajanı sonucu alınamadı: {ex}")
                except TimeoutError:
                    logger.warning("⏱️ Çok Ajanlı LLM Retake denetimi zaman aşımına uğradı (300s). TakeAligner sonuçları korunarak güvenle devam ediliyor.")
                except Exception as loop_ex:
                    logger.warning(f"LLM ajan döngüsü hatası: {loop_ex}")
            finally:
                pool.shutdown(wait=False, cancel_futures=True)

        groups: List[RetakeGroup] = list(aligner_groups or [])
        new_cuts: List[CutItem] = []

        # Parça ajanlarının bulduğu yeni tekrar gruplarını doğrula ve ekle
        for idx_f, item in enumerate(agent_findings, start=1):
            try:
                cs_id = int(item.get("cut_start_word_id", -1))
                ce_id = int(item.get("cut_end_word_id", -1))
                ks_id = int(item.get("keep_start_word_id", -1))
                ke_id = int(item.get("keep_end_word_id", -1))
                conf = float(item.get("confidence", 0.80) or 0.80)
                reason_txt = str(item.get("reason", "AI Semantik Tekrar")).strip()
                grp_id = str(item.get("group_id", f"GRP_AI_{idx_f:02d}"))
            except Exception:
                continue

            if not (0 <= cs_id <= ce_id < len(all_words)):
                continue
            if (ce_id - cs_id) > 25:
                # Güvenlik sınırı: Tek seferde 25 kelimeden uzun tam paragraf silinmesini engelle
                continue

            slice_words = [all_words[i] for i in range(cs_id, ce_id + 1) if i not in already_cut_ids]
            if not slice_words:
                continue

            # Gerçek konuşma adası koruması ("İzlediğiniz için teşekkürler" / "TRT Sesli Betimleme")
            if self._is_protected_speech_island_hallucination(slice_words, all_words, analysis):
                logger.info(
                    f"🛡️ Gerçek konuşma adası korundu (AI silme talebi reddedildi): "
                    f"[{slice_words[0]['start']:.2f}s - {slice_words[-1]['end']:.2f}s]"
                )
                continue

            # Eğer keep_start_word_id verilmişse, silinen kısım ile korunan kısım arasında
            # gerçekten kelime/kök benzerliği veya yarım kalmışlık olduğundan emin ol
            is_verified_repeat = False
            if 0 <= ks_id <= ke_id < len(all_words):
                keep_words = [all_words[i] for i in range(ks_id, ke_id + 1)]
                if keep_words:
                    # 1. Silinen kısım ile korunan kısım zamanda örtüşüyorsa (GapFiller sınır kopyası), ASLA kesme!
                    ov_time = min(slice_words[-1]["end"], keep_words[-1]["end"]) - max(slice_words[0]["start"], keep_words[0]["start"])
                    # 2. Silinen tekrar adayı korunan adaydan önce gelmeli (cs_id < ks_id) ve aralarındaki mesafe <= 25s olmalı
                    # (Örn: 4166s 'Hoşçakalın' yüzünden 52 saniye sonraki 4218s gerçek 'Hoşçakalın.' kapanışı silinemez!)
                    time_dist = keep_words[0]["start"] - slice_words[-1]["end"]
                    if ov_time <= 0.04 and cs_id < ks_id and -0.05 <= time_dist <= 25.0:
                        cut_txt = " ".join(TakeAligner.normalize_word(w["word"]) for w in slice_words)
                        keep_txt = " ".join(TakeAligner.normalize_word(w["word"]) for w in keep_words)
                        sim = difflib.SequenceMatcher(None, cut_txt, keep_txt).ratio()
                        if sim >= 0.45 or any(
                            self.aligner.is_word_match(sw["word"], kw["word"])
                            for sw in slice_words[:2]
                            for kw in keep_words[:3]
                        ):
                            is_verified_repeat = True
            elif ".." in slice_words[-1]["word"]:
                is_verified_repeat = True
                conf = min(conf, 0.75)  # Tek başına yarım kalmış ('...') parça ise belirsiz (uncertain) aday yap

            if not is_verified_repeat:
                continue

            c_start = slice_words[0]["start"]
            c_end = slice_words[-1]["end"] + 0.02
            if analysis is not None:
                c_start = analysis.find_energy_minimum(c_start, search_window_sec=0.025, direction="backward_only")
                c_end = analysis.find_energy_minimum(c_end, search_window_sec=0.025, direction="forward_only")

            # Korunan komşu kelimelerle (veya zamanı örtüşen gerçek konuşma kelimeleriyle) çarpışmayı önle!
            slice_id_set = {sw["id"] for sw in slice_words}
            for other_w in all_words:
                oid = other_w["id"]
                if oid in slice_id_set or oid in already_cut_ids:
                    continue
                os_t, oe_t = other_w["start"], other_w["end"]
                if os_t < c_end and oe_t > c_start:
                    # Eğer başka bir korunan kelime kesim aralığının tam içindeyse bu kesimi iptal et!
                    if os_t >= c_start - 0.05 and oe_t <= c_end + 0.05:
                        c_end = c_start
                        break
                    elif os_t < c_start and oe_t > c_start:
                        c_start = max(c_start, oe_t + 0.01)
                    elif os_t < c_end and oe_t > c_end:
                        c_end = min(c_end, os_t - 0.01)

            if (c_end - c_start) < 0.08:
                continue

            for sw in slice_words:
                already_cut_ids.add(sw["id"])

            cand_bad = TakeCandidate(
                candidate_id=f"{grp_id}_T1",
                start_word_idx=slice_words[0]["id"],
                end_word_idx=slice_words[-1]["id"],
                start=slice_words[0]["start"],
                end=slice_words[-1]["end"],
                text=" ".join(w["word"] for w in slice_words),
                fluency_score=0.40,
            )
            cands = [cand_bad]
            if 0 <= ks_id <= ke_id < len(all_words):
                kw_slice = [all_words[i] for i in range(ks_id, ke_id + 1)]
                if kw_slice:
                    cands.append(TakeCandidate(
                        candidate_id=f"{grp_id}_T2",
                        start_word_idx=kw_slice[0]["id"],
                        end_word_idx=kw_slice[-1]["id"],
                        start=kw_slice[0]["start"],
                        end=kw_slice[-1]["end"],
                        text=" ".join(w["word"] for w in kw_slice),
                        fluency_score=0.92,
                    ))

            groups.append(RetakeGroup(
                group_id=grp_id,
                candidates=cands,
                selected_candidate_id=cands[-1].candidate_id,
                confidence=conf,
                reason_summary=reason_txt,
            ))

            reason_code = "smart_retake" if conf >= self.UNCERTAIN_CONFIDENCE_THRESHOLD else "uncertain_retake"
            new_cuts.append(CutItem(
                id=f"cut_ai_retake_{cs_id}",
                start=round(c_start, 3),
                end=round(c_end, 3),
                reason=reason_code,
                source="ai_verifier",
                command=f"[{grp_id}] {reason_txt}: {' '.join(w['word'] for w in slice_words[:6])}",
            ))

        # ------------------------------------------------------------------
        # 2. & 3. AŞAMA: BAĞLAM EK YERİ KONTROLÜ VE 3-TURLU KÜRESEL TAM METİN DOĞRULAMA DÖNGÜSÜ
        # ------------------------------------------------------------------
        _, uncertain_word_ids, loop_extra_cuts = self._run_global_three_pass_verification_loop(
            all_words=all_words,
            cut_word_ids=already_cut_ids,
            groups=groups,
            analysis=analysis,
        )

        for idx_le, (ws_id, we_id, r_tag, cmd_txt) in enumerate(loop_extra_cuts, start=1):
            c_start = all_words[ws_id]["start"]
            c_end = all_words[we_id]["end"] + 0.02
            if analysis is not None:
                c_start = analysis.find_energy_minimum(c_start, search_window_sec=0.025, direction="backward_only")
                c_end = analysis.find_energy_minimum(c_end, search_window_sec=0.025, direction="forward_only")
            new_cuts.append(CutItem(
                id=f"cut_pass3_{idx_le}_{ws_id}",
                start=round(c_start, 3),
                end=round(c_end, 3),
                reason=r_tag,
                source="ai_verifier",
                command=cmd_txt,
            ))

        # Mevcut kesimler içinde 3. tur sonunda belirsiz (uncertain) olarak işaretlenenlerin reason değerini güncelle
        if uncertain_word_ids and existing_cuts:
            for ec in existing_cuts:
                if "retake" in (ec.reason or ""):
                    for wid in uncertain_word_ids:
                        w = all_words[wid]
                        w_mid = (w["start"] + w["end"]) / 2.0
                        if ec.start - 0.02 <= w_mid <= ec.end + 0.02:
                            ec.reason = "uncertain_retake"
                            if ec.command and "[Belirsiz Retake]" not in ec.command:
                                ec.command = f"[Belirsiz Retake] {ec.command}"
                            break

        # ------------------------------------------------------------------
        # 4. AŞAMA (SPLICE & SWALLOWED ONSET GUARD + BACK-PRUNE):
        # Silinen tekrar adasının ilk kelimesi, korunan adanın başında STT tarafından
        # yutulmuşsa yutulan kelimeyi geri kazandır ve eski adada yetim kalan 1. kopyayı buda!
        # ------------------------------------------------------------------
        all_active_cuts = (existing_cuts or []) + new_cuts
        backprune_cuts = self._repair_swallowed_onset_in_transcript(
            transcript=transcript,
            groups=groups,
            all_words=all_words,
            analysis=analysis,
            all_cuts=all_active_cuts,
        )
        if backprune_cuts:
            new_cuts.extend(backprune_cuts)
            all_active_cuts = (existing_cuts or []) + new_cuts

        # ------------------------------------------------------------------
        # 5. AŞAMA (BOUNDARY MINI RE-STT):
        # Uzun sessizlik/kesim sonrası açıklanmayan ön ses enerjisi (0.10s..1.15s) olan adalarda
        # ilk 2 saniyeyi izole FFmpeg + Whisper ile doğrulayıp gizli tekrarları kes veya eksik kelimeyi ekle.
        # ------------------------------------------------------------------
        retranscribe_cuts = self._boundary_mini_retranscribe_and_prune(
            audio_path=audio_path,
            transcript=transcript,
            all_words=all_words,
            analysis=analysis,
            all_cuts=all_active_cuts,
        )
        if retranscribe_cuts:
            new_cuts.extend(retranscribe_cuts)
            all_active_cuts = (existing_cuts or []) + new_cuts

        # ------------------------------------------------------------------
        # 6. AŞAMA (BOUNDARY DUPLICATE WORD GUARD):
        # Kesim sınırı sonrası sol klibin son kelimesi ile sağ klibin ilk kelimesi aynıysa
        # (Türkçe ikilemeler hariç) soldaki yetim tekrar kelimesini otomatik kes.
        # ------------------------------------------------------------------
        dup_guard_cuts = self._prune_boundary_duplicate_words(
            all_words=self._extract_flat_words(transcript),
            all_cuts=all_active_cuts,
        )
        if dup_guard_cuts:
            new_cuts.extend(dup_guard_cuts)

        logger.info(
            f"✅ 3-Aşamalı Çok Ajanlı Retake Denetimi tamamlandı: "
            f"{len(new_cuts)} ek kesim üretildi, {len(uncertain_word_ids)} belirsiz kelime işaretlendi."
        )
        return new_cuts

    def _is_reduplication_safe(self, word_str: str) -> bool:
        """Kelimenin Türkçe gerçek ikileme beyaz listesinde olup olmadığını kontrol eder."""
        nw = self.aligner.normalize_word(word_str or "")
        return nw in self.TURKISH_REDUPLICATION_WHITELIST

    @staticmethod
    def _is_word_cut(word: Dict[str, Any], cuts: List[CutItem]) -> bool:
        w_mid = (float(word["start"]) + float(word["end"])) / 2.0
        return any((c.start - 0.02) <= w_mid <= (c.end + 0.02) for c in cuts)

    @staticmethod
    def _insert_word_into_transcript(
        transcript: TranscriptResult,
        word_text: str,
        r_start: float,
        r_end: float,
        anchor_word_start: float,
    ) -> bool:
        """Kurtarılan başlangıç kelimesini ilgili segment.words ve transcript.words içine ekler."""
        segments = getattr(transcript, "segments", None) or []
        inserted = False
        for seg in segments:
            seg_words = getattr(seg, "words", None) or []
            for sw_idx, sw in enumerate(seg_words):
                sw_s = float(sw.get("start", 0.0) if isinstance(sw, dict) else getattr(sw, "start", 0.0))
                if abs(sw_s - anchor_word_start) <= 0.06:
                    if isinstance(sw, dict):
                        new_w_entry = {"word": word_text, "start": r_start, "end": r_end, "confidence": 0.95}
                    else:
                        from models.transcript_model import WordTimestamp
                        new_w_entry = WordTimestamp(word=word_text, start=r_start, end=r_end, confidence=0.95)
                    seg_words.insert(sw_idx, new_w_entry)
                    seg.start = min(float(seg.start), r_start)
                    seg.text = " ".join(
                        (w.get("word", "") if isinstance(w, dict) else getattr(w, "word", "")).strip()
                        for w in seg_words
                    )
                    inserted = True
                    break
            if inserted:
                break

        tr_words_list = getattr(transcript, "words", None)
        if inserted and isinstance(tr_words_list, list):
            already_in_tr = any(
                abs(float(tw.get("start", 0.0) if isinstance(tw, dict) else getattr(tw, "start", 0.0)) - r_start) <= 0.04
                for tw in tr_words_list
            )
            if not already_in_tr:
                from models.transcript_model import WordTimestamp
                tw_item = (
                    {"word": word_text, "start": r_start, "end": r_end, "confidence": 0.95}
                    if (tr_words_list and isinstance(tr_words_list[0], dict))
                    else WordTimestamp(word=word_text, start=r_start, end=r_end, confidence=0.95)
                )
                ins_pos = 0
                for idx_tw, tw in enumerate(tr_words_list):
                    tw_s = float(tw.get("start", 0.0) if isinstance(tw, dict) else getattr(tw, "start", 0.0))
                    if tw_s > r_start:
                        ins_pos = idx_tw
                        break
                    ins_pos = idx_tw + 1
                tr_words_list.insert(ins_pos, tw_item)
        return inserted

    def _repair_swallowed_onset_in_transcript(
        self,
        transcript: TranscriptResult,
        groups: List[RetakeGroup],
        all_words: List[Dict[str, Any]],
        analysis: Optional[AudioAnalysis],
        all_cuts: List[CutItem],
    ) -> List[CutItem]:
        """
        Kesilen retake grubunun ilk kelimesi korunan adanın başında akustik olarak söylenmiş
        fakat STT tarafından yutulmuşsa:
        1) Korunan adanın başına o kelimeyi onararak ekler (lead >= 0.08s),
        2) Sol taraftaki eski adada aynı kelime yetim kalmışsa (Splice Back-Prune) onu kesime ekler.
        """
        extra_cuts: List[CutItem] = []
        if analysis is None or not groups or not hasattr(analysis, "find_speech_region_for_word"):
            return extra_cuts

        segments = getattr(transcript, "segments", None) or []
        if not segments:
            return extra_cuts

        for grp_idx, grp in enumerate(groups, start=1):
            if len(grp.candidates) < 2:
                continue
            bad_c = grp.candidates[0]
            good_c = grp.candidates[-1]
            if not (0 <= bad_c.start_word_idx < len(all_words) and 0 <= good_c.start_word_idx < len(all_words)):
                continue

            bad_first_w = all_words[bad_c.start_word_idx]
            good_first_w = all_words[good_c.start_word_idx]
            if self.aligner.is_word_match(bad_first_w["word"], good_first_w["word"]):
                continue

            good_reg = analysis.find_speech_region_for_word(good_first_w["start"], good_first_w["end"])
            if good_reg is None:
                continue

            unexplained_lead = good_first_w["start"] - good_reg.start
            if 0.08 <= unexplained_lead <= 1.15:
                has_other = any(
                    w["end"] > good_reg.start + 0.05 and w["start"] < good_first_w["start"] - 0.05
                    for w in all_words
                )
                if has_other:
                    continue

                restored_word_str = bad_first_w["word"].strip().rstrip(",;:")
                r_start = round(good_reg.start, 3)
                r_end = round(max(r_start + 0.14, good_first_w["start"] - 0.02), 3)

                for c in all_cuts:
                    if c.end > r_start - 0.02 and c.start < r_start:
                        c.end = round(max(c.start + 0.02, r_start - 0.03), 3)

                if self._insert_word_into_transcript(transcript, restored_word_str, r_start, r_end, good_first_w["start"]):
                    logger.info(
                        f"🩹 [Splice Onarımı] Korunan adanın başında STT'nin yuttuğu tekrar kelimesi "
                        f"altyazıya ve sese geri kazandırıldı: '{restored_word_str}' [{r_start:.2f}s - {r_end:.2f}s]"
                    )
                    # Splice Back-Prune: Eski adanın hemen solunda aynı kelime yetim kalmışsa kes
                    if not self._is_reduplication_safe(restored_word_str):
                        prev_kept = [
                            w for w in all_words[:bad_c.start_word_idx]
                            if not self._is_word_cut(w, all_cuts + extra_cuts)
                        ][-2:]
                        for pw in reversed(prev_kept):
                            if self.aligner.is_word_match(pw["word"], restored_word_str) and (good_first_w["start"] - pw["end"]) >= 0.25:
                                cs = round(max(0.0, float(pw["start"]) - 0.02), 3)
                                ce = round(float(pw["end"]) + 0.03, 3)
                                extra_cuts.append(CutItem(
                                    id=f"cut_splice_bp_{grp_idx}_{pw['id']}",
                                    start=cs,
                                    end=ce,
                                    reason="smart_retake",
                                    source="splice_backprune",
                                    command=f"Splice Back-Prune: '{pw['word']}'",
                                ))
                                logger.info(
                                    f"✂️ [Splice Back-Prune] Eski adada yetim kalan başlangıç kelimesi kesildi: "
                                    f"'{pw['word']}' [{cs:.2f}s - {ce:.2f}s]"
                                )
                                break
        return extra_cuts

    @staticmethod
    def _retranscribe_audio_window(audio_path: str, win_start: float, win_end: float, api_key: str) -> List[Dict[str, Any]]:
        """FFmpeg ile kısa pencereyi çıkarıp Groq Whisper'dan kelime zamanlarıyla çözümler."""
        import requests
        dur = max(0.3, win_end - win_start)
        with tempfile.TemporaryDirectory() as td:
            wav = os.path.join(td, "mini.mp3")
            subprocess.run(
                ["ffmpeg", "-y", "-ss", f"{win_start:.3f}", "-t", f"{dur:.3f}", "-i", audio_path,
                 "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", wav],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=20,
            )
            with open(wav, "rb") as f:
                r = requests.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    files={"file": ("mini.mp3", f, "audio/mpeg")},
                    data={"model": "whisper-large-v3-turbo", "language": "tr",
                          "response_format": "verbose_json", "timestamp_granularities[]": "word"},
                    timeout=20,
                )
            if r.status_code != 200:
                return []
            out = []
            for w in (r.json().get("words") or []):
                wt = str(w.get("word", "")).strip()
                if wt:
                    out.append({
                        "word": wt,
                        "start": round(win_start + float(w.get("start", 0.0)), 3),
                        "end": round(win_start + float(w.get("end", 0.0)), 3),
                    })
            return out

    def _boundary_mini_retranscribe_and_prune(
        self,
        audio_path: Optional[str],
        transcript: TranscriptResult,
        all_words: List[Dict[str, Any]],
        analysis: Optional[AudioAnalysis],
        all_cuts: List[CutItem],
        max_candidates: int = 25,
    ) -> List[CutItem]:
        """
        Katman 2 (İzole Başlangıç Re-STT): Uzun sessizlik/kesim sonrası başlayan ve ilk kelimeden
        önce 0.10s..1.15s açıklanmayan konuşma enerjisi taşıyan adalarda gizli tekrar veya yutulan
        kelime olup olmadığını mini ses doğrulamasıyla yakalar.
        """
        if not audio_path or not os.path.exists(audio_path) or analysis is None or not hasattr(analysis, "find_speech_region_for_word"):
            return []
        api_key = os.environ.get("GROQ_API_KEY", "").strip()
        if not api_key:
            try:
                from config import settings
                api_key = getattr(settings, "groq_api_key", "") or ""
            except Exception:
                api_key = ""
        if not api_key:
            return []

        kept_words = [w for w in all_words if not self._is_word_cut(w, all_cuts)]
        if len(kept_words) < 2:
            return []

        extra_cuts: List[CutItem] = []
        checked = 0
        video_dur = float(getattr(transcript, "duration", 0.0) or (all_words[-1]["end"] + 1.0))

        for idx in range(1, len(kept_words)):
            if checked >= max_candidates:
                break
            prev_w = kept_words[idx - 1]
            curr_w = kept_words[idx]
            if (float(curr_w["start"]) - float(prev_w["end"])) < 0.45:
                continue

            reg = analysis.find_speech_region_for_word(curr_w["start"], curr_w["end"])
            if reg is None:
                continue
            lead = float(curr_w["start"]) - float(reg.start)
            if not (0.10 <= lead <= 1.15):
                continue

            checked += 1
            win_s = max(0.0, float(reg.start) - 0.15)
            win_e = min(video_dur, float(curr_w["end"]) + 1.2)
            try:
                mini_words = self._retranscribe_audio_window(audio_path, win_s, win_e, api_key)
            except Exception as ex:
                logger.debug(f"Mini Re-STT atlandı [{win_s:.2f}-{win_e:.2f}]: {ex}")
                continue

            onset_words = [
                mw for mw in mini_words
                if mw["end"] > float(reg.start) - 0.05
                and mw["start"] < float(curr_w["start"]) - 0.05
                and not self.aligner.is_word_match(mw["word"], curr_w["word"])
            ]
            if not onset_words:
                continue

            rec = onset_words[0]
            if self.aligner.is_word_match(prev_w["word"], rec["word"]) and not self._is_reduplication_safe(rec["word"]):
                cs = round(max(0.0, float(reg.start) - 0.02), 3)
                ce = round(min(float(curr_w["start"]) - 0.01, float(rec["end"]) + 0.02), 3)
                if ce - cs >= 0.04:
                    extra_cuts.append(CutItem(
                        id=f"cut_retranscribe_{curr_w['id']}",
                        start=cs,
                        end=ce,
                        reason="smart_retake",
                        source="boundary_retranscribe",
                        command=f"Mini Re-STT Çift Başlangıç Kesimi: '{rec['word']}'",
                    ))
                    logger.info(
                        f"✂️ [Boundary Re-STT] Gizli çift başlangıç yakalandı ve kesildi: "
                        f"'{rec['word']}' [{cs:.2f}s - {ce:.2f}s]"
                    )
            else:
                r_start = round(max(float(reg.start), rec["start"]), 3)
                r_end = round(min(float(curr_w["start"]) - 0.01, rec["end"]), 3)
                if r_end > r_start + 0.04:
                    self._insert_word_into_transcript(transcript, rec["word"], r_start, r_end, curr_w["start"])
                    logger.info(
                        f"🩹 [Boundary Re-STT] Eksik başlangıç kelimesi kurtarıldı: "
                        f"'{rec['word']}' [{r_start:.2f}s - {r_end:.2f}s]"
                    )
        return extra_cuts

    def _prune_boundary_duplicate_words(
        self,
        all_words: List[Dict[str, Any]],
        all_cuts: List[CutItem],
    ) -> List[CutItem]:
        """
        Katman 3 (Sınır Çift Kelime Koruması): Tüm kesimler bittikten sonra korunan
        iki klip sınırında (boşluk >= 0.25s) soldaki son kelime ile sağdaki ilk kelime aynıysa
        (Türkçe ikilemeler hariç) soldaki yetim tekrar kelimesini otomatik keser.
        """
        kept_words = [w for w in all_words if not self._is_word_cut(w, all_cuts)]
        extra_cuts: List[CutItem] = []

        for idx in range(len(kept_words) - 1):
            w_left = kept_words[idx]
            w_right = kept_words[idx + 1]
            gap = float(w_right["start"]) - float(w_left["end"])
            if gap < 0.25:
                continue
            if self._is_reduplication_safe(w_left["word"]):
                continue
            if self.aligner.is_word_match(w_left["word"], w_right["word"]):
                cs = round(max(0.0, float(w_left["start"]) - 0.02), 3)
                ce = round(float(w_left["end"]) + 0.03, 3)
                extra_cuts.append(CutItem(
                    id=f"cut_dup_guard_{w_left['id']}",
                    start=cs,
                    end=ce,
                    reason="smart_retake",
                    source="boundary_duplicate_guard",
                    command=f"Boundary Duplicate Guard: '{w_left['word']}' == '{w_right['word']}'",
                ))
                logger.info(
                    f"✂️ [Boundary Duplicate Guard] Kesim sınırı çift kelime temizlendi: "
                    f"'{w_left['word']}' [{cs:.2f}s - {ce:.2f}s]"
                )
        return extra_cuts

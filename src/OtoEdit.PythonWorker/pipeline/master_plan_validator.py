"""
Aşama 4: MasterPlanValidator.
Oluşturulan kurgu planını 6 katı mühendislik kuralına göre denetler ve onarır:
1. Tam süre (00:00 -> son saniye) kapsama kontrolü
2. Minimum zaman boşluğu (Eşleştirilmiş Kişi+Portre çiftlerini ve ardışık 1./2./3. sıralamaları korur!)
3. Altyazı kuşağı (Y ∈ [70%, 95%]) ve konuşmacı yüzü sıfır çarpışma garantisi
4. Tema saflığı (allow_gifs=False ise tüm sticker/gif'lerin temizlenmesi)
5. Olaya bağlı seyrek mikro-SFX (0.12 - 0.22 ses seviyesi, metronom döngüsü yasağı)
6. Cümle sınırına mıknatıslanmış (sentence-boundary snapped) yumuşak bölüm geçişleri
"""

from typing import Any, Dict, List, Optional, Set, Tuple
from pipeline.theme_profiles import (
    ThemeProfile,
    extract_turkish_semantic_title,
    resolve_sub_theme,
)
from utils.logger import get_logger

logger = get_logger("MasterPlanValidator")


class MasterPlanValidator:
    def validate_and_repair(
        self,
        overlays: List[Dict[str, Any]],
        sfx_list: List[Dict[str, Any]],
        transitions: List[Dict[str, Any]],
        theme_profile: ThemeProfile,
        video_duration: float,
        subtitles_enabled: bool = True,
        cuts: Optional[List[Tuple[float, float]]] = None,
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
        repaired_overlays: List[Dict[str, Any]] = []
        last_overlay_start = -999.0
        last_overlay_seq_start = -999.0
        last_paired_group = ""
        safe_duration = max(5.0, float(video_duration or 30.0))

        # Kesim aralıklarını normalize et ve birleştir (raw -> edited sequence zaman dönüşümü için)
        merged_cuts: List[Tuple[float, float]] = []
        for cs, ce in sorted(cuts or [], key=lambda x: float(x[0])):
            cs_f, ce_f = float(cs), float(ce)
            if ce_f <= cs_f:
                continue
            if merged_cuts and cs_f <= merged_cuts[-1][1] + 0.01:
                merged_cuts[-1] = (merged_cuts[-1][0], max(merged_cuts[-1][1], ce_f))
            else:
                merged_cuts.append((cs_f, ce_f))

        def raw_to_seq(t: float) -> float:
            removed = 0.0
            for cs, ce in merged_cuts:
                if t >= ce:
                    removed += (ce - cs)
                elif t > cs:
                    removed += (t - cs)
                    break
                else:
                    break
            return max(0.0, t - removed)

        def is_inside_cut(s: float, e: float) -> bool:
            mid = (s + e) / 2.0
            for cs, ce in merged_cuts:
                if (cs + 0.04 <= s <= ce - 0.04) and (cs + 0.04 <= mid <= ce - 0.04):
                    return True
            return False

        edited_duration = max(5.0, raw_to_seq(safe_duration))

        def clamp_or_drop_overlay_against_cuts(
            r_start: float, r_end: float, is_group_member: bool = False, is_sem: bool = False, is_stack_item: bool = False
        ) -> Optional[Tuple[float, float]]:
            """
            Kesim (Retake / Silence) sınırlarına göre katman zamanlamasını onarır (PROB-3.4):
            1. Katman kesim içinde başlıyorsa kesim sonuna (+0.04s) öteler.
            2. Katman bir kesimden hemen önce (< 0.35s "kırmızı bölge") başlıyorsa, yarım saniyelik
               milisaniye parlamasını (flash) önlemek için başlangıcı kesim sonrasına öteler.
            3. Tekil katman kesim sınırına taşıyorsa ve kesim öncesi >= 2.1s görünür süresi varsa
               bitişi kesim başına (-0.04s) kırpar; aksi halde kesim sonrasındaki konuşmaya uzatarak
               editörde en az ~2.4s okunabilir kalmasını sağlar.
            """
            st = max(0.2, min(safe_duration - 0.6, r_start))
            en = min(safe_duration - 0.1, max(st + 0.45, r_end))

            if merged_cuts and is_inside_cut(st, en):
                return None

            for cs, ce in merged_cuts:
                # Başlangıç tam kesim içindeyse kesim çıkışına taşı
                if cs - 0.02 <= st <= ce + 0.02:
                    st = round(ce + 0.04, 2)
                # Kesimden hemen önce (< 0.35s) başlayan katmanı kesim sonrasına taşı (0.2s flash önleme!)
                elif 0.0 < (cs - st) < 0.35:
                    shift_delta = (ce + 0.04) - st
                    st = round(ce + 0.04, 2)
                    if not is_stack_item:
                        en = round(min(safe_duration - 0.1, en + shift_delta), 2)

            if not is_stack_item:
                for cs, ce in merged_cuts:
                    if st < cs < en:
                        if (cs - st) >= 2.20:
                            en = round(cs - 0.04, 2)
                            break

            min_seq_dur = 0.85 if is_stack_item else (2.40 if is_sem else 2.20)
            seq_st = raw_to_seq(st)
            seq_en = raw_to_seq(en)
            guard_iters = 0
            while (seq_en - seq_st) < min_seq_dur and en < safe_duration - 0.2 and guard_iters < 4:
                needed = min_seq_dur - (seq_en - seq_st)
                en = round(min(safe_duration - 0.1, en + max(needed + 0.35, 1.2)), 2)
                # Eğer yeni bitiş tam kesim ortasına düştüyse kesim sonrasına taşı ki görünür süre gerçekten artsın
                for cs, ce in merged_cuts:
                    if cs < en < ce:
                        en = round(min(safe_duration - 0.1, ce + needed + 0.2), 2)
                        break
                seq_en = raw_to_seq(en)
                guard_iters += 1

            if (seq_en - seq_st) < 0.55:
                return None

            return round(st, 2), round(en, 2)

        # Kronolojik sırala (hem 'start' hem 'timestamp' destekli)
        sorted_ovs = sorted(
            overlays,
            key=lambda o: (
                float(o.get("start") if o.get("start") is not None else o.get("timestamp", 0.0)),
                int(o.get("stackSlot")) if o.get("stackSlot") is not None else -1,
                0 if str(o.get("type", "text")) == "text" else 1,
            ),
        )

        # Kısa videolarda (ör. 35s) min_gap'i video süresine göre esnet ki en az 3 olay sığabilsin
        effective_min_gap = min(
            theme_profile.min_gap_between_overlays_sec * 0.65,
            max(2.5, (safe_duration - 2.0) / 4.5),
        )

        seen_accepted_groups: Set[str] = set()

        for idx, raw_ov in enumerate(sorted_ovs):
            ov = dict(raw_ov)
            ov_type = str(ov.get("type", "text"))
            raw_start = float(ov.get("start") if ov.get("start") is not None else ov.get("timestamp", 0.0))
            raw_dur = float(ov.get("duration", 3.5))
            raw_end = float(ov.get("end") if ov.get("end") is not None else (raw_start + raw_dur))

            paired_group = str(ov.get("pairedGroupId") or ov.get("groupId") or "")
            is_stack_item = ov.get("stackSlot") is not None
            is_group_member = bool(is_stack_item or paired_group)
            is_sem = bool(ov.get("semanticPriority")) or is_group_member

            clamped = clamp_or_drop_overlay_against_cuts(
                raw_start, raw_end, is_group_member=is_group_member, is_sem=is_sem, is_stack_item=is_stack_item
            )
            if clamped is None:
                continue
            start, end = clamped
            min_allowed_dur = 0.65 if is_group_member else (1.15 if is_sem else 1.35)
            if end - start < min_allowed_dur:
                end = min(safe_duration - 0.1, start + min_allowed_dur)
            dur = round(max(min_allowed_dur, end - start), 2)

            # Kural 1: Tema Saflığı (Akademik/Kurumsal/Belgesel temalarda GIF/Sticker YASAK)
            if ov_type in ("sticker", "gif") and not theme_profile.allow_gifs:
                logger.info(f"[Validator] Tema '{theme_profile.id}' gereği sticker elendi: t={start}s")
                continue

            # Kural 2: Minimum Zaman Boşluğu & Atomik Grup Bütünlüğü (PROB-2.5)
            # - Daha önce kabul edilmiş bir grubun (`seen_accepted_groups`) tüm devam öğeleri (stackSlot 1, 2, 3...)
            #   veya Kişi+Portre eşleşmeleri (`pairedGroupId`) ASLA yarıda kesilmez!
            is_same_pair = bool(paired_group and (paired_group == last_paired_group or paired_group in seen_accepted_groups))
            req_gap = 0.35 if is_sem else effective_min_gap
            seq_start = raw_to_seq(start)

            if not is_same_pair and repaired_overlays:
                if (start - last_overlay_start < req_gap) or (seq_start - last_overlay_seq_start < req_gap):
                    continue

            # Kural 3: Altyazı Kuşağı (Y ∈ [70%, 95%]) ve Birim Kontrolü (0..100)
            pos_x = float(ov.get("positionX", 76.0))
            pos_y = float(ov.get("positionY", 20.0))
            if 0.0 < pos_x <= 1.0 and 0.0 < pos_y <= 1.0:
                pos_x *= 100.0
                pos_y *= 100.0
            if subtitles_enabled and pos_y >= 68.0:
                pos_y = 22.0

            ov["start"] = round(start, 2)
            ov["end"] = round(end, 2)
            ov["timestamp"] = round(start, 2)
            ov["duration"] = dur
            ov["positionX"] = round(pos_x, 2)
            ov["positionY"] = round(pos_y, 2)
            if not ov.get("id"):
                ov["id"] = f"ad_ov_{idx + 1}"

            # Kural 4: Metin Başlığı Doğrulaması, Dinamik Font Korunumu ve Mini-Tema Stili
            action_type = str(
                ov.get("actionType")
                or ("PROGRESSIVE_LIST" if ov.get("stackSlot") is not None else "SINGLE_TERM")
            )
            sub_theme = resolve_sub_theme(theme_profile, action_type)

            if ov_type == "text":
                raw_text = str(ov.get("text") or ov.get("content") or "")
                clean_title = extract_turkish_semantic_title(
                    raw_text, max_chars=max(36, theme_profile.max_chars_per_line)
                )
                if not clean_title or clean_title.upper() in ("DEĞERLİ İZLEYENLER", "DEĞERLİ İZLEYİCİLER", "ARKADAŞLAR"):
                    continue
                ov["text"] = clean_title
                ov["content"] = clean_title
                ov["font"] = theme_profile.font_family
                ov["fontFamily"] = theme_profile.font_family
                ov["fontSize"] = int(ov.get("fontSize") or theme_profile.title_font_size_1080p)
                ov["maxWidthCqi"] = int(ov.get("maxWidthCqi") or (30 if ov.get("stackSlot") is not None else 32))
                ov["lineHeight"] = float(ov.get("lineHeight") or 1.14)
                ov["color"] = ov.get("color") or theme_profile.text_color_hex
                ov["strokeColor"] = ov.get("strokeColor") or theme_profile.stroke_color_hex
                ov["strokeWidth"] = int(
                    ov.get("strokeWidth")
                    if ov.get("strokeWidth") is not None
                    else theme_profile.stroke_width_px
                )
                ov["backgroundBox"] = theme_profile.background_box
                ov["boxStyle"] = "rounded" if theme_profile.background_box else "none"
                ov["boxColor"] = theme_profile.box_color_hex
                ov["boxBgColor"] = theme_profile.box_color_hex
                ov["boxOpacity"] = theme_profile.box_opacity
                ov["preset"] = theme_profile.preset_id
                ov["actionType"] = action_type
                ov["subThemeRole"] = sub_theme.role_id
                ov["animation"] = ov.get("animation") or sub_theme.entry_animation
                ov["exitAnimation"] = ov.get("exitAnimation") or sub_theme.exit_animation
                ov["trackId"] = int(ov.get("trackId") or ov.get("track_id") or 2)
                ov["track_id"] = ov["trackId"]
            else:
                ov["actionType"] = action_type
                ov["subThemeRole"] = sub_theme.role_id
                ov["animation"] = ov.get("animation") or sub_theme.entry_animation
                ov["exitAnimation"] = ov.get("exitAnimation") or sub_theme.exit_animation
                ov["trackId"] = int(ov.get("trackId") or ov.get("track_id") or 3)
                ov["track_id"] = ov["trackId"]

            if paired_group:
                ov["pairedGroupId"] = paired_group
                ov["groupId"] = paired_group
                seen_accepted_groups.add(paired_group)

            repaired_overlays.append(ov)
            last_overlay_start = start
            last_overlay_seq_start = seq_start
            last_paired_group = paired_group

        # Kural 4.5: Kümülatif Liste / İkili Grup Sıkıştırması (Contiguous Slot Compaction) ve
        # Grup Ortak Bitiş Senkronizasyonu (PROB-2.5, PROB-3.3) — SADECE METİN ('text') KATMANLARI İÇİN!
        grouped_stack_map: Dict[str, List[Dict[str, Any]]] = {}
        grouped_image_map: Dict[str, List[Dict[str, Any]]] = {}
        for ov_item in repaired_overlays:
            p_grp = str(ov_item.get("pairedGroupId") or ov_item.get("groupId") or "")
            if p_grp and ov_item.get("stackSlot") is not None:
                if str(ov_item.get("type", "text")) == "image":
                    grouped_image_map.setdefault(p_grp, []).append(ov_item)
                else:
                    grouped_stack_map.setdefault(p_grp, []).append(ov_item)

        for p_grp, grp_items in grouped_stack_map.items():
            # Kümülatif listelerde ('1. ...', '2. ...', '3. ...') orijinal stackSlot sırasını ASLA bozma;
            # aksi halde erken zamanlı 3. madde 1. satıra çıkıp görsel sıra tersine döner!
            grp_items.sort(key=lambda x: (int(x.get("stackSlot", 0)), float(x.get("start", 0.0))))
            st_cnt = len(grp_items)

            # EĞER 2 maddeli kıyaslamada (PAIRED_TERMS) 1. madde ile 2. madde arasında >9.0sn görünür konuşma varsa
            # ('ÖN BEYİN' -> 25sn açıklama -> 'KERTENKELE BEYNİ'), 1. başlığın 25 saniye ekranda donup kalmaması için
            # ortak bitişi çöz ve her birini maks 4.8sn görünür süreli bağımsız başlık yap!
            if st_cnt == 2:
                seq_gap_pair = raw_to_seq(float(grp_items[1].get("start", 0.0))) - raw_to_seq(float(grp_items[0].get("start", 0.0)))
                if seq_gap_pair > 9.0:
                    for indep_ov in grp_items:
                        indep_ov["stackSlot"] = None
                        indep_ov["stackCount"] = 1
                        indep_ov["pairedGroupId"] = None
                        indep_ov["groupId"] = None
                        indep_ov["positionY"] = 24.0
                        indep_ov["trackId"] = 2
                        indep_ov["track_id"] = 2
                    continue

            prev_st_guard = -1.0
            for g_it in grp_items:
                cur_st = float(g_it.get("start", 0.0))
                if prev_st_guard >= 0.0 and cur_st < prev_st_guard + 0.35:
                    cur_st = round(min(safe_duration - 0.8, prev_st_guard + 0.45), 2)
                    g_it["start"] = cur_st
                    g_it["timestamp"] = cur_st
                prev_st_guard = cur_st
            # Grubun ortak bitişini, gruptan sonra gelen ilk yabancı katmanın başlangıcına (-0.08s) göre senkronla
            grp_max_start = max(float(x.get("start", 0.0)) for x in grp_items)
            grp_shared_end = max(float(x.get("end", grp_max_start + 1.2)) for x in grp_items)
            for other_ov in repaired_overlays:
                other_grp = str(other_ov.get("pairedGroupId") or other_ov.get("groupId") or "")
                other_st = float(other_ov.get("start", 0.0))
                if other_grp != p_grp and other_st > grp_max_start + 0.45:
                    if grp_shared_end > other_st - 0.08:
                        grp_shared_end = round(max(grp_max_start + 0.65, other_st - 0.08), 2)
                    break

            for new_slot, member_ov in enumerate(grp_items):
                member_ov["stackSlot"] = new_slot
                member_ov["stackCount"] = st_cnt
                member_ov["trackId"] = 1 + (new_slot % 5)
                member_ov["track_id"] = member_ov["trackId"]
                row = new_slot if new_slot < 4 else (new_slot - 4) % 4
                side_prefix = "LEFT_STACK" if new_slot < 4 else "RIGHT_STACK"
                if st_cnt == 2:
                    new_y = round(20.0 + row * 13.0, 1)
                else:
                    new_y = round(16.0 + row * 11.0, 1)
                member_ov["positionY"] = new_y
                member_ov["anchorSlot"] = f"{side_prefix}_{row + 1}"
                m_st = float(member_ov.get("start", 0.0))
                m_en = round(max(m_st + 0.65, grp_shared_end), 2)
                member_ov["end"] = m_en
                member_ov["duration"] = round(m_en - m_st, 2)

        # Kural 4.6: Görsel ('image') Katmanlarında Dikey Üst Üste Binme Önleyici & 2'şerli Sayfalama (PROB-IMG-STACK)
        # 1) Liste içi kişi görsellerini 2'şerli sayfala (Sayfa 1: slot 0-1 -> Y=23%, 52%; Sayfa 2: slot 2-3 -> Y=23%, 52%)
        for p_grp, img_items in grouped_image_map.items():
            img_items.sort(key=lambda x: (float(x.get("start", 0.0)), int(x.get("stackSlot", 0))))
            txt_grp = grouped_stack_map.get(p_grp, [])
            grp_end_cap = (
                max(float(x.get("end", 0.0)) for x in txt_grp)
                if txt_grp
                else max(float(x.get("end", 0.0)) for x in img_items)
            )
            for idx_img, img_ov in enumerate(img_items):
                slot_val = int(img_ov.get("stackSlot", idx_img))
                page_idx = slot_val // 2
                row_in_page = slot_val % 2
                img_ov["positionY"] = 23.0 if row_in_page == 0 else 52.0
                img_ov["trackId"] = 3 + row_in_page
                img_ov["track_id"] = img_ov["trackId"]
                img_ov["scale"] = min(float(img_ov.get("scale", 0.65)), 0.65)
                next_page_slot = (page_idx + 1) * 2
                next_page_candidates = [
                    x for x in img_items if int(x.get("stackSlot", 0)) >= next_page_slot
                ]
                m_st = float(img_ov.get("start", 0.0))
                if next_page_candidates:
                    nxt_st = float(next_page_candidates[0].get("start", grp_end_cap))
                    m_en = round(max(m_st + 0.65, nxt_st - 0.08), 2)
                else:
                    m_en = round(max(m_st + 0.65, grp_end_cap), 2)
                img_ov["end"] = m_en
                img_ov["duration"] = round(m_en - m_st, 2)

        # 2) Genel Görsel Çarpışma Koruması: Aynı anda aynı sütunda olan 2 görselin Y koordinatları asla <25% yakın olamaz
        all_images = [o for o in repaired_overlays if str(o.get("type", "")) == "image"]
        all_images.sort(key=lambda x: (float(x.get("start", 0.0)), int(x.get("stackSlot") or 0)))
        for i_a, img_a in enumerate(all_images):
            for img_b in all_images[i_a + 1 :]:
                st_a, en_a = float(img_a.get("start", 0.0)), float(img_a.get("end", 0.0))
                st_b, en_b = float(img_b.get("start", 0.0)), float(img_b.get("end", 0.0))
                if max(st_a, st_b) < min(en_a, en_b) - 0.05:
                    xa, xb = float(img_a.get("positionX", 80.9)), float(img_b.get("positionX", 80.9))
                    ya, yb = float(img_a.get("positionY", 24.0)), float(img_b.get("positionY", 24.0))
                    if abs(xa - xb) < 22.0 and abs(ya - yb) < 34.0:
                        # Eğer farklı sayfadaysa veya tekil görseller çakıştıysa (örn. Harari Y=23% + Homo Deus Y=52%):
                        # Hem dikey ayır (23% / 52%), hem ölçekleri küçült (<=0.58 ki dikey kitap kapağı üst portreye binmesin!),
                        # hem de ortak bitiş saniyesine kilitle ki ikisi aynı anda kaybolsun!
                        if ya <= 30.0:
                            img_a["positionY"] = 23.0
                            img_b["positionY"] = 52.0
                            img_a["scale"] = min(float(img_a.get("scale", 0.58)), 0.58)
                            img_b["scale"] = min(float(img_b.get("scale", 0.58)), 0.58)
                            shared_img_end = round(max(en_a, en_b), 2)
                            img_a["end"] = shared_img_end
                            img_a["duration"] = round(shared_img_end - st_a, 2)
                            img_b["end"] = shared_img_end
                            img_b["duration"] = round(shared_img_end - st_b, 2)
                            # Eşleşen kişi/eser yazılarını da aynı ortak bitişe kilitle ve alt alta diz
                            grp_a = str(img_a.get("pairedGroupId") or img_a.get("groupId") or "")
                            grp_b = str(img_b.get("pairedGroupId") or img_b.get("groupId") or "")
                            for tx_ov in repaired_overlays:
                                if str(tx_ov.get("type", "")) == "text":
                                    tg = str(tx_ov.get("pairedGroupId") or tx_ov.get("groupId") or "")
                                    if grp_a and tg == grp_a:
                                        tx_ov["positionY"] = 22.0
                                        tx_ov["end"] = shared_img_end
                                        tx_ov["duration"] = round(shared_img_end - float(tx_ov["start"]), 2)
                                    elif grp_b and tg == grp_b:
                                        tx_ov["positionY"] = 37.0
                                        tx_ov["trackId"] = 1
                                        tx_ov["track_id"] = 1
                                        tx_ov["end"] = shared_img_end
                                        tx_ov["duration"] = round(shared_img_end - float(tx_ov["start"]), 2)
                            if int(img_b.get("trackId", 3)) == int(img_a.get("trackId", 3)):
                                img_b["trackId"] = int(img_a.get("trackId", 3)) + 1
                                img_b["track_id"] = img_b["trackId"]
                        elif st_b - st_a >= 0.8:
                            img_a["end"] = round(st_b - 0.08, 2)
                            img_a["duration"] = round(img_a["end"] - st_a, 2)

        # 3) Tekil Katman Görünür Süre Tavanı (Max 5.8sn görünür süre) & Sonradan Oluşan Yazı-Yazı / Yazı-Görsel Çakışma Kırpıcısı
        for ov_cap in repaired_overlays:
            if ov_cap.get("stackSlot") is None:
                st_c = float(ov_cap.get("start", 0.0))
                en_c = float(ov_cap.get("end", st_c + 3.0))
                if raw_to_seq(en_c) - raw_to_seq(st_c) > 5.8:
                    # Görünür süre 5.8sn olacak şekilde bitişi geri çek
                    target_seq_end = raw_to_seq(st_c) + 5.2
                    probe_t = st_c + 2.5
                    while probe_t < en_c and raw_to_seq(probe_t) < target_seq_end:
                        probe_t += 0.15
                    ov_cap["end"] = round(min(en_c, max(st_c + 2.2, probe_t)), 2)
                    ov_cap["duration"] = round(ov_cap["end"] - st_c, 2)

        repaired_overlays.sort(key=lambda x: (float(x.get("start", 0.0)), int(x.get("stackSlot") or 0)))
        for i_o, ov_a in enumerate(repaired_overlays):
            for ov_b in repaired_overlays[i_o + 1 :]:
                if str(ov_a.get("type", "")) == "image" and str(ov_b.get("type", "")) == "image":
                    continue
                grp_a = str(ov_a.get("pairedGroupId") or ov_a.get("groupId") or "")
                grp_b = str(ov_b.get("pairedGroupId") or ov_b.get("groupId") or "")
                if grp_a and grp_a == grp_b:
                    continue
                st_a, en_a = float(ov_a.get("start", 0.0)), float(ov_a.get("end", 0.0))
                st_b, en_b = float(ov_b.get("start", 0.0)), float(ov_b.get("end", 0.0))
                if min(raw_to_seq(en_a), raw_to_seq(en_b)) - max(raw_to_seq(st_a), raw_to_seq(st_b)) > 0.04:
                    xa, ya = float(ov_a.get("positionX", 50.0)), float(ov_a.get("positionY", 24.0))
                    xb, yb = float(ov_b.get("positionX", 50.0)), float(ov_b.get("positionY", 24.0))
                    min_dy = 11.0 if (ov_a.get("type") == "text" and ov_b.get("type") == "text") else 22.0
                    if abs(xa - xb) < 25.0 and abs(ya - yb) < min_dy:
                        if st_b > st_a + 0.60:
                            ov_a["end"] = round(st_b - 0.08, 2)
                            ov_a["duration"] = round(max(0.65, ov_a["end"] - st_a), 2)
                            # Eğer ov_a'nın eşli görseli/yazısı varsa onun bitişini de aynı anda kapat!
                            if grp_a:
                                for peer in repaired_overlays:
                                    if peer is not ov_a and str(peer.get("pairedGroupId") or peer.get("groupId") or "") == grp_a and peer.get("stackSlot") is None:
                                        p_st = float(peer.get("start", 0.0))
                                        if st_b > p_st + 0.60:
                                            peer["end"] = ov_a["end"]
                                            peer["duration"] = round(max(0.65, peer["end"] - p_st), 2)
                        else:
                            ov_b["positionY"] = 38.0 if ya < 30.0 else 16.0

        # Kural 5: Geçiş (Transitions) Denetimi ve Kesim Sınırına Mikro-Mıknatıslama (PROB-6.4)
        # Eski 3.5s jump-cut mıknatısı cümle sonundaki geçişleri cümle ortası nefes kesimlerine çekiyordu;
        # artık yalnızca 0.25s mikro-toleransla kesim sınırına hizalanır ve aktif liste gruplarının ortasına düşmez!
        keep_clips: List[Tuple[float, float]] = []
        cursor_t = 0.0
        for cs, ce in merged_cuts:
            if cs - cursor_t >= 0.12:
                keep_clips.append((cursor_t, cs))
            cursor_t = max(cursor_t, ce)
        if safe_duration - cursor_t >= 0.12:
            keep_clips.append((cursor_t, safe_duration))

        clip_boundaries: List[Tuple[float, float]] = [
            (keep_clips[i - 1][1], keep_clips[i][0])
            for i in range(1, len(keep_clips))
        ]

        active_group_spans: List[Tuple[float, float]] = [
            (
                min(float(x.get("start", 0.0)) for x in g_list),
                max(float(x.get("end", 0.0)) for x in g_list),
            )
            for g_list in grouped_stack_map.values()
            if g_list
        ]

        def snap_to_clip_boundary(raw_t: float) -> float:
            target_t = raw_t
            # Aktif bir sıralama/ikili kavram grubunun tam ortasına geçiş düşmesini engelle
            for g_st, g_en in active_group_spans:
                if (g_st - 0.30) <= target_t <= (g_en + 0.30):
                    target_t = round(min(safe_duration - 1.5, g_en + 0.25), 2)
            if not clip_boundaries:
                return target_t
            # 1. Geçiş zamanı doğrudan bir kesim aralığının [prev_end, next_start] içindeyse veya 0.25s mikro komşuluğundaysa next_start'a hizala
            for prev_end, next_start in clip_boundaries:
                if (prev_end - 0.25) <= target_t <= (next_start + 0.25):
                    return next_start
            return target_t

        # Uzun videolarda ilk 20 saniyede gereksiz jump-cut geçişi çıkmasını önle,
        # ancak 20s sonrasındaki tüm gerçek semantik konu/bölüm geçişlerini koru!
        min_tr_edge_seq = 20.0 if edited_duration >= 90.0 else min(5.0, max(1.5, edited_duration * 0.08))
        min_tr_gap_seq = 18.0 if edited_duration >= 150.0 else min(8.0, max(4.0, edited_duration * 0.15))
        repaired_transitions: List[Dict[str, Any]] = []
        last_tr_seq_ts = -999.0
        for idx, tr in enumerate(sorted(transitions, key=lambda t: float(t.get("timestamp", 0.0)))):
            tr_id = str(tr.get("id") or "")
            # Eski jump-cut kaynaklı ('ad_tr_cut_...') geçişleri temizle
            if tr_id.startswith("ad_tr_cut_") and edited_duration >= 90.0:
                continue
            raw_ts = float(tr.get("timestamp") or tr.get("boundaryTime") or 0.0)
            ts = snap_to_clip_boundary(raw_ts)
            seq_ts = raw_to_seq(ts)
            if seq_ts <= min_tr_edge_seq or seq_ts >= edited_duration - min_tr_edge_seq:
                continue
            if (seq_ts - last_tr_seq_ts < min_tr_gap_seq) and repaired_transitions:
                continue
            tr_type = str(tr.get("type") or "slideleft")
            if tr_type not in ("slideleft", "smoothleft"):
                tr_type = "slideleft"
            snapped_val = round(ts, 2)
            repaired_transitions.append({
                "id": tr.get("id") or f"ad_transition_{idx + 1}",
                "timestamp": snapped_val,
                "boundaryTime": snapped_val,
                "boundarySourceTime": snapped_val,
                "type": tr_type,
                "transitionType": tr_type,
                "duration": round(float(tr.get("duration", 0.40)), 2),
            })
            last_tr_seq_ts = seq_ts

        # Kural 5.5: Sahne Geçişi ve İlk Yazı Katmanı Arasında +0.45s Lead-In Stagger (PROB-6.4)
        # Sahne geçişi (transition) ile aynı saniyede başlayan yazıların geçiş animasyonuyla çarpışmasını önler
        for tr in repaired_transitions:
            tr_ts = float(tr.get("timestamp") or 0.0)
            for ov_item in repaired_overlays:
                ov_st = float(ov_item.get("start") or 0.0)
                if (tr_ts - 0.10) <= ov_st <= (tr_ts + 0.35):
                    new_st = round(tr_ts + 0.45, 2)
                    ov_en = float(ov_item.get("end") or (new_st + 1.5))
                    if ov_en - new_st < 0.85:
                        ov_en = round(min(safe_duration - 0.1, new_st + 1.35), 2)
                    ov_item["start"] = new_st
                    ov_item["timestamp"] = new_st
                    ov_item["end"] = ov_en
                    ov_item["duration"] = round(ov_en - new_st, 2)

        # Kural 6: 1-e-1 Görsel-İşitsel Senkrezis & Geçiş Ses Çeşitliliği Korunumu (PROB-6.5)
        sfx_preset_map = {
            "capcut-swish-large": ("capcut-swish-large", "Swish Whoosh (Large 794558)", 0.81, "whoosh"),
            "whoosh": ("capcut-swish-large", "Swish Whoosh (Large 794558)", 0.81, "whoosh"),
            "whoosh-fast": ("capcut-swish-large", "Swish Whoosh (Large 794558)", 0.81, "whoosh"),
            "cinematic-swell": ("capcut-swish-large", "Swish Whoosh (Large 794558)", 0.81, "whoosh"),
            "pop": ("pop-bubble", "Pop Baloncuk (Kavram)", 0.25, "pop"),
            "pop-bubble": ("pop-bubble", "Pop Baloncuk (Kavram)", 0.25, "pop"),
            "ding": ("ding-bright", "Ding Parlak Çan (Tın)", 0.90, "ui"),
            "ding-bright": ("ding-bright", "Ding Parlak Çan (Tın)", 0.90, "ui"),
            "keyboard": ("keyboard-type", "Mekanik Klavye (Daktilo)", 0.45, "ui"),
            "keyboard-type": ("keyboard-type", "Mekanik Klavye (Daktilo)", 0.45, "ui"),
            "keyboard-typing": ("keyboard-type", "Mekanik Klavye (Daktilo)", 0.45, "ui"),
            "impact": ("capcut-swish-large", "Swish Whoosh (Large 794558)", 0.81, "whoosh"),
        }

        repaired_sfx: List[Dict[str, Any]] = []
        seen_paired_sfx_groups: Set[str] = set()

        for idx, ov in enumerate(repaired_overlays):
            ov_id = str(ov.get("id") or f"ov_{idx + 1}")
            ov_type = str(ov.get("type", "text"))
            paired_grp = str(ov.get("pairedGroupId") or "")
            stack_slot = ov.get("stackSlot")

            # Kişi+Portre çiftinde (stackSlot None ve aynı pairedGroupId) sesi yalnızca 1 kez tetikle
            if paired_grp and stack_slot is None:
                if paired_grp in seen_paired_sfx_groups:
                    continue
                seen_paired_sfx_groups.add(paired_grp)

            action_type = str(
                ov.get("actionType")
                or (
                    "PROGRESSIVE_LIST"
                    if stack_slot is not None
                    else ("CONCEPT_IMAGE_CARD" if ov_type == "image" else "SINGLE_TERM")
                )
            )
            sub_theme = resolve_sub_theme(theme_profile, action_type)
            ts = round(float(ov["start"]), 2)
            preset_id, name, def_dur, cat = sfx_preset_map.get(
                sub_theme.sfx_preset_id, ("pop-bubble", "Pop Baloncuk (Kavram)", 0.25, "pop")
            )
            repaired_sfx.append({
                "id": f"ad_sfx_{ov_id}",
                "name": name,
                "title": name,
                "presetId": preset_id,
                "synthPreset": preset_id,
                "type": sub_theme.sfx_type,
                "category": cat,
                "sourceUrl": f"sfx://{preset_id}",
                "timestamp": ts,
                "start": ts,
                "duration": round(float(sub_theme.sfx_duration or def_dur), 2),
                "volume": round(float(sub_theme.sfx_volume), 2),
                "subThemeRole": sub_theme.role_id,
                "boundOverlayId": ov_id,
            })

        # Kullanıcının manuel eklediği ('sfx_...' ID'li) özel SFX kliplerini koru
        for orig_sfx in (sfx_list or []):
            if not isinstance(orig_sfx, dict):
                continue
            orig_id = str(orig_sfx.get("id") or "")
            if orig_id.startswith("sfx_"):
                user_sfx = dict(orig_sfx)
                s_val = float(
                    user_sfx.get("start")
                    if user_sfx.get("start") is not None
                    else (user_sfx.get("timestamp") or 0.0)
                )
                user_sfx["start"] = round(s_val, 2)
                user_sfx["timestamp"] = round(s_val, 2)
                user_sfx.setdefault("presetId", str(user_sfx.get("synthPreset") or "pop-bubble"))
                repaired_sfx.append(user_sfx)

        # Onaylanan her sahne geçişine geçiş türüne uygun SFX bağla (PROB-6.5: LlmDirector çeşitliliğini koru!)
        for tr_idx, tr in enumerate(repaired_transitions):
            tr_ts = float(tr.get("timestamp") or tr.get("boundaryTime") or 0.0)
            tr_type = str(tr.get("type") or "smoothleft")
            if tr_type in ("zoomin", "zoomout"):
                tr_sfx_preset, tr_sfx_name, tr_sfx_dur, tr_sfx_vol, tr_sfx_cat = (
                    "whoosh-fast", "Fast Zoom Whoosh", 0.45, 0.55, "whoosh"
                )
                lead_in = 0.12
            elif tr_type in ("dissolve", "fade", "fadeblack"):
                tr_sfx_preset, tr_sfx_name, tr_sfx_dur, tr_sfx_vol, tr_sfx_cat = (
                    "cinematic-swell", "Cinematic Ambient Swell", 0.90, 0.50, "whoosh"
                )
                lead_in = 0.25
            elif tr_type in ("circleopen", "circleclose"):
                tr_sfx_preset, tr_sfx_name, tr_sfx_dur, tr_sfx_vol, tr_sfx_cat = (
                    "pop-bubble", "Circle Reveal Pop", 0.35, 0.55, "pop"
                )
                lead_in = 0.05
            else:
                tr_sfx_preset, tr_sfx_name, tr_sfx_dur, tr_sfx_vol, tr_sfx_cat = (
                    "capcut-swish-large", "Swish Whoosh (Large 794558)", 0.81, 0.60, "whoosh"
                )
                lead_in = 0.15

            # Akustik Zirve Senkrezisi: Whoosh sesinin en şiddetli tepe noktası (peak)
            # tam görsel sahne geçişi anına (tr_ts) denk gelsin diye ses lead-in kadar önce başlar
            sfx_ts = round(max(0.05, tr_ts - lead_in), 2)
            if not any(
                abs(float(s.get("start", 0.0)) - sfx_ts) < 0.22 and s.get("isTransitionSfx")
                for s in repaired_sfx
            ):
                repaired_sfx.append({
                    "id": f"ad_sfx_tr_{tr_idx + 1}",
                    "name": tr_sfx_name,
                    "title": tr_sfx_name,
                    "presetId": tr_sfx_preset,
                    "synthPreset": tr_sfx_preset,
                    "type": tr_sfx_cat,
                    "category": tr_sfx_cat,
                    "sourceUrl": f"sfx://{tr_sfx_preset}",
                    "timestamp": sfx_ts,
                    "start": sfx_ts,
                    "duration": tr_sfx_dur,
                    "volume": tr_sfx_vol,
                    "subThemeRole": "TOPIC_TRANSITION",
                    "isTransitionSfx": True,
                })

        repaired_sfx.sort(key=lambda s: float(s.get("start", s.get("timestamp", 0.0))))
        return repaired_overlays, repaired_sfx, repaired_transitions

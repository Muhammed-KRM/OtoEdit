"""
Aşama 3A: Çoklu Kaynak Web Görsel Toplayıcı (WebImageCrawler),
Wikipedia REST Portre/Kavram Çözücüsü ve OpenCV Slayt/Metin Kirliliği Ön Filtresi.
"""

import hashlib
import html
import json
import os
import re
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Set, Tuple

try:
    import cv2
    import numpy as np
except Exception:
    cv2 = None
    np = None

try:
    import requests
except Exception:
    requests = None

from utils.logger import get_logger

logger = get_logger("WebImageCrawler")


class WebImageCrawler:
    """
    Kişi tanıtımları için Wikipedia REST API (tr.wikipedia.org & en.wikipedia.org) üzerinden
    doğrulanmış tarihsel portre/fotoğraf çeker; somut kavramlar için Pexels, Wikipedia ve
    Wikimedia Commons kaynaklarını tarar; haber/tabloid/ödev sitelerini kesin olarak engeller.
    """

    BROWSER_HEADERS = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        )
    }

    # Wikimedia Foundation API politikasına uygun User-Agent (403 hatasını önler)
    WIKI_HEADERS = {
        "User-Agent": "OtoEditAutonomousDirector/2.0 (https://otoedit.local; studio@otoedit.local) python-requests/2.31"
    }

    BLOCKED_DOMAINS = (
        "shutterstock", "istockphoto", "gettyimages", "alamy",
        "123rf", "dreamstime", "depositphotos", ".svg", ".gif", ".pdf", ".djvu",
        # Haber, tabloid, forum, ödev, okul ve e-ticaret siteleri (alakasız görsel kirliliğini önler)
        "meb.gov.tr", "k12.tr", "ilkokul", "ortaokul", "lisesi", "belediye",
        "wa00", "whatsapp", "haber", "gazete", "sivasekspres", "nefes.com.tr", "tgrthaber",
        "yeniakit", "oncusehir", "habergo", "risalehaber", "yenicaggazetesi",
        "sansasyonel", "bilecikhaber", "ensonhaber", "milliyet", "hurriyet",
        "sabah.com", "sozcu.com", "cumhuriyet.com", "chegg", "eodev",
        "nadirkitap", "trendyol", "hepsiburada", "pinterest", "facebook",
        "instagram", "tiktok", "ytimg", "youtube", "blogspot", "wordpress",
        "eksisozluk", "uludagsozluk", "kizlarsoruyor", "onedio",
    )

    def __init__(self, work_dir: str, pexels_client: Any = None):
        self.work_dir = work_dir
        self.pexels = pexels_client
        self.used_links: Set[str] = set()
        self.used_image_stems: Set[str] = set()
        self.entity_portrait_cache: Dict[str, List[Dict[str, Any]]] = {}
        os.makedirs(self.work_dir, exist_ok=True)

    @staticmethod
    def _canonical_image_stem(url: str) -> str:
        """
        Wikimedia/web görsel URL'sinden kırpım eklerini ('_(cropped)', '_(3x4_cropped)', '330px-')
        temizleyerek kanonik dosya kökünü döndürür; böylece aynı yazar fotoğrafının farklı kırpımı
        hemen arkasından gelen eser kartında ('PSİKOPOLİTİKA' -> Byung-Chul Han portresi) mükerrer kullanılmaz!
        """
        if not url:
            return ""
        clean_u = urllib.parse.unquote(url.split("?", 1)[0]).strip().lower()
        fname = clean_u.rsplit("/", 1)[-1]
        fname = re.sub(r"^\d+px-", "", fname)
        fname = re.sub(r"\.[a-z0-9]{2,5}$", "", fname)
        fname = re.sub(r"[\(_\-\s]*(?:\d+x\d+[\s_\-]*)?(?:cropped|crop|portrait|headshot)[\)_\-\s]*", "", fname)
        fname = re.sub(r"[^a-z0-9çğıöşü]+", "_", fname).strip("_")
        return fname

    @staticmethod
    def _strip_subclause_qualifiers(raw_title: str) -> str:
        """
        'Bakara Suresi 219. Ayet', 'Türk Ceza Kanunu 142. Madde', 'Devlet 4. Kitap' gibi
        alt-bölüm/ayet/madde/fasıl numaralarını soyarak ana ansiklopedik madde başlığını döndürür (PROB-5.1).
        """
        if not raw_title:
            return ""
        cleaned = re.sub(
            r"\b\d+\s*\.?\s*(?:ayet(?:i|te|ten)?|madde(?:si|de|den)?|bölüm(?:ü|de)?|"
            r"bab(?:ı|da)?|fasıl|cilt|kitap|kısım|bend(?:i)?|fıkra(?:sı)?)\b.*$",
            "",
            raw_title,
            flags=re.IGNORECASE | re.UNICODE,
        ).strip(" ,.;:-–—")
        cleaned = re.sub(r"\s+\d+\s*$", "", cleaned).strip()
        return cleaned or raw_title.strip()

    def gather_person_portrait_candidates(
        self,
        wiki_title_tr: str,
        wiki_title_en: str = "",
        max_candidates: int = 3,
        is_work: bool = False,
    ) -> List[Dict[str, Any]]:
        """
        Kişi / Alim / Filozof ve Eser tanıtımlarında (PERSON_INTRODUCTION / WORK_INTRODUCTION)
        Türkçe ve İngilizce Wikipedia özet görsellerini, MediaWiki arama + Wikidata P18 köprüsünü,
        madde içi görselleri (generator=images), Wikimedia Commons ve Bing adaylarını toplar (PROB-5.1, PROB-5.2, PROB-5.3).
        """
        entity_key = f"{'work' if is_work else 'person'}:{(wiki_title_tr or wiki_title_en).strip().lower()}"
        if not is_work and entity_key in self.entity_portrait_cache and self.entity_portrait_cache[entity_key]:
            return [dict(c) for c in self.entity_portrait_cache[entity_key][:max_candidates]]

        raw_pool: List[Dict[str, Any]] = []
        tr_titles: List[str] = []
        for cand_t in (wiki_title_tr, self._strip_subclause_qualifiers(wiki_title_tr)):
            if cand_t and cand_t.strip() and cand_t.strip() not in tr_titles:
                tr_titles.append(cand_t.strip())

        en_titles: List[str] = []
        for cand_e in (wiki_title_en, self._strip_subclause_qualifiers(wiki_title_en)):
            if cand_e and cand_e.strip() and cand_e.strip() not in en_titles:
                en_titles.append(cand_e.strip())

        # 1. ÖNCE Türkçe ve İngilizce Wikipedia ana özet (Lead Infobox) görselleri
        for t_tr in tr_titles:
            found_tr = self._search_wikipedia_summary_image(
                t_tr, lang="tr", source_tag="wikipedia_portrait"
            )
            if not found_tr:
                found_tr = self._resolve_wiki_via_search_and_wikidata(
                    t_tr, lang="tr", source_tag="wikipedia_portrait"
                )
            raw_pool.extend(found_tr)

        for t_en in en_titles:
            found_en = self._search_wikipedia_summary_image(
                t_en, lang="en", source_tag="wikipedia_portrait"
            )
            if not found_en:
                found_en = self._resolve_wiki_via_search_and_wikidata(
                    t_en, lang="en", source_tag="wikipedia_portrait"
                )
            raw_pool.extend(found_en)

        # 2. Ardından konu başlığı ile örtüşen madde içi görseller (generator=images)
        # Kişi portrelerinde relax_stem_filter=False tutularak makale içindeki başka kişilerin (örn. Ebu Hanife) görselleri engellenir.
        for t_tr in tr_titles:
            raw_pool.extend(
                self._search_wikipedia_article_images(
                    t_tr, lang="tr", source_tag="wikipedia_portrait", limit=4, relax_stem_filter=is_work
                )
            )
        for t_en in en_titles:
            raw_pool.extend(
                self._search_wikipedia_article_images(
                    t_en, lang="en", source_tag="wikipedia_portrait", limit=4, relax_stem_filter=is_work
                )
            )

        # 3. Wikimedia Commons ve Bing Web Fallback (Aday havuzu azsa devreye girer)
        for q_cand in (en_titles + tr_titles):
            if len(raw_pool) >= 6:
                break
            raw_pool.extend(self._search_wikimedia_images(q_cand, limit=4))
        if len(raw_pool) < 2:
            fallback_q = (tr_titles[0] if tr_titles else "") or (en_titles[0] if en_titles else "")
            if fallback_q:
                raw_pool.extend(self._search_bing_images(fallback_q, limit=4, is_portrait=not is_work))

        verified: List[Dict[str, Any]] = []
        seen_urls: Set[str] = set()
        for item in raw_pool:
            url = str(item.get("url", ""))
            if not url or url in seen_urls:
                continue
            seen_urls.add(url)
            stem = self._canonical_image_stem(url)
            already_used = (url in self.used_links) or (bool(stem) and stem in self.used_image_stems)
            # Eser tanıtımlarında (is_work=True) daha önce kullanılmış yazar portresini (veya farklı kırpımını) ASLA tekrar kullanma!
            if already_used and is_work:
                continue
            local_path = self._download_candidate(url)
            if not local_path:
                continue
            passed, metrics = self._passes_opencv_prefilter(
                local_path, is_portrait=True, is_work_or_manuscript=is_work
            )
            if not passed:
                logger.info(f"[WebImageCrawler] Portre/Eser OpenCV filtresinden geçemedi ({url}): {metrics}")
                continue
            item["local_path"] = local_path
            item["cv_metrics"] = metrics
            item["is_work"] = is_work
            verified.append(item)
            if len(verified) >= max_candidates:
                break
        if verified and not is_work:
            self.entity_portrait_cache[entity_key] = [dict(c) for c in verified]
        return verified

    def gather_verified_candidates(
        self,
        query_tr: str,
        query_en: str,
        fallback_en: str,
        max_candidates: int = 3,
    ) -> List[Dict[str, Any]]:
        """
        Çoklu kaynaklardan (Pexels, Wikipedia Summary, Wikimedia Commons) aday URL'leri toplar,
        indirir ve OpenCV ön filtresinden geçen en temiz `max_candidates` adayı döndürür.
        """
        raw_pool: List[Dict[str, Any]] = []

        # 1. Wikipedia Ansiklopedik Kavram Görseli (eğer query_tr veya query_en net bir ansiklopedik başlık ise)
        if query_tr and len(query_tr.split()) <= 3:
            raw_pool.extend(
                self._search_wikipedia_summary_image(
                    query_tr, lang="tr", source_tag="wikipedia_concept"
                )
            )
        if query_en and len(query_en.split()) <= 3 and len(raw_pool) < 2:
            raw_pool.extend(
                self._search_wikipedia_summary_image(
                    query_en, lang="en", source_tag="wikipedia_concept"
                )
            )

        # 2. Pexels Photo adayları (yalnızca geçerli Pexels API anahtarı varsa)
        if self.pexels and getattr(self.pexels, "api_key", None) and query_en:
            raw_pool.extend(
                self.pexels.search_photo_candidates(
                    query_en, per_page=3, used_links=self.used_links
                )
            )

        # 3. Wikimedia Commons & Bing Fallback (PROB-5.2)
        if len(raw_pool) < 2 and (query_en or query_tr):
            raw_pool.extend(self._search_wikimedia_images(query_en or query_tr, limit=3))
        if len(raw_pool) < 2 and (query_tr or query_en):
            raw_pool.extend(self._search_bing_images(query_tr or query_en, limit=3))

        verified_candidates: List[Dict[str, Any]] = []
        for item in raw_pool:
            url = str(item.get("url", ""))
            if not url or url in self.used_links:
                continue

            local_path = self._download_candidate(url)
            if not local_path:
                continue

            passed, metrics = self._passes_opencv_prefilter(
                local_path,
                is_portrait=(item.get("source") in ("wikipedia_portrait", "wikipedia_concept")),
            )
            if not passed:
                logger.info(f"[WebImageCrawler] OpenCV ön filtresi reddetti ({url}): {metrics}")
                continue

            item["local_path"] = local_path
            item["cv_metrics"] = metrics
            verified_candidates.append(item)
            if len(verified_candidates) >= max_candidates:
                break

        return verified_candidates

    def _http_get_text(
        self, url: str, params: Optional[Dict[str, Any]] = None, headers: Optional[Dict[str, str]] = None, timeout: int = 5
    ) -> Optional[str]:
        hdrs = headers or self.BROWSER_HEADERS
        full_url = url
        if params:
            full_url = f"{url}?{urllib.parse.urlencode(params)}"
        if requests is not None:
            resp = requests.get(url, params=params, headers=hdrs, timeout=timeout)
            return resp.text if resp.status_code == 200 else None
        req = urllib.request.Request(full_url, headers=hdrs)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if getattr(resp, "status", 200) != 200:
                return None
            return resp.read().decode("utf-8", errors="replace")

    def _http_get_json(
        self, url: str, params: Optional[Dict[str, Any]] = None, headers: Optional[Dict[str, str]] = None, timeout: int = 5
    ) -> Optional[Dict[str, Any]]:
        txt = self._http_get_text(url, params=params, headers=headers, timeout=timeout)
        if not txt:
            return None
        return json.loads(txt)

    def _search_wikipedia_summary_image(
        self, title: str, lang: str = "tr", source_tag: str = "wikipedia_portrait"
    ) -> List[Dict[str, Any]]:
        """
        Wikipedia REST v1 `/page/summary/{title}` uç noktasından maddenin ana görselini çeker.
        """
        if not title or not title.strip():
            return []
        clean_title = title.strip().replace(" ", "_")
        encoded = urllib.parse.quote(clean_title, safe="_()")
        api_url = f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/{encoded}"
        try:
            data = self._http_get_json(api_url, headers=self.WIKI_HEADERS, timeout=5)
            if not isinstance(data, dict) or data.get("type") == "disambiguation":
                return []

            thumb_url = str((data.get("thumbnail") or {}).get("source") or "")
            orig_url = str((data.get("originalimage") or {}).get("source") or "")

            # Önce Wikimedia standart adım genişliği (960px) veya hazır thumbnail/orijinal URL'yi aday listesine ekle
            candidate_urls: List[str] = []
            if thumb_url and not thumb_url.lower().endswith((".svg", ".gif")):
                # KRİTİK KURAL: PDF veya DjVu taramalarının 1. sayfası (page1-...) çoğunlukla
                # kütüphane dış siyah cildi ve barkod etiketidir (Örn: Mecelle-yi_ahkâm-ı_adliyye_1869.pdf).
                # Bu durumda page1'i reddet ve iç unvan/hat sayfalarını (page3, page5, page7) aday yap!
                if re.search(r"/page1-\d+px-.*\.(pdf|djvu)\.jpg", thumb_url, re.IGNORECASE):
                    logger.info(f"[WebImageCrawler] PDF/DjVu 1. sayfa (dış cilt/barkod riski) atlandı, iç sayfalar deneniyor: {thumb_url}")
                    for inner_p in ("page3-", "page5-", "page7-"):
                        candidate_urls.append(re.sub(r"/page1-", f"/{inner_p}", thumb_url, flags=re.IGNORECASE))
                else:
                    candidate_urls.append(thumb_url)
                    url_800 = re.sub(r"/\d+px-", "/800px-", thumb_url)
                    if url_800 != thumb_url:
                        candidate_urls.append(url_800)
            if orig_url and orig_url.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                if not re.search(r"\.(pdf|djvu)\b", orig_url, re.IGNORECASE) and orig_url not in candidate_urls:
                    candidate_urls.append(orig_url)

            out_items: List[Dict[str, Any]] = []
            for cu in candidate_urls:
                lower_u = cu.lower()
                if any(bad in lower_u for bad in ("map_", "flag_of", "coat_of_arms", "signature", "autograph", "locator", "commons-logo", "wikidata-logo")):
                    continue
                out_items.append({
                    "url": cu,
                    "source": source_tag,
                    "is_lead_summary": True,
                    "alt": str(data.get("title") or title),
                    "description": str(data.get("description") or ""),
                })
            return out_items
        except Exception as exc:
            logger.debug(f"[WebImageCrawler] Wikipedia summary hatası ({lang}:{title}): {exc}")
            return []

    def _resolve_wiki_via_search_and_wikidata(
        self, query_title: str, lang: str = "tr", source_tag: str = "wikipedia_portrait"
    ) -> List[Dict[str, Any]]:
        """
        Doğrudan `/page/summary/{title}` 404 döndürdüğünde MediaWiki `generator=search` ile
        en yakın ansiklopedik maddeyi bulur; özet görseli yoksa Wikidata `wbgetentities` (P18 ve enwiki)
        üzerinden görseli kurtarır (PROB-5.1, PROB-5.2).
        """
        if not query_title or not query_title.strip():
            return []
        try:
            search_data = self._http_get_json(
                f"https://{lang}.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "generator": "search",
                    "gsrsearch": query_title.strip(),
                    "gsrlimit": 2,
                    "prop": "pageimages|pageprops",
                    "piprop": "thumbnail|original",
                    "pithumbsize": 960,
                    "format": "json",
                },
                headers=self.WIKI_HEADERS,
                timeout=5,
            )
            if not isinstance(search_data, dict):
                return []
            pages = (search_data.get("query") or {}).get("pages") or {}
            out: List[Dict[str, Any]] = []
            for p in pages.values():
                resolved_title = str(p.get("title") or "")
                thumb = str((p.get("thumbnail") or {}).get("source") or "")
                orig = str((p.get("original") or {}).get("source") or "")
                for cu in (thumb, orig):
                    if cu and not cu.lower().endswith((".svg", ".gif")):
                        out.append({
                            "url": cu,
                            "source": source_tag,
                            "is_lead_summary": True,
                            "alt": resolved_title or query_title,
                            "description": f"MediaWiki Search ({lang}): {resolved_title}",
                        })
                # Eğer TR sayfasında görsel yoksa Wikidata Q-ID üzerinden P18 veya enwiki başlığını çek
                if not out:
                    wikibase_id = str((p.get("pageprops") or {}).get("wikibase_item") or "")
                    if wikibase_id.startswith("Q"):
                        wd_data = self._http_get_json(
                            "https://www.wikidata.org/w/api.php",
                            params={
                                "action": "wbgetentities",
                                "ids": wikibase_id,
                                "props": "claims|sitelinks",
                                "format": "json",
                            },
                            headers=self.WIKI_HEADERS,
                            timeout=5,
                        )
                        entity = ((wd_data or {}).get("entities") or {}).get(wikibase_id) or {}
                        # P18 (image) claim kontrolü
                        p18_list = (entity.get("claims") or {}).get("P18") or []
                        if p18_list:
                            img_name = str(
                                (((p18_list[0].get("mainsnak") or {}).get("datavalue") or {}).get("value") or "")
                            ).strip()
                            if img_name and not img_name.lower().endswith((".svg", ".gif")):
                                commons_Redirect = (
                                    f"https://commons.wikimedia.org/wiki/Special:FilePath/"
                                    f"{urllib.parse.quote(img_name.replace(' ', '_'))}?width=960"
                                )
                                out.append({
                                    "url": commons_Redirect,
                                    "source": source_tag,
                                    "is_lead_summary": True,
                                    "alt": resolved_title or query_title,
                                    "description": f"Wikidata P18 ({wikibase_id})",
                                })
                        # enwiki sitelink kontrolü
                        en_title = str(((entity.get("sitelinks") or {}).get("enwiki") or {}).get("title") or "")
                        if en_title and lang != "en":
                            out.extend(
                                self._search_wikipedia_summary_image(en_title, lang="en", source_tag=source_tag)
                            )
            return out
        except Exception as exc:
            logger.debug(f"[WebImageCrawler] Wiki search+wikidata hatası ({lang}:{query_title}): {exc}")
            return []

    def _search_wikipedia_article_images(
        self,
        title: str,
        lang: str = "tr",
        source_tag: str = "wikipedia_portrait",
        limit: int = 4,
        relax_stem_filter: bool = False,
    ) -> List[Dict[str, Any]]:
        """
        MediaWiki `generator=images` + `prop=imageinfo` uç noktasını kullanarak madde içindeki
        diğer tüm anlamlı görselleri ve Commons extmetadata açıklamalarını çeker.
        """
        if not title or not title.strip():
            return []
        try:
            data = self._http_get_json(
                f"https://{lang}.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "titles": title.strip(),
                    "generator": "images",
                    "gimlimit": limit + 6,
                    "prop": "imageinfo",
                    "iiprop": "url|dimensions|mime|extmetadata",
                    "iiurlwidth": 640,
                    "format": "json",
                    "redirects": 1,
                },
                headers=self.WIKI_HEADERS,
                timeout=5,
            )
            if not isinstance(data, dict):
                return []
            pages = (data.get("query") or {}).get("pages") or {}
            out: List[Dict[str, Any]] = []
            bad_tokens = (
                "map", "flag", "coat_of_arms", "signature", "autograph", "locator",
                "commons-logo", "wikidata", "disambig", "icon", "symbol", "crystal_clear",
                "nuvola", "kit_body", "kit_left", "kit_right", "increase", "decrease",
                "mohammed_splits", "jonah_and_the_whale", "portal", " loudspeaker", " speaker",
                "padlock", "question_book", "edit-clear", "ambox", " stub",
            )
            fold_map = str.maketrans("çğıöşüâîûÇĞİÖŞÜÂÎÛ", "cgiosuaiuCGIOSUAIU")
            subject_stems = [
                tok[:4]
                for tok in re.split(r"[\s_\-]+", title.translate(fold_map).lower())
                if len(tok) >= 4
            ]
            for p in pages.values():
                file_title = str(p.get("title") or "")
                lower_t = file_title.translate(fold_map).lower()
                if any(bt in lower_t for bt in bad_tokens):
                    continue
                ii = (p.get("imageinfo") or [{}])[0]
                extmeta = ii.get("extmetadata") or {}
                desc = str((extmeta.get("ImageDescription") or {}).get("value") or "")
                obj_name = str((extmeta.get("ObjectName") or {}).get("value") or file_title)
                clean_desc = re.sub(r"<[^>]+>", " ", desc).strip()
                combined_meta = f"{lower_t} {obj_name.translate(fold_map).lower()} {clean_desc.translate(fold_map).lower()}"
                # Doğrudan eşleşen Wikipedia maddesinin kendi iç görsellerinde yabancı dilde (İngilizce/Arapça)
                # dosya adları olabildiği için (`Al-Baqarah`, `Quran_manuscript` vb.) `relax_stem_filter=True`
                # olduğunda 4 harfli Türkçe kök filtresi uygulanmaz (PROB-5.2).
                if not relax_stem_filter and subject_stems and not any(st in combined_meta for st in subject_stems):
                    continue
                mime = str(ii.get("mime") or "").lower()
                thumb_url = str(ii.get("thumburl") or ii.get("url") or "")
                w, h = int(ii.get("thumbwidth") or ii.get("width") or 0), int(ii.get("thumbheight") or ii.get("height") or 0)
                if not thumb_url or min(w, h) < 180:
                    continue
                if "svg" in mime or "gif" in mime:
                    continue
                # Eğer PDF/DjVu ise page1 yerine page3 kullan
                if re.search(r"/page1-\d+px-.*\.(pdf|djvu)\.jpg", thumb_url, re.IGNORECASE):
                    thumb_url = re.sub(r"/page1-", "/page3-", thumb_url, flags=re.IGNORECASE)
                out.append({
                    "url": thumb_url,
                    "source": source_tag,
                    "width": w,
                    "height": h,
                    "alt": obj_name,
                    "description": clean_desc[:240],
                })
                if len(out) >= limit:
                    break
            return out
        except Exception as exc:
            logger.debug(f"[WebImageCrawler] Wikipedia article images hatası ({lang}:{title}): {exc}")
            return []

    def _search_bing_images(self, query: str, limit: int = 3, is_portrait: bool = False) -> List[Dict[str, Any]]:
        """Bing Images üzerinden filtrelenmiş doğrudan görsel URL'lerini çeker."""
        if not query:
            return []
        search_q = query.strip()
        if is_portrait and "portre" not in search_q.lower():
            search_q = f"{search_q} portre"
        try:
            text_body = self._http_get_text(
                "https://www.bing.com/images/search",
                params={"q": search_q, "qft": "+filterui:imagesize-large+filterui:photo-photo", "FORM": "IRFLTR"},
                headers=self.BROWSER_HEADERS,
                timeout=5,
            )
            if not text_body:
                return []
            matches = re.findall(r'm="(\{[^"]*murl[^"]*\})"', text_body)
            results: List[Dict[str, Any]] = []
            bad_portrait_terms = (
                "ilkokul", "ortaokul", "lise", "okul", "öğrenci", "ogrenci",
                "meb", "belediye", "tören", "toren", "etkinlik", "ziyaret",
                "mezuniyet", "cadde", "park", "wa00", "whatsapp", "sempozyum", "konferans salonu",
            )
            for raw_m in matches:
                try:
                    meta = json.loads(html.unescape(raw_m))
                    murl = str(meta.get("murl", ""))
                    title_meta = str(meta.get("t", "") or "")
                    purl_meta = str(meta.get("purl", "") or "")
                    combined_meta = f"{murl} {title_meta} {purl_meta}".lower()
                    if not murl or any(bad in murl.lower() for bad in self.BLOCKED_DOMAINS):
                        continue
                    if is_portrait and any(bp in combined_meta for bp in bad_portrait_terms):
                        continue
                    results.append({
                        "url": murl,
                        "source": "bing_web",
                        "alt": title_meta or query,
                        "description": title_meta,
                    })
                    if len(results) >= limit:
                        break
                except Exception:
                    continue
            return results
        except Exception as exc:
            logger.debug(f"[WebImageCrawler] Bing araması hatası ({query}): {exc}")
            return []

    def _search_wikimedia_images(self, query: str, limit: int = 3) -> List[Dict[str, Any]]:
        if not query:
            return []
        try:
            data = self._http_get_json(
                "https://commons.wikimedia.org/w/api.php",
                params={
                    "action": "query",
                    "generator": "search",
                    "gsrsearch": f"filetype:bitmap {query}",
                    "gsrnamespace": 6,
                    "gsrlimit": limit + 4,
                    "prop": "imageinfo",
                    "iiprop": "url|dimensions|mime",
                    "format": "json",
                },
                headers=self.WIKI_HEADERS,
                timeout=5,
            )
            if not isinstance(data, dict):
                return []
            pages = data.get("query", {}).get("pages", {})
            results: List[Dict[str, Any]] = []
            bad_title_tokens = ("map", "stamp", "signature", "coat of arms", "flag", "diagram", "chart", "page ", "djvu", "pdf")
            for p in pages.values():
                title_str = str(p.get("title", ""))
                if any(bt in title_str.lower() for bt in bad_title_tokens):
                    continue
                ii = (p.get("imageinfo") or [{}])[0]
                mime = ii.get("mime", "")
                url = ii.get("url", "")
                w, h = int(ii.get("width", 0)), int(ii.get("height", 0))
                if mime not in ("image/jpeg", "image/png") or min(w, h) < 420:
                    continue
                results.append({
                    "url": url,
                    "source": "wikimedia",
                    "width": w,
                    "height": h,
                    "alt": title_str,
                })
                if len(results) >= limit:
                    break
            return results
        except Exception:
            return []

    def _download_candidate(self, url: str) -> Optional[str]:
        url_hash = hashlib.md5(url.encode("utf-8")).hexdigest()[:12]
        ext = os.path.splitext(url.split("?")[0])[1].lower()
        if ext not in (".jpg", ".jpeg", ".png", ".webp"):
            ext = ".jpg"
        local_path = os.path.join(self.work_dir, f"cand_{url_hash}{ext}")
        if os.path.exists(local_path) and os.path.getsize(local_path) > 4096:
            return local_path
        headers = self.WIKI_HEADERS if ("wikipedia.org" in url or "wikimedia.org" in url) else self.BROWSER_HEADERS
        try:
            if requests is not None:
                resp = requests.get(url, headers=headers, timeout=6, stream=True)
                if resp.status_code != 200:
                    return None
                with open(local_path, "wb") as f:
                    for chunk in resp.iter_content(chunk_size=16384):
                        if chunk:
                            f.write(chunk)
            else:
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=6) as resp:
                    if getattr(resp, "status", 200) != 200:
                        return None
                    data = resp.read()
                    with open(local_path, "wb") as f:
                        f.write(data)
            return local_path if os.path.exists(local_path) and os.path.getsize(local_path) > 4096 else None
        except Exception:
            return None

    def _passes_opencv_prefilter(
        self,
        image_path: str,
        is_portrait: bool = False,
        is_work_or_manuscript: bool = False,
    ) -> Tuple[bool, Dict[str, Any]]:
        """
        Aşama 3A Deterministik OpenCV Ön Filtresi:
        1. Çözünürlük >= 420p (portre/minyatür/eser için >= 180p)
        2. Laplacian Keskinlik >= 35.0 (portre/minyatür/eser için >= 18.0)
        3. Morfolojik Metin/Slayt Yoğunluğu <= 0.18 (portre: 0.24, kitap kapağı/el yazması/mushaf: 0.48)
        """
        if cv2 is None:
            return True, {"w": 1280, "h": 720, "sharpness": 100.0, "text_density": 0.0}

        img = cv2.imread(image_path)
        if img is None:
            return False, {"reason": "unreadable"}

        h, w = img.shape[:2]
        min_dim = 180 if (is_portrait or is_work_or_manuscript) else 420
        if min(w, h) < min_dim:
            return False, {"reason": "low_res", "w": w, "h": h}

        aspect = w / float(h)
        if aspect > 3.2 or aspect < 0.30:
            return False, {"reason": "extreme_aspect", "aspect": round(aspect, 2)}

        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        min_sharpness = 18.0 if (is_portrait or is_work_or_manuscript) else 35.0
        if sharpness < min_sharpness:
            return False, {"reason": "blurry", "sharpness": round(sharpness, 1)}

        # Morfolojik Yatay Gradyan ile Slayt / Belge Metin Yoğunluğu Tespiti
        grad_x = cv2.Sobel(gray, cv2.CV_8U, 1, 0, ksize=3)
        thresh = cv2.threshold(grad_x, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)[1]
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (15, 3))
        closed = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, kernel)
        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        text_like_area = 0.0
        for cnt in contours:
            _, _, cw, ch = cv2.boundingRect(cnt)
            if cw > ch * 2.2 and 8 < ch < h * 0.12 and cw > w * 0.06:
                text_like_area += cw * ch

        text_density = text_like_area / float(w * h)
        if is_work_or_manuscript:
            max_text_density = 0.48
        elif is_portrait:
            max_text_density = 0.24
        else:
            max_text_density = 0.18
        if text_density > max_text_density:
            return False, {"reason": "slide_or_document_text_clutter", "text_density": round(text_density, 3)}

        # 4. Kütüphane Barkod Etiketi ve Simsiyah/Boş Kitap Kapağı Anomali Kontrolü
        has_anomaly, anomaly_reason = self._detect_barcode_or_blank_cover_anomaly(
            img, gray, is_work_or_manuscript=is_work_or_manuscript
        )
        if has_anomaly:
            return False, {"reason": anomaly_reason, "w": w, "h": h, "sharpness": round(sharpness, 1)}

        return True, {"w": w, "h": h, "sharpness": round(sharpness, 1), "text_density": round(text_density, 3)}

    @staticmethod
    def _detect_barcode_or_blank_cover_anomaly(
        img_bgr: Any, gray: Any, is_work_or_manuscript: bool = False
    ) -> Tuple[bool, str]:
        """
        Taranmış kütüphane kitap ciltlerini (simsiyah/boş kapak + beyaz kütüphane barkod etiketi)
        ve düşük entropili boş kapakları OpenCV ile tespit edip veto eder.
        Bimodal parşömen/el yazması/hat levhası/kitap kapağı görsellerini Canny kenar yoğunluğu
        ve bağlı bileşen (connected-components) analizi ile korur (PROB-5.3).
        """
        if cv2 is None or np is None:
            return False, "clean"
        h, w = gray.shape[:2]
        if h < 64 or w < 64:
            return True, "image_too_small"

        dark_ratio = float(np.mean(gray < 52))
        mid_tone_ratio = float(np.mean((gray >= 60) & (gray <= 190)))

        # Shannon entropisi
        hist = cv2.calcHist([gray], [0], None, [64], [0, 256]).ravel()
        prob = hist / max(1.0, float(np.sum(hist)))
        prob = prob[prob > 0]
        entropy = float(-np.sum(prob * np.log2(prob)))

        # Bimodal Hat / El Yazması / Mushaf / Kitap Kapağı Kurtarma Testi (PROB-5.3):
        # Koyu zemin üzerinde altın/beyaz hat veya açık parşömen üzerinde siyah mürekkep
        # yüksek Canny kenar yoğunluğuna (>= 0.008) ve çok sayıda bağlı bileşene (>= 8) sahiptir.
        edges = cv2.Canny(gray, 60, 160)
        edge_density = float(np.mean(edges > 0))
        _, otsu_bin = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        num_cc, _ = cv2.connectedComponents(otsu_bin)
        has_rich_calligraphy_or_cover_detail = (edge_density >= 0.008 and num_cc >= 8)

        # 1. Simsiyah / boş kapak kontrolü (Detaylı hat/kapak değilse veto et)
        if not has_rich_calligraphy_or_cover_detail:
            if dark_ratio > 0.65 and mid_tone_ratio < 0.20:
                return True, f"blank_dark_cover(dark={dark_ratio:.2f},mid={mid_tone_ratio:.2f},edge={edge_density:.4f})"
            if entropy < 3.4 and mid_tone_ratio < 0.16:
                return True, f"low_entropy_blank_cover(entropy={entropy:.2f},edge={edge_density:.4f})"

        # 2. Kütüphane barkod etiketi tespiti (Parlak beyaz küçük dikdörtgen ROI içinde aşırı dikey Sobel Gx >> Gy)
        _, bright_mask = cv2.threshold(gray, 195, 255, cv2.THRESH_BINARY)
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (9, 5))
        closed = cv2.morphologyEx(bright_mask, cv2.MORPH_CLOSE, kernel)
        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        img_area = float(h * w)
        for cnt in contours:
            x, y, cw, ch = cv2.boundingRect(cnt)
            patch_area_ratio = float(cw * ch) / img_area
            aspect = float(cw) / max(1.0, float(ch))
            # Gerçek kütüphane barkod etiketi kapak üzerinde küçük bir yamadır (0.008 - 0.14)
            if 0.008 <= patch_area_ratio <= 0.14 and 1.15 <= aspect <= 5.5:
                roi = gray[y : y + ch, x : x + cw]
                gx = np.abs(cv2.Sobel(roi, cv2.CV_32F, 1, 0, ksize=3))
                gy = np.abs(cv2.Sobel(roi, cv2.CV_32F, 0, 1, ksize=3))
                mean_gx = float(np.mean(gx))
                mean_gy = float(np.mean(gy))
                vert_dominance = mean_gx / (mean_gy + 1.0)
                if mean_gx > 30.0 and vert_dominance > 2.45 and dark_ratio > 0.48:
                    return True, f"library_barcode_sticker_detected(vert={vert_dominance:.2f},dark={dark_ratio:.2f})"

        return False, "clean"

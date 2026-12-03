"""Pencarian web, berita (UCIC & Umum), dan YouTube real-time untuk SELA.

Sumber utama memakai pustaka standar Python (``urllib``, ``xml.etree.ElementTree``,
``json``) agar berjalan cepat dan andal baik di pengembangan maupun paket build:

1. **Berita Kampus UCIC**: ``cic.ac.id/berita``, ``simantu.cic.ac.id``, ``lppm.cic.ac.id`` (+ cadangan dataset lokal).
2. **Berita Umum / Indonesia**: Google News RSS (``hl=id&gl=ID``) & Antara News RSS (+ cadangan DuckDuckGo).
3. **Pencarian YouTube**: parser ``ytInitialData`` langsung (+ cadangan ``yt_dlp``).
4. **Wikipedia + Wikidata + DuckDuckGo**: profil tokoh, jabatan, dan pencarian umum.
"""

from __future__ import annotations

import json
import re
import ssl
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from html import unescape
from typing import Any, Dict, List, Optional

from src.logging import get_logger

logger = get_logger()

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
}

_POLA_REALTIME = [
    r"presiden\s+(indonesia|sekarang|saat\s+ini|ke\s+\d+)",
    r"wakil\s+presiden",
    r"menteri\s+\w+",
    r"gubernur\s+\w+",
    r"walikota\s+\w+",
    r"bupati\s+\w+",
    r"berita\s+(terbaru|sekarang|hari\s+ini|terkini)",
    r"kabar\s+(terbaru|terkini|hari\s+ini)",
    r"cuaca\s+\w*",
    r"harga\s+\w+",
    r"jadwal\s+\w+",
    r"hasil\s+(pertandingan|skor|pemilu|pilkada)",
    r"skor\s+\w+",
    r"kurs\s+\w+",
    r"tren(ding)?\s+\w*",
    r"peristiwa\s+(terbaru|terkini)",
    r"apa\s+yang\s+sedang\s+terjadi",
    r"siapa\s+(itu\s+)?[A-Z][a-z]+\s+[A-Z][a-z]+",
]
_KATA_KUNCI_REALTIME = (
    "berita terbaru", "kabar terkini", "hari ini", "saat ini", "sekarang",
    "terkini", "terbaru", "profil", "biografi", "siapa itu",
)
_KATA_BERITA = (
    "berita", "kabar", "terkini", "terbaru", "peristiwa", "headline",
    "news", "update",
)
_PENANDA_BERITA_UCIC = (
    "ucic", "catur insan cendekia", "simantu", "lppm ucic", "pmb ucic",
    "kampus cic", "universitas cic", "kampus cirebon",
)


def _fetch(url: str, timeout: int = 10) -> Optional[str]:
    """Ambil isi URL dengan penanganan sertifikat yang aman dan cadangan longgar."""
    req = urllib.request.Request(url, headers=_HEADERS)
    try:
        try:
            import certifi

            konteks = ssl.create_default_context(cafile=certifi.where())
        except Exception:
            konteks = ssl.create_default_context()
        with urllib.request.urlopen(req, timeout=timeout, context=konteks) as resp:
            charset = resp.headers.get_content_charset() or "utf-8"
            return resp.read().decode(charset, errors="replace")
    except urllib.error.URLError as galat:
        if isinstance(getattr(galat, "reason", None), ssl.SSLCertVerificationError):
            try:
                with urllib.request.urlopen(
                    req, timeout=timeout, context=ssl._create_unverified_context()
                ) as resp:
                    charset = resp.headers.get_content_charset() or "utf-8"
                    return resp.read().decode(charset, errors="replace")
            except Exception as e:
                logger.debug(f"Pencarian web: fetch gagal (tanpa verifikasi): {e}")
                return None
        logger.debug(f"Pencarian web: fetch gagal {url}: {galat}")
        return None
    except Exception as e:
        logger.debug(f"Pencarian web: fetch gagal {url}: {e}")
        return None


def _bersih_html(teks: str) -> str:
    tanpa_tag = re.sub(r"<[^>]+>", " ", teks or "")
    return re.sub(r"\s+", " ", unescape(tanpa_tag)).strip()


def perlu_cari_web(kueri: str) -> bool:
    """Apakah pertanyaan ini perlu dijawab dengan pencarian internet?"""
    teks = (kueri or "").lower().strip()
    if any(re.search(pola, teks) for pola in _POLA_REALTIME):
        return True
    return any(kk in teks for kk in _KATA_KUNCI_REALTIME)


def _minta_berita(kueri: str) -> bool:
    teks = (kueri or "").lower()
    return any(k in teks for k in _KATA_BERITA)


def _is_topik_ucic(teks: str) -> bool:
    low = (teks or "").lower()
    if any(p in low for p in _PENANDA_BERITA_UCIC):
        return True
    return bool(re.search(r"\b(ucic|cic|kampus)\b", low))


# ── Wikipedia ────────────────────────────────────────────────────────────────


def cari_wikipedia(kueri: str, bahasa: str = "id") -> Optional[Dict[str, str]]:
    """Ringkasan Wikipedia untuk kueri."""
    lang = "id" if (bahasa or "id").startswith("id") else "en"
    try:
        url_cari = (
            f"https://{lang}.wikipedia.org/w/api.php?action=query&list=search"
            f"&srsearch={urllib.parse.quote(kueri)}&format=json&srlimit=1"
        )
        isi = _fetch(url_cari)
        if not isi:
            return None
        hasil = json.loads(isi).get("query", {}).get("search", [])
        if not hasil:
            return None
        judul = hasil[0]["title"]
        url_ringkas = (
            f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/"
            f"{urllib.parse.quote(judul)}"
        )
        isi = _fetch(url_ringkas)
        if not isi:
            return None
        data = json.loads(isi)
        ringkasan = data.get("extract", "")
        if not ringkasan:
            return None
        return {
            "judul": judul,
            "snippet": ringkasan,
            "url": data.get("content_urls", {}).get("desktop", {}).get("page", ""),
            "sumber": "Wikipedia",
        }
    except Exception as e:
        logger.debug(f"Pencarian web: Wikipedia gagal: {e}")
        return None


# ── Wikidata ─────────────────────────────────────────────────────────────────


def cari_jabatan(kueri: str) -> Optional[Dict[str, str]]:
    """Cari pemegang jabatan saat ini lewat Wikidata (mis. Presiden Indonesia)."""
    teks = (kueri or "").lower()
    entitas = None
    if "presiden" in teks and "indonesia" in teks and "wakil" not in teks:
        entitas = ("Q252", "Presiden Indonesia")
    elif "wakil presiden" in teks and "indonesia" in teks:
        entitas = ("Q252", "Wakil Presiden Indonesia")
    if not entitas:
        return None

    qid, label_jabatan = entitas
    try:
        isi = _fetch(
            "https://www.wikidata.org/w/api.php?action=wbgetentities"
            f"&ids={qid}&props=claims&format=json"
        )
        if not isi:
            return None
        klaim = json.loads(isi)["entities"][qid]["claims"].get("P35", [])
        aktif = next(
            (
                i
                for i in klaim
                if i.get("rank") == "preferred" and "P582" not in i.get("qualifiers", {})
            ),
            None,
        )
        if not aktif:
            return None
        orang = (
            aktif.get("mainsnak", {})
            .get("datavalue", {})
            .get("value", {})
            .get("id")
        )
        if not orang:
            return None
        isi = _fetch(
            "https://www.wikidata.org/w/api.php?action=wbgetentities"
            f"&ids={orang}&props=labels&languages=id,en&format=json"
        )
        if not isi:
            return None
        label = json.loads(isi)["entities"][orang].get("labels", {})
        nama = (label.get("id") or label.get("en") or {}).get("value")
        if not nama:
            return None
        return {
            "judul": f"Data jabatan {label_jabatan}",
            "snippet": f"{label_jabatan} saat ini adalah {nama}.",
            "url": f"https://www.wikidata.org/wiki/{orang}",
            "sumber": "Wikidata",
        }
    except Exception as e:
        logger.debug(f"Pencarian web: Wikidata gagal: {e}")
        return None


# ── Berita Kampus UCIC (Live Portal Scraper + Dataset Cadangan) ──────────────


def _scrape_simantu_berita(maks: int = 5) -> List[Dict[str, str]]:
    """Ambil berita resmi terbaru dari simantu.cic.ac.id."""
    html = _fetch("https://simantu.cic.ac.id/spmi-ucic/berita", timeout=7)
    if not html:
        return []
    items: List[Dict[str, str]] = []
    seen = set()
    pola = re.compile(
        r'<a[^>]*href="(https?://simantu\.cic\.ac\.id/spmi-ucic/berita/\d+[^"]*)"[^>]*>(.*?)</a>',
        re.DOTALL | re.IGNORECASE,
    )
    for href, inner in pola.findall(html):
        teks = _bersih_html(inner)
        if not teks or len(teks) < 12 or teks in seen:
            continue
        m_tgl = re.match(r"^(\d{1,2}\s+[A-Za-z]{3,12}\s+\d{4})\s+(.*)$", teks)
        tanggal = m_tgl.group(1) if m_tgl else ""
        judul = m_tgl.group(2) if m_tgl else teks
        if len(judul) < 10:
            continue
        seen.add(judul)
        items.append(
            {
                "judul": judul[:180],
                "tanggal": tanggal,
                "sumber": "SIMANTU UCIC",
                "url": href,
                "snippet": "",
            }
        )
        if len(items) >= maks:
            break
    return items


def _scrape_portal_cic_berita(maks: int = 5) -> List[Dict[str, str]]:
    """Ambil berita resmi dari portal utama cic.ac.id/berita dan lppm.cic.ac.id/berita."""
    hasil: List[Dict[str, str]] = []
    seen = set()

    html_cic = _fetch("https://www.cic.ac.id/berita", timeout=7)
    if html_cic:
        # Pola heading + link berita atau anchor langsung ke /berita/...
        pola_a = re.compile(
            r'<a[^>]*href="(https?://www\.cic\.ac\.id/berita/[^"]+)"[^>]*>(.*?)</a>',
            re.DOTALL | re.IGNORECASE,
        )
        for href, inner in pola_a.findall(html_cic):
            judul = _bersih_html(inner)
            if not judul or len(judul) < 15 or judul.lower() in ("selengkapnya", "baca selengkapnya"):
                continue
            if judul in seen:
                continue
            seen.add(judul)
            hasil.append(
                {
                    "judul": judul[:180],
                    "tanggal": "",
                    "sumber": "Portal Resmi UCIC",
                    "url": href,
                    "snippet": "",
                }
            )
            if len(hasil) >= maks:
                break

        # Cadangan jika judul berada di tag h2/h3/h4 (tidak di dalam <a>)
        if len(hasil) < 3:
            for m_hdr in re.finditer(
                r"<h[234][^>]*>(.*?)</h[234]>", html_cic, re.DOTALL | re.IGNORECASE
            ):
                judul = _bersih_html(m_hdr.group(1))
                if len(judul) < 18 or "Berita" in judul[:12]:
                    continue
                if judul in seen:
                    continue
                seen.add(judul)
                hasil.append(
                    {
                        "judul": judul[:180],
                        "tanggal": "",
                        "sumber": "Portal Resmi UCIC",
                        "url": "https://www.cic.ac.id/berita",
                        "snippet": "",
                    }
                )
                if len(hasil) >= maks:
                    break

    html_lppm = _fetch("https://lppm.cic.ac.id/berita", timeout=6)
    if html_lppm and len(hasil) < maks:
        pola_lppm = re.compile(
            r'<a[^>]*href="(https?://lppm\.cic\.ac\.id/berita/[^"]+)"[^>]*>(.*?)</a>',
            re.DOTALL | re.IGNORECASE,
        )
        for href, inner in pola_lppm.findall(html_lppm):
            judul = _bersih_html(inner)
            if len(judul) < 18 or "selengkapnya" in judul.lower():
                continue
            if judul in seen:
                continue
            seen.add(judul)
            hasil.append(
                {
                    "judul": judul[:180],
                    "tanggal": "",
                    "sumber": "LPPM UCIC",
                    "url": href,
                    "snippet": "",
                }
            )
            if len(hasil) >= maks:
                break

    return hasil


def _berita_ucic(topik: str, maks: int = 6) -> List[Dict[str, str]]:
    """Gabungkan berita terbaru dari cic.ac.id, simantu.cic.ac.id, dan lppm.cic.ac.id."""
    semua = _scrape_portal_cic_berita(maks=4) + _scrape_simantu_berita(maks=4)
    if not semua:
        return []

    seen = set()
    unik: List[Dict[str, str]] = []
    for item in semua:
        kunci = item["judul"].lower()
        if kunci not in seen:
            seen.add(kunci)
            unik.append(item)

    # Filter lunak bila pengguna menanyakan topik khusus di lingkungan UCIC (mis. "simantu" atau "wisuda")
    kata_saring = [
        k for k in re.findall(r"[a-z0-9]+", topik.lower())
        if len(k) >= 3 and k not in {"berita", "kabar", "terbaru", "terkini", "ucic", "cic", "kampus", "universitas", "hari", "ini"}
    ]
    if kata_saring:
        cocok = [
            it for it in unik
            if any(k in f"{it['judul']} {it['sumber']}".lower() for k in kata_saring)
        ]
        if cocok:
            return cocok[:maks]
    return unik[:maks]


# ── Berita Umum: Google News RSS & Antara News RSS ───────────────────────────


def _format_tanggal_rss(pub_date: str) -> str:
    if not pub_date:
        return ""
    try:
        dt = parsedate_to_datetime(pub_date.strip())
        bulan = (
            "", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
            "Jul", "Ags", "Sep", "Okt", "Nov", "Des",
        )
        return f"{dt.day:02d} {bulan[dt.month]} {dt.year}"
    except Exception:
        return pub_date.strip()


def _parse_rss_items(xml_text: str, default_source: str, maks: int = 6) -> List[Dict[str, str]]:
    hasil: List[Dict[str, str]] = []
    if not xml_text:
        return hasil
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as e:
        logger.debug(f"Parse RSS gagal: {e}")
        return hasil

    for item in root.findall(".//item"):
        judul = _bersih_html(item.findtext("title") or "")
        link = (item.findtext("link") or "").strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        tanggal = _format_tanggal_rss(pub_raw)
        sumber_el = item.find("source")
        sumber = _bersih_html(sumber_el.text or "") if sumber_el is not None and sumber_el.text else default_source
        desc = _bersih_html(item.findtext("description") or "")

        # Google News menyertakan "- Nama Sumber" di akhir judul -> rapikan jika sama
        if sumber and judul.endswith(f"- {sumber}"):
            judul = judul[: -(len(sumber) + 2)].strip()
        if desc and judul and desc.startswith(judul):
            desc = ""

        if not judul:
            continue
        hasil.append(
            {
                "judul": judul,
                "url": link,
                "snippet": desc[:260],
                "tanggal": tanggal,
                "sumber": sumber,
            }
        )
        if len(hasil) >= maks:
            break
    return hasil


def _cari_rss_berita(kueri: str, maks: int = 6) -> List[Dict[str, str]]:
    """Ambil berita nyata dari Google News RSS Indonesia & Antara News RSS."""
    low = kueri.lower().strip()
    is_umum = low in {
        "berita", "berita hari ini", "berita terbaru", "berita terkini",
        "berita indonesia", "berita nasional", "kabar terbaru", "kabar hari ini",
        "headline", "headline hari ini",
    }
    if is_umum:
        url_gnews = "https://news.google.com/rss?hl=id&gl=ID&ceid=ID:id"
    else:
        url_gnews = (
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote(kueri)
            + "&hl=id&gl=ID&ceid=ID:id"
        )

    xml_gnews = _fetch(url_gnews, timeout=8)
    items = _parse_rss_items(xml_gnews or "", "Google News Indonesia", maks=maks)
    if items:
        return items

    # Cadangan resmi Indonesia: Antara News RSS
    xml_antara = _fetch("https://www.antaranews.com/rss/terkini.xml", timeout=8)
    antara_items = _parse_rss_items(xml_antara or "", "ANTARA News", maks=15)
    if not antara_items:
        return []
    if is_umum:
        return antara_items[:maks]
    tokens = [t for t in re.findall(r"[a-z0-9]+", low) if len(t) >= 3 and t not in {"berita", "terbaru", "hari", "ini"}]
    if tokens:
        filtered = [
            it for it in antara_items
            if any(t in f"{it['judul']} {it['snippet']}".lower() for t in tokens)
        ]
        if filtered:
            return filtered[:maks]
    return antara_items[:maks]


# ── DuckDuckGo ───────────────────────────────────────────────────────────────


def cari_duckduckgo(kueri: str, maks: int = 5) -> List[Dict[str, str]]:
    """Pencarian web lewat DuckDuckGo (paket resmi bila ada, scraper bila tidak)."""
    for modul in ("ddgs", "duckduckgo_search"):
        try:
            DDGS = __import__(modul).DDGS  # type: ignore[attr-defined]
            hasil: List[Dict[str, str]] = []
            with DDGS() as ddgs:
                for item in ddgs.text(kueri, region="id-id", max_results=maks):
                    hasil.append(
                        {
                            "judul": item.get("title", ""),
                            "url": item.get("href", ""),
                            "snippet": item.get("body", ""),
                        }
                    )
            if hasil:
                return hasil
        except Exception as e:
            logger.debug(f"Pencarian web: {modul} tidak dipakai: {e}")

    hasil = []
    try:
        url = (
            f"https://html.duckduckgo.com/html/?q={urllib.parse.quote(kueri)}&kl=id-id"
        )
        isi = _fetch(url)
        if not isi:
            return hasil
        pola_judul = re.compile(
            r'<a[^>]*class="result__a"[^>]*href="([^"]*)"[^>]*>(.*?)</a>', re.DOTALL
        )
        pola_ringkas = re.compile(
            r'<a[^>]*class="result__snippet"[^>]*>(.*?)</a>', re.DOTALL
        )
        judul_m = pola_judul.findall(isi)
        ringkas_m = pola_ringkas.findall(isi)
        for i in range(min(len(judul_m), maks)):
            tautan = judul_m[i][0]
            judul = _bersih_html(judul_m[i][1])
            ringkas = _bersih_html(ringkas_m[i]) if i < len(ringkas_m) else ""
            if "uddg=" in tautan:
                parsed = urllib.parse.parse_qs(urllib.parse.urlparse(tautan).query)
                if "uddg" in parsed:
                    tautan = urllib.parse.unquote(parsed["uddg"][0])
            hasil.append({"judul": judul, "url": tautan, "snippet": ringkas})
    except Exception as e:
        logger.debug(f"Pencarian web: scraper DuckDuckGo gagal: {e}")
    return hasil


# ── YouTube Search (ytInitialData + yt-dlp fallback) ─────────────────────────


def _ekstrak_json_dari_prefix(html: str, marker: str) -> Optional[dict]:
    pos = html.find(marker)
    if pos == -1:
        return None
    brace_start = html.find("{", pos + len(marker))
    if brace_start == -1:
        return None
    try:
        decoder = json.JSONDecoder()
        obj, _ = decoder.raw_decode(html, brace_start)
        return obj if isinstance(obj, dict) else None
    except Exception:
        return None


def _kumpulkan_video_renderer(node: Any, out: List[Dict[str, Any]], maks: int) -> None:
    if len(out) >= maks:
        return
    if isinstance(node, dict):
        vr = node.get("videoRenderer")
        if isinstance(vr, dict) and vr.get("videoId"):
            out.append(vr)
            return
        for val in node.values():
            _kumpulkan_video_renderer(val, out, maks)
            if len(out) >= maks:
                return
    elif isinstance(node, list):
        for item in node:
            _kumpulkan_video_renderer(item, out, maks)
            if len(out) >= maks:
                return


def _cari_youtube_items(kueri: str, maks: int = 3) -> List[Dict[str, str]]:
    """Cari video YouTube nyata lewat HTML ytInitialData dengan cadangan yt-dlp."""
    hasil: List[Dict[str, str]] = []
    seen_ids = set()

    url = (
        "https://www.youtube.com/results?search_query="
        + urllib.parse.quote_plus(kueri)
        + "&hl=id&gl=ID"
    )
    html = _fetch(url, timeout=10)
    if html:
        data = None
        for penanda in ("var ytInitialData = ", "window[\"ytInitialData\"] = ", "ytInitialData = "):
            data = _ekstrak_json_dari_prefix(html, penanda)
            if data:
                break
        if data:
            renderers: List[Dict[str, Any]] = []
            _kumpulkan_video_renderer(data, renderers, maks * 3)
            for vr in renderers:
                vid = str(vr.get("videoId") or "").strip()
                if not re.match(r"^[A-Za-z0-9_-]{11}$", vid) or vid in seen_ids:
                    continue
                seen_ids.add(vid)
                runs = vr.get("title", {}).get("runs") or []
                judul = "".join(r.get("text", "") for r in runs).strip()
                if not judul:
                    judul = vr.get("title", {}).get("simpleText", "") or f"Video YouTube {vid}"
                owner_runs = (
                    (vr.get("ownerText") or vr.get("longBylineText") or {}).get("runs")
                    or []
                )
                kanal = "".join(r.get("text", "") for r in owner_runs).strip()
                durasi = (vr.get("lengthText") or {}).get("simpleText", "")
                hasil.append(
                    {
                        "video_id": vid,
                        "judul": judul,
                        "kanal": kanal,
                        "durasi": durasi,
                        "url": f"https://www.youtube.com/watch?v={vid}",
                    }
                )
                if len(hasil) >= maks:
                    return hasil

    # Cadangan yt-dlp flat search jika YouTube ubah markup HTML
    if not hasil:
        try:
            import yt_dlp

            opts = {
                "quiet": True,
                "no_warnings": True,
                "skip_download": True,
                "extract_flat": "in_playlist",
                "socket_timeout": 10,
            }
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(f"ytsearch{maks}:{kueri}", download=False)
                for entry in (info or {}).get("entries") or []:
                    vid = str(entry.get("id") or "").strip()
                    if not re.match(r"^[A-Za-z0-9_-]{11}$", vid) or vid in seen_ids:
                        continue
                    seen_ids.add(vid)
                    dur_s = int(entry.get("duration") or 0)
                    durasi = f"{dur_s // 60}:{dur_s % 60:02d}" if dur_s > 0 else ""
                    hasil.append(
                        {
                            "video_id": vid,
                            "judul": str(entry.get("title") or vid),
                            "kanal": str(entry.get("channel") or entry.get("uploader") or ""),
                            "durasi": durasi,
                            "url": f"https://www.youtube.com/watch?v={vid}",
                        }
                    )
                    if len(hasil) >= maks:
                        break
        except Exception as e:
            logger.debug(f"Pencarian YouTube via yt-dlp gagal: {e}")

    return hasil


# ── Handler Tool MCP ─────────────────────────────────────────────────────────


def _ambil_argumen(args, nama: str) -> str:
    if isinstance(args, dict):
        nilai = args.get(nama)
        if nilai is None:
            for cadangan in ("q", "query", "text", "teks", "kueri", "topik", "kata_kunci"):
                if args.get(cadangan) is not None:
                    nilai = args[cadangan]
                    break
        return str(nilai or "").strip()
    return str(args or "").strip()


def cari_web(args=None) -> str:
    """Cari jawaban terkini di internet dan kembalikan konteks untuk SELA."""
    kueri = _ambil_argumen(args, "kueri")
    if not kueri:
        return "Pertanyaan kosong; tidak ada yang bisa dicari."

    logger.info(f"Pencarian web: '{kueri}'")

    jabatan = cari_jabatan(kueri)
    wiki = jabatan or cari_wikipedia(kueri, "id")
    kueri_ddg = f"{kueri} berita terbaru" if _minta_berita(kueri) else kueri
    ddg = cari_duckduckgo(kueri_ddg, maks=5)

    bagian: List[str] = []
    if wiki:
        bagian.append(
            f"[DARI {wiki.get('sumber', 'WIKIPEDIA').upper()}]\n"
            f"{wiki['snippet']}\nSumber: {wiki.get('url', '')}"
        )
    for h in ddg[:3]:
        if h.get("snippet"):
            bagian.append(
                f"[DARI WEB]\n{h['judul']}\n{h['snippet']}\nSumber: {h.get('url', '')}"
            )
    if not ddg and _minta_berita(kueri):
        for br in _cari_rss_berita(kueri, maks=3):
            bagian.append(
                f"[BERITA {br.get('sumber', 'RSS').upper()}]\n{br['judul']}\n"
                f"{br.get('tanggal', '')} - {br.get('url', '')}"
            )

    if not bagian:
        return (
            "Tidak ada hasil pencarian yang bisa dipakai. "
            "Jawab dengan jujur bahwa informasinya belum bisa dipastikan, "
            "jangan mengarang."
        )

    return (
        "Gunakan informasi terkini di bawah ini untuk menjawab. "
        "Sebutkan bahwa sumbernya dari internet bila relevan, dan jangan "
        "menambahkan fakta yang tidak tertulis di sini.\n\n" + "\n\n".join(bagian)
    )


def cari_berita(args=None) -> str:
    """Cari BERITA terkini: terpisah antara Berita Khusus UCIC dan Berita Umum Indonesia/Dunia."""
    topik = _ambil_argumen(args, "topik") or _ambil_argumen(args, "kueri")
    topik = (topik or "").strip()
    if not topik:
        topik = "berita indonesia hari ini"

    logger.info(f"Pencarian berita: '{topik}'")

    # Jalur 1: Berita khusus Kampus UCIC (cic.ac.id, SIMANTU, LPPM)
    if _is_topik_ucic(topik):
        ucic_items = _berita_ucic(topik, maks=6)
        if ucic_items:
            baris = [f"[BERITA KAMPUS UCIC] Kabar resmi terbaru UCIC ({topik}):"]
            for i, h in enumerate(ucic_items, 1):
                blok = [f"{i}. {h['judul']}"]
                if h.get("tanggal"):
                    blok.append(f"   Tanggal: {h['tanggal']}")
                blok.append(f"   Sumber: {h['sumber']}")
                if h.get("url"):
                    blok.append(f"   {h['url']}")
                baris.append("\n".join(blok))
            baris.append(
                "Sampaikan hanya berita resmi UCIC di atas beserta tanggal dan sumbernya jika tertera."
            )
            return "\n\n".join(baris)

        # Cadangan dataset lokal jika situs kampus tidak terjangkau
        try:
            from src.mcp.tools.kampus.service import cari_info_kampus

            return cari_info_kampus({"pertanyaan": f"berita resmi kampus ucic {topik}"})
        except Exception:
            pass

    # Jalur 2: Berita Umum (Google News RSS ID -> Antara RSS -> ddgs/DDG)
    hasil = _cari_rss_berita(topik, maks=6)
    if not hasil:
        for modul in ("ddgs", "duckduckgo_search"):
            try:
                DDGS = __import__(modul).DDGS  # type: ignore[attr-defined]
                with DDGS() as ddgs:
                    for item in ddgs.news(topik, region="id-id", max_results=6):
                        hasil.append(
                            {
                                "judul": item.get("title", ""),
                                "url": item.get("url", "") or item.get("href", ""),
                                "snippet": item.get("body", ""),
                                "tanggal": item.get("date", ""),
                                "sumber": item.get("source", ""),
                            }
                        )
                if hasil:
                    break
            except Exception as e:
                logger.debug(f"Pencarian berita {modul} dilewati: {e}")

    if not hasil:
        kueri_ddg = topik if "berita" in topik.lower() else f"berita {topik} terbaru"
        hasil = cari_duckduckgo(kueri_ddg, maks=5)

    if not hasil:
        return f"Tidak ada berita yang ditemukan tentang {topik}."

    baris = [f"[BERITA UMUM] Berita terkini tentang {topik}:"]
    for i, h in enumerate(hasil[:5], 1):
        bagian = [f"{i}. {h.get('judul', '').strip()}"]
        if h.get("tanggal"):
            bagian.append(f"   Tanggal: {h['tanggal']}")
        if h.get("sumber"):
            bagian.append(f"   Sumber: {h['sumber']}")
        if h.get("snippet"):
            bagian.append(f"   {h['snippet'].strip()[:260]}")
        if h.get("url"):
            bagian.append(f"   {h['url']}")
        baris.append("\n".join(bagian))

    baris.append(
        "Sampaikan hanya berita dari daftar di atas. Sebutkan sumber dan tanggalnya agar akurat."
    )
    return "\n\n".join(baris)


def cari_youtube(args=None) -> str:
    """Cari video YouTube dan kembalikan URL watch?v=... agar bisa diputar inline."""
    kueri = _ambil_argumen(args, "kueri")
    if not kueri:
        return "Kata kunci video YouTube belum disebutkan."

    try:
        jumlah = int((args or {}).get("jumlah") or 3) if isinstance(args, dict) else 3
    except Exception:
        jumlah = 3
    jumlah = max(1, min(5, jumlah))

    logger.info(f"Pencarian YouTube: '{kueri}' (maks={jumlah})")
    items = _cari_youtube_items(kueri, maks=jumlah)
    if not items:
        return f"Video YouTube untuk '{kueri}' tidak ditemukan atau koneksi ke YouTube sedang terganggu."

    baris = [f"Hasil video YouTube untuk \"{kueri}\":"]
    for i, it in enumerate(items, 1):
        info = [f"{i}. {it['judul']}"]
        meta = []
        if it.get("kanal"):
            meta.append(f"Kanal: {it['kanal']}")
        if it.get("durasi"):
            meta.append(f"Durasi: {it['durasi']}")
        if meta:
            info.append("   " + " | ".join(meta))
        info.append(f"   {it['url']}")
        baris.append("\n".join(info))

    baris.append(
        "PENTING: Sertakan URL lengkap https://www.youtube.com/watch?v=... APA ADANYA dalam jawaban "
        "teks Anda (jangan disingkat) supaya pemutar video YouTube otomatis muncul dan bisa diputar "
        "langsung di dalam gelembung obrolan pengguna."
    )
    return "\n\n".join(baris)

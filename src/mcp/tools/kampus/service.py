"""Tool MCP: pengetahuan kampus UCIC (RAG anti-halusinasi).

Membuat SELA dapat menjawab pertanyaan seputar UCIC (biaya, jurusan, pendaftaran,
dosen, fasilitas, jadwal, beasiswa) **berdasarkan dokumen resmi** yang tersimpan
di ``src/data/ucic_dataset.json`` - bukan dari karangan model bahasa.

Bila dokumen tidak memuat jawabannya, tool mengembalikan pesan jujur beserta
kontak yang bisa dihubungi, sehingga SELA tidak berhalusinasi.
"""

from __future__ import annotations

import re
import ssl
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional

from src.logging import get_logger

from .rag import LexicalIndex, muat_dokumen

logger = get_logger()

# Kontak resmi yang diberikan bila informasi tidak ditemukan di dokumen.
KONTAK = "Customer Service / Admin PMB UCIC (WhatsApp 0812 1670 0519) atau https://pmb.cic.ac.id/"

_KATA_KUNCI_PUSTAKA = (
    "buku", "pustaka", "perpustakaan", "opac", "katalog", "referensi", "bacaan", "skripsi", "jurnal",
)
_KATA_BUANG_PUSTAKA = {
    "buku", "pustaka", "perpustakaan", "opac", "katalog", "ucic", "cic", "kampus",
    "apa", "saja", "yang", "ada", "di", "tersedia", "cari", "carikan", "tentang",
    "mengenai", "seputar", "daftar", "list", "info", "judul", "koleksi", "mohon",
    "tolong", "bisa", "pinjam",
}


def _cari_pustaka_live(pertanyaan: str, limit: int = 8) -> str:
    """Cari katalog buku langsung di OPAC pustaka.cic.ac.id (XML MODS v3)."""
    low = pertanyaan.lower()
    if not any(k in low for k in _KATA_KUNCI_PUSTAKA):
        return ""
    tokens = [
        t for t in re.findall(r"[a-z0-9]+", low)
        if len(t) >= 2 and t not in _KATA_BUANG_PUSTAKA and t not in ("atau", "dan", "yang")
    ]
    kandidat_query = []
    if len(tokens) >= 2:
        kandidat_query.append(" ".join(tokens[:2]))
    if tokens:
        kandidat_query.append(tokens[0])
    kandidat_query.append("")

    try:
        ns = {"m": "http://www.loc.gov/mods/v3", "s": "http://slims.web.id"}
        ctx = ssl._create_unverified_context()
        for query in kandidat_query:
            url = "https://pustaka.cic.ac.id/index.php?" + urllib.parse.urlencode(
                {"resultXML": "true", "keywords": query, "search": "search"}
            )
            req = urllib.request.Request(url, headers={"User-Agent": "SELA-AI/1.0"})
            with urllib.request.urlopen(req, timeout=5, context=ctx) as resp:
                raw_xml = resp.read().strip()
            if not raw_xml.startswith(b"<"):
                continue
            root = ET.fromstring(raw_xml)
            total = root.findtext(".//s:modsResultNum", "", ns)
            items: List[str] = []
            for mod in root.findall("m:mods", ns):
                bid = mod.get("ID", "")
                title = (mod.findtext("m:titleInfo/m:title", "", ns) or "").strip()
                authors = [
                    (np_el.text or "").strip()
                    for np_el in mod.findall("m:name/m:namePart", ns)
                    if (np_el.text or "").strip()
                ]
                year = (mod.findtext("m:originInfo/m:place/m:dateIssued", "", ns) or "").strip()
                combined = f"{title} {' '.join(authors)}".lower()
                if not title or "kusnadi" in combined:
                    continue
                au_str = ", ".join(authors) if authors else "-"
                yr_str = f" ({year})" if year else ""
                items.append(
                    f"- {title}{yr_str} | Penulis: {au_str} | https://pustaka.cic.ac.id/index.php?p=show_detail&id={bid}"
                )
                if len(items) >= limit:
                    break
            if items:
                ket_q = f" kata kunci '{query}'" if query else " terbaru"
                return (
                    f"[KATALOG LIVE PUSTAKA UCIC ({total or len(items)} total di OPAC, pencarian{ket_q})]\n"
                    + "\n".join(items)
                )
        return ""
    except Exception as exc:
        logger.debug(f"Tool kampus: pencarian live pustaka dilewati: {exc}")
        return ""


def _ambil_argumen(args: Any, nama: str) -> str:
    """Ambil satu argumen teks dari data yang dikirim McpServer.

    McpServer memanggil handler dengan SATU argumen berupa dict parameter
    (lihat McpTool.call -> ``self.callback(parsed_args)``), bukan dengan
    parameter terpisah. Handler yang ditulis sebagai ``def f(pertanyaan)``
    akan menerima dict itu sebagai `pertanyaan`, lalu gagal saat di-``strip``.
    Fungsi ini menormalkan kedua bentuk agar aman.
    """
    if isinstance(args, dict):
        nilai = args.get(nama)
        if nilai is None:
            # Terima juga nama lain yang lazim dipakai model.
            for cadangan in ("q", "query", "text", "teks", "pertanyaan"):
                if args.get(cadangan) is not None:
                    nilai = args[cadangan]
                    break
        return str(nilai or "").strip()
    return str(args or "").strip()

_index: Optional[LexicalIndex] = None
_dokumen: List[Dict[str, Any]] = []


def _pastikan_index() -> Optional[LexicalIndex]:
    """Bangun indeks sekali saja, lalu pakai ulang (singleton)."""
    global _index, _dokumen
    if _index is not None:
        return _index

    _dokumen = muat_dokumen()
    if not _dokumen:
        logger.warning("Tool kampus: dataset tidak ditemukan atau kosong")
        return None

    try:
        _index = LexicalIndex(_dokumen)
        logger.info(
            "Tool kampus: indeks siap - %d dokumen, %d kosakata",
            _index.n,
            len(_index._df),
        )
    except Exception as e:
        logger.error(f"Tool kampus: gagal membangun indeks: {e}", exc_info=True)
        _index = None
    return _index


def _format_konteks(kandidat: List[Dict[str, Any]]) -> str:
    """Susun konteks untuk dibaca model, satu dokumen per blok."""
    bagian: List[str] = []
    for i, k in enumerate(kandidat, 1):
        dok = k["dokumen"]
        judul = dok.get("title") or dok.get("judul") or dok.get("id") or "Informasi UCIC"
        kategori = dok.get("category") or dok.get("kategori") or ""
        isi = dok.get("content") or dok.get("konten") or dok.get("teks") or ""
        kepala = f"[DOKUMEN {i}] {judul}"
        if kategori:
            kepala += f" (Kategori: {kategori})"
        bagian.append(f"{kepala}\n{isi}")
    return "\n\n".join(bagian)


def cari_info_kampus(args: Any = None) -> str:
    """Cari informasi kampus UCIC dari basis pengetahuan resmi.

    Args:
        args: Dict parameter dari McpServer, berisi ``pertanyaan``.

    Returns:
        Konteks dokumen resmi untuk dijawab SELA, atau pesan jujur bila tidak ada
        dokumen yang benar-benar cocok.
    """
    pertanyaan = _ambil_argumen(args, "pertanyaan")
    if not pertanyaan:
        return (
            "Pertanyaan kosong. Mintalah pengguna menyebutkan topik kampus yang "
            "ingin ditanyakan."
        )

    index = _pastikan_index()
    if index is None:
        return (
            "Basis pengetahuan kampus belum tersedia. "
            f"Arahkan pengguna menghubungi {KONTAK}."
        )

    try:
        kandidat = index.cari(pertanyaan, top_k=4)
    except Exception as e:
        logger.error(f"Tool kampus: pencarian gagal: {e}", exc_info=True)
        kandidat = []

    pustaka_live = _cari_pustaka_live(pertanyaan)

    if not kandidat and not pustaka_live:
        return (
            "Informasi itu belum tercatat di basis pengetahuan resmi UCIC. "
            "Jawab dengan jujur bahwa datanya belum tersedia, jangan menebak, "
            f"lalu arahkan pengguna menghubungi {KONTAK}."
        )

    bagian: List[str] = []
    if kandidat:
        bagian.append(_format_konteks(kandidat))
    if pustaka_live:
        bagian.append(pustaka_live)

    konteks = "\n\n".join(bagian)
    return (
        "Jawab HANYA berdasarkan dokumen resmi UCIC di bawah ini. "
        "Jangan menambah fakta yang tidak tertulis di sana.\n\n"
        f"{konteks}"
    )


def info_kampus(args: Any = None) -> str:
    """Ringkasan basis pengetahuan kampus (jumlah dokumen & kategori)."""
    index = _pastikan_index()
    if index is None:
        return "Basis pengetahuan kampus belum tersedia."

    kategori: Dict[str, int] = {}
    for dok in _dokumen:
        nama = (dok.get("category") or dok.get("kategori") or "lainnya").strip()
        kategori[nama] = kategori.get(nama, 0) + 1

    rincian = ", ".join(f"{k} ({v})" for k, v in sorted(kategori.items()))
    return (
        f"Basis pengetahuan UCIC memuat {index.n} dokumen resmi. "
        f"Kategori: {rincian}."
    )

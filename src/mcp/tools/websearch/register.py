"""Registrasi tool MCP pencarian web, berita (UCIC & Umum), dan YouTube real-time."""

from __future__ import annotations

from collections.abc import Callable

from src.logging import get_logger
from src.mcp.tooling import McpTool, Property, PropertyList, PropertyType

from .service import cari_berita, cari_web, cari_youtube, perlu_cari_web

logger = get_logger()


def register_websearch_tools(add_tool: Callable[[McpTool], None]) -> None:
    """Daftarkan tool pencarian web, berita, dan YouTube ke McpServer."""

    tools: list[McpTool] = [
        McpTool(
            "cari_web",
            (
                "Cari informasi TERKINI di internet. Pakai tool ini untuk hal "
                "yang berubah seiring waktu dan tidak ada di data kampus: profil "
                "atau jabatan tokoh publik, harga, kurs, jadwal, hasil pertandingan, "
                "atau peristiwa umum. Jangan pakai untuk informasi statis UCIC "
                "(gunakan cari_info_kampus) maupun video YouTube (gunakan cari_youtube). "
                "Parameter: kueri - pertanyaan pengguna apa adanya."
            ),
            PropertyList([Property("kueri", PropertyType.STRING)]),
            cari_web,
        ),
        McpTool(
            "cari_berita",
            (
                "Cari BERITA terkini secara langsung. Mendukung dua kategori: "
                "(1) Berita khusus kampus UCIC (dari portal resmi cic.ac.id, SIMANTU, "
                "dan LPPM UCIC jika topik menyebut UCIC/kampus), serta "
                "(2) Berita umum nasional/internasional hari ini. Panggil tool ini "
                "setiap kali pengguna meminta berita atau kabar terbaru tentang apa pun. "
                "Parameter: topik - topik berita yang dicari."
            ),
            PropertyList([Property("topik", PropertyType.STRING)]),
            cari_berita,
        ),
        McpTool(
            "cari_youtube",
            (
                "Cari video YouTube dan kembalikan tautan watch YouTube agar dapat "
                "langsung ditonton dan diputar di dalam obrolan. Panggil tool ini setiap "
                "kali pengguna meminta mencari video atau link YouTube (contoh: "
                "'carikan yt tentang Universitas Catur Insan Cendekia', 'carikan video tutorial python'). "
                "Cantumkan URL lengkap https://www.youtube.com/watch?v=... apa adanya di balasan Anda "
                "supaya pemutar video langsung muncul di UI. Parameter: kueri - kata kunci video."
            ),
            PropertyList([Property("kueri", PropertyType.STRING)]),
            cari_youtube,
        ),
    ]

    for tool in tools:
        add_tool(tool)
    logger.info("Terdaftar %d tool MCP pencarian web, berita, dan YouTube", len(tools))

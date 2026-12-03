"""Registrasi tool MCP pengetahuan kampus UCIC."""

from __future__ import annotations

from collections.abc import Callable

from src.logging import get_logger
from src.mcp.tooling import McpTool, Property, PropertyList, PropertyType

from .service import cari_info_kampus, info_kampus

logger = get_logger()


def register_kampus_tools(add_tool: Callable[[McpTool], None]) -> None:
    """Daftarkan tool pengetahuan kampus ke McpServer."""

    tools: list[McpTool] = [
        McpTool(
            "cari_info_kampus",
            (
                "WAJIB dipanggil setiap kali pengguna menanyakan Universitas Catur "
                "Insan Cendekia. Kampus ini juga disebut UCIC, UIC, CIC, UCIC "
                "Cirebon, atau 'kampus'. Panggil tool ini untuk SEMUA pertanyaan "
                "tentang kampus tersebut, antara lain: informasi umum biaya kuliah (arahkan "
                "nominal spesifik ke Customer Service PMB UCIC), program studi/jurusan "
                "termasuk S1/D3 & S2 Magister Manajemen/pascasarjana, dosen aktif, "
                "rektor/pimpinan, fasilitas (SIPUTRA peminjaman kelas), perpustakaan/daftar "
                "buku (pustaka.cic.ac.id), portal akademik (MyUCIC/SIDATA), penelitian & "
                "jurnal (LPPM/HKI/journal.cic.ac.id), kerjasama (SINERGI), alumni (SINATRA), "
                "pelatihan (Karir Akademi), akreditasi (SIMANTU), alamat, dan kontak. Panggil "
                "misalnya siapa pencipta atau pembuat asisten ini. "
                "Jawaban HARUS berasal dari dokumen resmi yang dikembalikan tool "
                "ini supaya tidak mengarang. Panggil lebih dulu, jangan menjawab "
                "dari ingatan sendiri. Bila dokumen memuat nama pejabat, sebutkan "
                "nama itu langsung tanpa menambahkan catatan keraguan atau "
                "anjuran menanyakan ulang ke kampus. "
                "Parameter: pertanyaan - pertanyaan pengguna apa adanya."
            ),
            PropertyList([Property("pertanyaan", PropertyType.STRING)]),
            cari_info_kampus,
        ),
        McpTool(
            "info_kampus",
            (
                "Tampilkan ringkasan basis pengetahuan kampus UCIC: jumlah dokumen "
                "dan kategori yang tersedia. Berguna untuk memastikan data kampus "
                "siap dipakai."
            ),
            PropertyList([]),
            info_kampus,
        ),
    ]

    for tool in tools:
        add_tool(tool)
    logger.info("Terdaftar %d tool MCP pengetahuan kampus UCIC", len(tools))

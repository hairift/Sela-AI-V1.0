"""Registrasi tool MCP pemutar musik (Indonesian descriptions, MusicPlayer DI)."""

from typing import Any, Callable

from src.logging import get_logger
from src.mcp.tooling import McpTool, Property, PropertyList, PropertyType

from .music_player import MusicPlayer

logger = get_logger()


def register_music_tools(
    add_tool: Callable[[McpTool], None], player: MusicPlayer
) -> None:
    """Daftarkan tool pemutar musik ke McpServer."""

    async def search_and_play(args: dict[str, Any]) -> str:
        song_name = (args or {}).get("song_name", "")
        result = await player.search_and_play(song_name)
        msg = result.get("message", "Selesai memproses permintaan musik.")
        if result.get("status") != "success":
            return (
                f"{msg} JANGAN katakan musik sedang diputar; sampaikan dengan jujur "
                "bahwa pemutaran audio gagal beserta alasannya."
            )
        return msg

    async def pause(args: dict[str, Any]) -> str:
        result = await player.pause(source="manual")
        return result.get("message", "Musik dijeda.")

    async def resume(args: dict[str, Any]) -> str:
        result = await player.resume()
        return result.get("message", "Musik dilanjutkan.")

    async def stop(args: dict[str, Any]) -> str:
        result = await player.stop()
        return result.get("message", "Pemutaran musik dihentikan.")

    async def seek(args: dict[str, Any]) -> str:
        percent = int(args.get("percent", -1))
        position = int(args.get("position", -1))
        kwargs: dict[str, Any] = {}
        if percent >= 0:
            kwargs["percent"] = percent
        elif position >= 0:
            kwargs["position"] = position
        else:
            return "Harap tentukan percent (0-100) atau position (detik)."
        result = await player.seek(**kwargs)
        return result.get("message", "Posisi pemutaran diperbarui.")

    async def get_status(args: dict[str, Any]) -> str:
        result = await player.get_status()
        return result.get("message", "Status pemutar musik belum tersedia.")

    async def get_lyrics(args: dict[str, Any]) -> str:
        result = await player.get_lyrics()
        if result.get("status") == "success":
            lyrics = result.get("lyrics", [])
            return "Lirik lagu:\n" + "\n".join(lyrics)
        return result.get("message", "Lirik belum tersedia.")

    async def get_local_playlist(args: dict[str, Any]) -> str:
        force_refresh = args.get("force_refresh", False)
        result = await player.get_local_playlist(force_refresh)
        if result.get("status") == "success":
            playlist = result.get("playlist", [])
            total_count = result.get("total_count", 0)
            if playlist:
                text = f"Daftar lagu tersimpan lokal ({total_count} lagu):\n"
                text += "\n".join(playlist)
                return text
            return "Belum ada file musik di cache lokal."
        return result.get("message", "Gagal membaca daftar musik lokal.")

    tools: list[McpTool] = [
        McpTool(
            "music_player.search_and_play",
            (
                "Cari dan putar audio lagu atau musik secara langsung melalui speaker perangkat. "
                "Gunakan setiap kali pengguna meminta memutar/menyetel/mendengarkan lagu, misalnya "
                "'putar lagu Laskar Pelangi', 'putarkan musik santai', atau 'dengar Indonesia Pusaka'. "
                "Jika masih ada lagu lain yang sedang berbunyi, lagu lama otomatis dihentikan dan diganti. "
                "Laporkan musik sedang berputar HANYA jika tool mengembalikan status berhasil."
            ),
            PropertyList([Property("song_name", PropertyType.STRING)]),
            search_and_play,
        ),
        McpTool(
            "music_player.pause",
            (
                "Jeda sementara musik yang sedang diputar tanpa kehilangan posisi waktu. "
                "Gunakan saat pengguna berkata 'jeda musik', 'pause lagunya', atau 'berhenti sebentar musiknya'."
            ),
            PropertyList(),
            pause,
        ),
        McpTool(
            "music_player.resume",
            (
                "Lanjutkan musik yang sedang dijeda dari posisi terakhir. "
                "Catatan: selama SELA berbicara (TTS), musik otomatis dijeda sementara lalu dilanjutkan "
                "sendiri sesudah SELA selesai berbicara."
            ),
            PropertyList(),
            resume,
        ),
        McpTool(
            "music_player.stop",
            (
                "Hentikan dan tutup pemutaran musik sepenuhnya. "
                "Gunakan saat pengguna meminta 'matikan musik', 'stop lagunya', atau 'hentikan musik'."
            ),
            PropertyList(),
            stop,
        ),
        McpTool(
            "music_player.seek",
            (
                "Loncat ke posisi tertentu pada lagu yang sedang diputar. "
                "Gunakan percent (0-100) untuk lompat persentase, atau position (detik) untuk lompat ke detik tertentu."
            ),
            PropertyList(
                [
                    Property("percent", PropertyType.INTEGER, default_value=-1),
                    Property("position", PropertyType.INTEGER, default_value=-1),
                ]
            ),
            seek,
        ),
        McpTool(
            "music_player.get_status",
            (
                "Lihat status pemutar musik saat ini: judul lagu, status putar/jeda, durasi total, "
                "posisi detik, dan persentase progres."
            ),
            PropertyList(),
            get_status,
        ),
        McpTool(
            "music_player.get_lyrics",
            (
                "Ambil teks lirik dari lagu yang sedang diputar (jika tersedia). "
                "Jangan dipakai untuk mengatur posisi lagu."
            ),
            PropertyList(),
            get_lyrics,
        ),
        McpTool(
            "music_player.get_local_playlist",
            (
                "Tampilkan daftar lagu yang sudah terunduh di cache lokal perangkat. "
                "Gunakan saat pengguna menanyakan daftar lagu tersimpan atau musik offline."
            ),
            PropertyList(
                [Property("force_refresh", PropertyType.BOOLEAN, default_value=False)]
            ),
            get_local_playlist,
        ),
    ]

    for tool in tools:
        add_tool(tool)
    logger.info("Terdaftar %d tool MCP pemutar musik (MusicPlayer DI)", len(tools))

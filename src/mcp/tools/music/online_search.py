"""Pencarian musik daring: YouTube Music/Audio (via yt-dlp) dengan cadangan Kuwo."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote

import requests

from src.logging import get_logger

from .config import DEFAULT_SEARCH_URL

logger = get_logger()


@dataclass
class SearchHit:
    song_id: str
    display_name: str
    duration: float
    # URL sumber (ytdl://<video_id> atau URL template API直链)
    api_url: str
    direct_url: str | None = None
    stream_headers: dict[str, str] = field(default_factory=dict)


def _pick_best_yt_entry(entries: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Pilih kandidat lagu terbaik (hindari live stream & kompilasi berjam-jam)."""
    valid = [e for e in entries if isinstance(e, dict) and e.get("id")]
    if not valid:
        return None
    for entry in valid:
        is_live = bool(entry.get("is_live"))
        dur = float(entry.get("duration") or 0)
        if not is_live and (dur == 0 or dur <= 1200):
            return entry
    return valid[0]


def _extract_audio_format(info: dict[str, Any]) -> tuple[str | None, dict[str, str]]:
    """Ambil URL stream audio langsung beserta header HTTP-nya."""
    url = info.get("url")
    headers = dict(info.get("http_headers") or {})
    if url:
        return str(url), headers
    formats = info.get("formats") or []
    # Pilih audio-only terbaik (utamakan m4a agar cepat di-cache & stabil di FFmpeg)
    audio_formats = [
        f for f in formats
        if f.get("url") and f.get("acodec") not in (None, "none")
        and f.get("vcodec") in (None, "none")
    ]
    if audio_formats:
        audio_formats.sort(
            key=lambda f: (
                1 if f.get("ext") == "m4a" else 0,
                float(f.get("abr") or f.get("tbr") or 0),
            ),
            reverse=True,
        )
        best = audio_formats[0]
        return str(best["url"]), dict(best.get("http_headers") or headers)
    for fmt in reversed(formats):
        if fmt.get("url"):
            return str(fmt["url"]), dict(fmt.get("http_headers") or headers)
    return None, headers


def _search_ytdlp_sync(song_name: str) -> SearchHit | None:
    try:
        import yt_dlp
    except ImportError:
        logger.debug("yt-dlp belum terpasang, melewati pencarian YouTube")
        return None

    flat_opts = {
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "extract_flat": "in_playlist",
        "socket_timeout": 10,
    }
    full_opts = {
        "format": "bestaudio/best",
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "socket_timeout": 12,
    }

    with yt_dlp.YoutubeDL(flat_opts) as ydl:
        res = ydl.extract_info(f"ytsearch5:{song_name}", download=False)
        entries = list((res or {}).get("entries") or [])
        picked_meta = _pick_best_yt_entry(entries)
        if not picked_meta:
            return None

    vid_id = str(picked_meta["id"])
    with yt_dlp.YoutubeDL(full_opts) as ydl:
        picked = ydl.extract_info(
            f"https://www.youtube.com/watch?v={vid_id}", download=False
        )
        if not isinstance(picked, dict):
            return None
        direct_url, headers = _extract_audio_format(picked)
        if not direct_url:
            return None

        title = str(picked.get("title") or song_name).strip()
        channel = str(picked.get("artist") or picked.get("uploader") or picked.get("channel") or "").strip()
        if channel and channel.lower() not in title.lower():
            display_name = f"{title} - {channel}"
        else:
            display_name = title
        duration = float(picked.get("duration") or 0.0)

        logger.info(f"Musik ditemukan (YouTube): {display_name} [{vid_id}]")
        return SearchHit(
            song_id=f"yt_{vid_id}",
            display_name=display_name,
            duration=duration,
            api_url=f"ytdl://{vid_id}",
            direct_url=direct_url,
            stream_headers=headers,
        )


async def _search_kuwo(song_name: str, config: dict) -> SearchHit | None:
    """Cadangan pencarian lagu via Kuwo."""
    try:
        keyword_encoded = quote(song_name)
        limit = int(config.get("SEARCH_LIMIT") or 20)
        base = (config.get("SEARCH_URL") or "").strip() or DEFAULT_SEARCH_URL
        if "://" not in base:
            base = DEFAULT_SEARCH_URL

        search_url = (
            f"{base}"
            f"?client=kt&all={keyword_encoded}&pn=0&rn={limit}"
            f"&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1"
            f"&show_copyright_off=1&newver=1&ft=music&cluster=0"
            f"&strategy=2012&encoding=utf8&rformat=json&vermerge=1"
            f"&mobi=1&issubtitle=1"
        )

        response = None
        for attempt in range(2):
            try:
                response = await asyncio.to_thread(
                    requests.get,
                    search_url,
                    headers=config.get("HEADERS") or {},
                    timeout=6,
                )
                response.raise_for_status()
                break
            except requests.exceptions.Timeout:
                if attempt == 0:
                    continue
                return None

        if response is None:
            return None

        data = response.json()
        results = data.get("abslist", [])
        if not results:
            return None

        first = results[0]
        music_rid = first.get("MUSICRID", "")
        song_id = music_rid.replace("MUSIC_", "") if music_rid else ""
        if not song_id:
            return None

        title = first.get("SONGNAME", song_name)
        artist = first.get("ARTIST", "")
        album = first.get("ALBUM", "")
        display_name = title
        if artist:
            display_name = f"{title} - {artist}"
            if album:
                display_name += f" ({album})"

        duration = 0.0
        try:
            if first.get("DURATION"):
                duration = float(first["DURATION"])
        except (ValueError, TypeError):
            pass

        quality = config.get("DEFAULT_BR") or "320k"
        url_api = (config.get("URL_API") or "").rstrip("/")
        api_url = f"{url_api}/url/kw/{song_id}/{quality}"

        logger.info(f"Musik ditemukan (Kuwo): {display_name} [{song_id}]")
        return SearchHit(
            song_id=song_id,
            display_name=display_name,
            duration=duration,
            api_url=api_url,
        )
    except Exception as e:
        logger.debug(f"Pencarian Kuwo dilewati: {e}")
        return None


async def search_song(song_name: str, config: dict) -> SearchHit | None:
    """Cari lagu daring (YouTube Audio via yt-dlp utama, Kuwo sebagai cadangan)."""
    query = str(song_name or "").strip()
    if not query:
        return None

    try:
        hit = await asyncio.to_thread(_search_ytdlp_sync, query)
        if hit is not None:
            return hit
    except Exception as e:
        logger.warning(f"Pencarian musik YouTube gagal ({query}): {e}")

    return await _search_kuwo(query, config)

"""Uji regresi fitur & perbaikan SELA AI v1.0.1."""
from __future__ import annotations

import json
import re
from pathlib import Path
from unittest.mock import patch

import pytest


def test_dataset_bersih_dari_kusnadi_dan_nominal_biaya_prodi():
    jalur = Path(__file__).resolve().parents[1] / "src" / "data" / "ucic_dataset.json"
    teks = jalur.read_text(encoding="utf-8")
    assert "kusnadi" not in teks.lower(), "Nama Kusnadi harus dihapus total dari dataset"
    assert "\u2014" not in teks, "Hindari em-dash di dataset"

    docs = json.loads(teks)
    ids = {d.get("id") for d in docs}
    for wajib in (
        "prodi_s2_manajemen",
        "struktur_organisasi_terkini",
        "wikipedia_sejarah_filosofi_lambang",
        "pmb_keunggulan_teknologi_ai",
        "simantu_spmi_akreditasi_resmi",
        "mycic_sidata_layanan_portal",
        "pustaka_ucic_opac_katalog",
        "pustaka_buku_ai_dan_it",
        "sinergi_kerjasama_ucic",
        "digitalcenter_hki_cic_press",
        "alumni_sinatra_portal",
        "siputra_peminjaman_ruang_fasilitas",
        "lppm_penelitian_pengabdian_ucic",
        "karir_akademi_pelatihan",
        "sim_iku_fakultas_renstra",
        "portal_jurnal_ucic",
        "berita_resmi_portal_ucic",
    ):
        assert wajib in ids, f"Dokumen hasil scraping wajib tidak ada: {wajib}"

    # Pastikan tidak ada nominal biaya kuliah prodi (Rp + angka) di luar denda perpus
    for dok in docs:
        if "perpustakaan" in (dok.get("id") or ""):
            continue
        assert not re.search(r"\brp\.?\s*\d", dok.get("content", ""), re.I), (
            f"Dokumen {dok.get('id')!r} masih memuat nominal Rupiah: {dok.get('content')[:120]}"
        )


def test_biaya_teknik_informatika_arahkan_ke_cs():
    from src.mcp.tools.kampus.service import cari_info_kampus

    for tanya in (
        "berapa biaya kuliah teknik informatika di ucic?",
        "biaya masuk sistem informasi dan dkv berapa?",
    ):
        res = cari_info_kampus({"pertanyaan": tanya})
        assert "customer service" in res.lower() or "admin pmb" in res.lower()
        assert not re.search(r"\brp\.?\s*\d", res, re.I)


def test_pustaka_live_menyaring_kusnadi():
    from src.mcp.tools.kampus.service import _cari_pustaka_live

    xml_palsu = (
        '<?xml version="1.0" encoding="UTF-8" ?>'
        '<modsCollection xmlns="http://www.loc.gov/mods/v3" xmlns:slims="http://slims.web.id">'
        '<slims:resultInfo><slims:modsResultNum>2</slims:modsResultNum></slims:resultInfo>'
        '<mods ID="100"><titleInfo><title>IOT ESP32</title></titleInfo>'
        '<name><namePart>Kusnadi, M.Kom</namePart></name></mods>'
        '<mods ID="101"><titleInfo><title>Pemrograman Python Dasar</title></titleInfo>'
        '<name><namePart>Budi Santoso</namePart></name></mods>'
        '</modsCollection>'
    ).encode("utf-8")

    class _Resp:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return xml_palsu

    with patch("urllib.request.urlopen", return_value=_Resp()):
        out = _cari_pustaka_live("cari buku python di perpustakaan ucic")
    assert "Pemrograman Python Dasar" in out
    assert "kusnadi" not in out.lower()


@pytest.mark.asyncio
async def test_session_actions_config_auto_conversation_dan_toggle():
    from src.plugins.ui_presenter import UiPresenter
    from src.plugins.ui_session import SessionActions

    nilai_cfg = {"SYSTEM_OPTIONS.AUTO_CONVERSATION": True}
    stops = []

    class _FakeVp:
        def __init__(self):
            self.modes = []
            self.buttons = []

        def set_auto_mode(self, val):
            self.modes.append(val)

        def set_button_text(self, t):
            self.buttons.append(t)

        def set_status(self, s, connected=True):
            pass

        def set_emotion(self, e):
            pass

        def set_chat_text(self, t):
            pass

    class _Cfg:
        def get_config(self, k, d=None):
            return nilai_cfg.get(k, d)

    class _Ctx:
        def is_speaking(self):
            return False

        def is_listening(self):
            return False

        def should_capture_audio(self):
            return False

        def get_config(self):
            return _Cfg()

    class _Cmd:
        async def connect_protocol(self, keep_idle=False):
            return True

        async def start_listening(self, mode):
            pass

        async def stop_listening(self):
            stops.append("stop")

        async def abort_speaking(self, r):
            pass

        async def send_wake_word_detected(self, t):
            pass

        def request_shutdown(self):
            pass

    from src.core.event_bus import EventBus

    vp = _FakeVp()
    session = SessionActions(_Ctx(), _Cmd(), UiPresenter(vp))
    assert session.auto_mode is True

    bus = EventBus()
    session.subscribe(bus)
    assert vp.modes[-1] is True

    # Mulai sesi otomatis lalu matikan lewat Config
    await session.auto_session_toggle()
    assert session.auto_session_active is True

    nilai_cfg["SYSTEM_OPTIONS.AUTO_CONVERSATION"] = False
    await session._on_config_changed()
    assert session.auto_mode is False
    assert session.auto_session_active is False
    assert "stop" in stops
    assert vp.modes[-1] is False


def test_websearch_rss_berita_dan_ekstraksi_youtube():
    from src.mcp.tools.websearch.service import (
        _ekstrak_json_dari_prefix,
        _is_topik_ucic,
        _kumpulkan_video_renderer,
        _parse_rss_items,
    )

    assert _is_topik_ucic("berita terbaru kampus UCIC") is True
    assert _is_topik_ucic("berita teknologi indonesia hari ini") is False

    rss_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title>Inovasi AI Nasional Meningkat - Kompas</title>
        <link>https://news.google.com/rss/articles/abc</link>
        <pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate>
        <source>Kompas</source>
        <description>&lt;a href="#"&gt;Ringkasan AI nasional&lt;/a&gt;</description>
      </item>
    </channel></rss>"""
    items = _parse_rss_items(rss_xml, "Google News Indonesia")
    assert len(items) == 1
    assert items[0]["judul"] == "Inovasi AI Nasional Meningkat"
    assert items[0]["sumber"] == "Kompas"
    assert items[0]["tanggal"] == "02 Des 2026"

    html_yt = (
        '<script>var ytInitialData = {"contents":{"twoColumn":{"items":['
        '{"videoRenderer":{"videoId":"CxPPIZJcB1E","title":{"runs":[{"text":"Kampus UCIC"}]},'
        '"ownerText":{"runs":[{"text":"Universitas CIC Official"}]},"lengthText":{"simpleText":"5:31"}}}'
        ']}}};</script>'
    )
    obj = _ekstrak_json_dari_prefix(html_yt, "var ytInitialData = ")
    assert obj is not None
    vrs = []
    _kumpulkan_video_renderer(obj, vrs, 3)
    assert len(vrs) == 1 and vrs[0]["videoId"] == "CxPPIZJcB1E"


@pytest.mark.asyncio
async def test_music_downloader_direct_dan_tts_preresolve(tmp_path):
    from src.mcp.tools.music.cache import MusicCache
    from src.mcp.tools.music.download import MusicDownloader
    from src.mcp.tools.music.local_library import LocalLibrary
    from src.mcp.tools.music.playback import PlaybackDeps, PlaybackEngine

    cache = MusicCache(root=tmp_path)
    dl = MusicDownloader(cache, {})
    dl.register_direct_source(
        "ytdl://dQw4w9WgXcQ",
        "https://cdn.example.invalid/audio.m4a",
        {"User-Agent": "TestAgent"},
    )
    url = await dl.resolve_play_url("ytdl://dQw4w9WgXcQ")
    assert url == "https://cdn.example.invalid/audio.m4a"
    assert dl.media_headers(url)["User-Agent"] == "TestAgent"

    # Uji PlaybackEngine.play_url gagal jujur bila stream gagal di-resolve saat TTS aktif
    class _Hooks:
        def prepare_for_io(self):
            pass

        def is_speaking(self):
            return True

        def format_time(self, s):
            return "00:00"

        async def tick_lyrics(self):
            pass

        async def emit_state_change(self, state, song_name=None, position=None):
            pass

    eng = PlaybackEngine(PlaybackDeps(cache, dl, LocalLibrary(cache), _Hooks()))
    eng.audio_codec = object()  # type: ignore[assignment]
    ok = await eng.play_url("https://nonexistent.invalid/url/kw/999/320k")
    assert ok is False, "Playback saat TTS aktif tidak boleh pura-pura sukses bila stream gagal"

"""Uji perbaikan lintas platform (jendela native beku, cache user, kamera Indonesia)."""

from __future__ import annotations

from pathlib import Path


def test_jalur_pratinjau_memakai_cache_pengguna(monkeypatch, tmp_path):
    """Pratinjau kamera tidak boleh menulis ke Program Files / folder aplikasi."""
    from src.ui.web import kamera_peramban
    from src.utils import resource_finder

    monkeypatch.setattr(resource_finder, "get_user_cache_dir", lambda: tmp_path)
    jalur = Path(kamera_peramban._jalur_pratinjau())
    assert str(tmp_path) in str(jalur)
    assert jalur.parent.is_dir()
    assert jalur.name == kamera_peramban.NAMA_BERKAS_PRATINJAU


def test_open_pywebview_memakai_argumen_beku_saat_frozen(monkeypatch, tmp_path):
    """Binary terpaket memakai '--jendela-native', bukan menjalankan skrip .py."""
    from src.ui.web import launcher

    dipanggil = {}

    class _FakeProc:
        def poll(self):
            return 0

        def terminate(self):
            pass

        def wait(self, timeout=None):
            return 0

    def fake_popen(args, **kwargs):
        dipanggil["args"] = args
        return _FakeProc()

    monkeypatch.setattr(launcher.sys, "frozen", True, raising=False)
    monkeypatch.setattr(launcher.sys, "executable", r"C:\Program Files\SELA\sela-ai.exe")
    monkeypatch.setattr(launcher, "_webview2_tersedia", lambda: True)
    monkeypatch.setattr(launcher.subprocess, "Popen", fake_popen)

    import types

    monkeypatch.setitem(__import__("sys").modules, "webview", types.SimpleNamespace())
    launcher._open_pywebview("http://127.0.0.1:8765/", "SELA", 480, 900, False)

    assert dipanggil["args"][0].endswith("sela-ai.exe")
    assert dipanggil["args"][1] == "--jendela-native"
    assert "480" in dipanggil["args"] and "900" in dipanggil["args"]


def test_camera_fallback_names_bebas_mandarin(monkeypatch):
    """Nama kamera bawaan/Picamera2 harus Bahasa Indonesia."""
    from src.mcp.tools.camera import capture_backend as cb

    class _DummyCap:
        def __init__(self, ok: bool):
            self._ok = ok

        def isOpened(self):
            return self._ok

        def release(self):
            pass

    monkeypatch.setattr(cb, "_open_capture", lambda src: _DummyCap(src == 0))
    monkeypatch.setattr(cb, "_picamera2_available", lambda: True)
    monkeypatch.setattr(cb.sys, "platform", "win32")

    devs = cb.list_camera_devices(max_index=1)
    assert devs
    for d in devs:
        assert not any("\u4e00" <= ch <= "\u9fff" for ch in d.name), d.name
    assert any(d.key == "picamera2" and "Raspberry Pi" in d.name for d in devs)


def test_camera_enumeration_diserialisasi_antithread(monkeypatch):
    """Pemindaian kamera serentak harus diserialisasi ke satu thread khusus agar bebas crash COM/MSMF."""
    import concurrent.futures
    import threading
    import time
    from src.mcp.tools.camera import capture_backend as cb

    active = 0
    max_active = 0
    tids = set()
    guard = threading.Lock()

    class _DummyCap:
        def __init__(self, ok: bool):
            self._ok = ok

        def isOpened(self):
            return self._ok

        def release(self):
            pass

    def _probe(src):
        nonlocal active, max_active
        with guard:
            active += 1
            max_active = max(max_active, active)
            tids.add(threading.get_ident())
        time.sleep(0.02)
        with guard:
            active -= 1
        return _DummyCap(src == 0)

    monkeypatch.setattr(cb, "_open_capture", _probe)
    monkeypatch.setattr(cb, "_picamera2_available", lambda: False)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(cb.list_camera_devices, 1) for _ in range(4)]
        results = [f.result(timeout=5) for f in futs]

    assert all(len(r) == 1 for r in results)
    assert max_active == 1
    assert len(tids) == 1

"""Uji routing perangkat audio dinamis (default OS, HDMI TV, Bluetooth, volume)."""

from __future__ import annotations

import pytest


class _FakeConfig:
    def __init__(self, initial: dict | None = None) -> None:
        self._data: dict = {"AUDIO_DEVICES": dict(initial or {})}

    def get_config(self, path: str, default=None):
        parts = path.split(".")
        cur = self._data
        for part in parts:
            if not isinstance(cur, dict) or part not in cur:
                return default
            cur = cur[part]
        return cur

    def update_config(self, path: str, value):
        parts = path.split(".")
        cur = self._data
        for part in parts[:-1]:
            cur = cur.setdefault(part, {})
        cur[parts[-1]] = value
        return True


def test_default_sistem_tidak_mengunci_nama_speaker_ke_config(monkeypatch):
    """Saat default sistem dipakai, config tidak boleh dipaku ke speaker laptop."""
    from src.utils import audio_device as ad_mod

    saat_ini = {"out": "LG TV HDMI (NVIDIA Audio)", "out_idx": 12}

    def fake_select(kind: str):
        if kind == "input":
            return {"index": 9, "name": "Mic Laptop", "sample_rate": 48000, "channels": 2}
        return {"index": saat_ini["out_idx"], "name": saat_ini["out"], "sample_rate": 48000, "channels": 2}

    monkeypatch.setattr(ad_mod, "select_audio_device", fake_select)
    cfg = _FakeConfig({"output_device_name": "", "output_device_mode": "system_default"})
    mgr = ad_mod.AudioDeviceManager(cfg)

    dev = mgr.load_or_detect_devices()
    assert dev.output_device_id == 12
    assert dev.output_device_name == "LG TV HDMI (NVIDIA Audio)"
    assert cfg.get_config("AUDIO_DEVICES.output_device_name") == ""
    assert cfg.get_config("AUDIO_DEVICES.output_device_mode") == "system_default"

    # Pindah ke speaker Bluetooth -> langsung mengikuti tanpa ubah config
    saat_ini["out"] = "JBL Flip 6 Bluetooth"
    saat_ini["out_idx"] = 18
    dev2 = mgr.load_or_detect_devices()
    assert dev2.output_device_id == 18
    assert dev2.output_device_name == "JBL Flip 6 Bluetooth"
    assert cfg.get_config("AUDIO_DEVICES.output_device_name") == ""


def test_migrasi_config_lama_melepas_pin_realtek(monkeypatch):
    """Config lama tanpa output_device_mode yg terkunci di Realtek otomatis dilepas."""
    from src.utils import audio_device as ad_mod

    monkeypatch.setattr(
        ad_mod,
        "select_audio_device",
        lambda kind: (
            {"index": 9, "name": "Mic", "sample_rate": 48000, "channels": 1}
            if kind == "input"
            else {"index": 15, "name": "Samsung TV HDMI", "sample_rate": 48000, "channels": 2}
        ),
    )
    cfg = _FakeConfig(
        {
            "input_device_name": "Microphone (Realtek(R) Audio)",
            "output_device_name": "Speakers (Realtek(R) Audio)",
        }
    )
    mgr = ad_mod.AudioDeviceManager(cfg)
    dev = mgr.load_or_detect_devices()

    assert cfg.get_config("AUDIO_DEVICES.output_device_mode") == "system_default"
    assert cfg.get_config("AUDIO_DEVICES.output_device_name") == ""
    assert dev.output_device_id == 15
    assert dev.output_device_name == "Samsung TV HDMI"


def test_mode_manual_menghormati_pilihan_dan_fallback_tanpa_menghapus(monkeypatch):
    """Perangkat manual yang sementara dicabut tetap diingat saat fallback ke default OS."""
    from src.utils import audio_device as ad_mod

    monkeypatch.setattr(ad_mod, "find_device_by_name", lambda kind, name: None)
    monkeypatch.setattr(
        ad_mod,
        "select_audio_device",
        lambda kind: {"index": 8, "name": "Speakers Laptop", "sample_rate": 48000, "channels": 2},
    )
    cfg = _FakeConfig(
        {
            "output_device_name": "Speaker Studio USB",
            "output_device_mode": "manual",
        }
    )
    mgr = ad_mod.AudioDeviceManager(cfg)
    dev = mgr.load_or_detect_devices()

    assert dev.output_device_id == 8
    assert cfg.get_config("AUDIO_DEVICES.output_device_mode") == "manual"
    assert cfg.get_config("AUDIO_DEVICES.output_device_name") == "Speaker Studio USB"


def test_list_audio_devices_bebas_mandarin_dan_utamakan_wasapi(monkeypatch):
    """Daftar perangkat harus bebas akhiran '(默认)' dan memprioritaskan WASAPI."""
    from src.utils import audio_utils as au

    fake_hostapis = [
        {"name": "MME", "default_input_device": 0, "default_output_device": 1},
        {"name": "Windows WASAPI", "default_input_device": 2, "default_output_device": 3},
    ]
    fake_devs = [
        {"index": 0, "name": "Mic Laptop", "hostapi": 0, "max_input_channels": 2, "max_output_channels": 0, "default_samplerate": 44100},
        {"index": 1, "name": "Speakers (Realtek(R) Audio)", "hostapi": 0, "max_input_channels": 0, "max_output_channels": 2, "default_samplerate": 44100},
        {"index": 2, "name": "Mic Laptop", "hostapi": 1, "max_input_channels": 2, "max_output_channels": 0, "default_samplerate": 48000},
        {"index": 3, "name": "Speakers (Realtek(R) Audio)", "hostapi": 1, "max_input_channels": 0, "max_output_channels": 2, "default_samplerate": 48000},
        {"index": 4, "name": "LG TV HDMI", "hostapi": 1, "max_input_channels": 0, "max_output_channels": 2, "default_samplerate": 48000},
    ]

    monkeypatch.setattr(au.sys, "platform", "win32")
    monkeypatch.setattr(au.sd, "query_hostapis", lambda: fake_hostapis)
    monkeypatch.setattr(au.sd, "query_devices", lambda *a, **k: fake_devs)

    listed = au.list_audio_devices(include_virtual=True)
    outs = listed["output"]
    assert all("(默认)" not in d["name"] and "(默认)" not in d["label"] for d in outs)
    assert outs[0]["index"] == 3
    assert outs[0]["is_default"] is True
    assert outs[0]["sample_rate"] == 48000

    picked = au.select_audio_device("output")
    assert picked is not None and picked["index"] == 3


def test_linux_volume_backend_memakai_default_sink_dan_fallback_amixer(monkeypatch):
    """Backend volume Linux memprioritaskan @DEFAULT_SINK@ dan beberapa kontrol amixer."""
    from types import SimpleNamespace
    from src.mcp.tools.volume import linux as lin

    monkeypatch.setattr(lin.shutil, "which", lambda name: "/usr/bin/pactl" if name == "pactl" else None)
    monkeypatch.setattr(
        lin,
        "_run_command",
        lambda cmd, **kw: SimpleNamespace(
            returncode=0 if cmd == ["pactl", "get-sink-volume", "@DEFAULT_SINK@"] else 1,
            stdout="Volume: front-left: 42000 /  64% / -11.5 dB",
        ),
    )
    vb = lin.LinuxVolumeBackend()
    assert vb.get_volume() == 64

    monkeypatch.setattr(lin.shutil, "which", lambda name: "/usr/bin/amixer" if name == "amixer" else None)
    monkeypatch.setattr(
        lin,
        "_run_command",
        lambda cmd, **kw: SimpleNamespace(
            returncode=0 if cmd == ["amixer", "get", "PCM"] else 1,
            stdout="Mono: Playback 80 [78%] [on]",
        ),
    )
    vb2 = lin.LinuxVolumeBackend()
    assert vb2.get_volume() == 78

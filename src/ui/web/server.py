"""Server lokal untuk antarmuka web SELA.

Menyajikan berkas statis hasil build `webui/dist` dan satu endpoint WebSocket
`/ws` yang dijembatani ke EventBus py-xiaozhi oleh :class:`SelaBridge`.

Server hanya mengikat ke 127.0.0.1 (localhost) sehingga antarmuka tidak
terbuka ke jaringan. Ini juga membuatnya aman dipasang pada kios kampus.
"""

from __future__ import annotations

import asyncio

import json
import re
from pathlib import Path
from typing import Any, Optional

from aiohttp import WSMsgType, web

from src.logging import get_logger
from src.ui.web.bridge import MAKS_PANJANG_TEKS, SelaBridge
from src.utils.resource_finder import get_app_root

logger = get_logger()

# Halaman pengganti bila `webui/dist` belum dibangun.
_FALLBACK_HTML = """<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8">
<title>SELA AI - Antarmuka belum dibangun</title>
<style>
 body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;
      display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
 .box{max-width:640px;padding:32px;border-radius:20px;background:#1e293b;
      border:1px solid #334155;line-height:1.6}
 code{background:#0f172a;padding:2px 6px;border-radius:6px;color:#7dd3fc}
 h1{margin-top:0;font-size:20px}
</style></head><body><div class="box">
<h1>Antarmuka SELA belum dibangun</h1>
<p>Folder <code>webui/dist</code> tidak ditemukan. Jalankan langkah berikut
satu kali sebelum menjalankan aplikasi:</p>
<pre><code>cd webui
npm install
npm run build</code></pre>
<p>Setelah selesai, muat ulang halaman ini.</p>
</div></body></html>"""


def _resolve_dist_dir() -> Path:
    """Lokasi hasil build antarmuka web (dev maupun setelah dikemas)."""
    return get_app_root() / "webui" / "dist"


# Keterangan pintasan dalam Bahasa Indonesia, dipetakan dari nama pintasan.
# Dipakai saat menampilkan, sehingga config lama yang masih berbahasa Mandarin
# (dari bawaan py-xiaozhi) tetap tampil dalam Bahasa Indonesia.
_KETERANGAN_PINTASAN = {
    "MANUAL_PRESS": "Tahan untuk bicara",
    "AUTO_TOGGLE": "Percakapan otomatis",
    "ABORT": "Hentikan percakapan",
    "MODE_TOGGLE": "Ganti mode",
    "WINDOW_TOGGLE": "Tampilkan/sembunyikan jendela",
}


def _ringkas_pintasan(cfg) -> list[dict]:
    """Ringkas pintasan papan tik dari config untuk ditampilkan di pengaturan.

    py-xiaozhi menyimpan tiap pintasan sebagai {modifier, key, description}.
    Keterangannya dipetakan ke Bahasa Indonesia lewat ``nama`` agar config lama
    (berbahasa Mandarin) tidak menampilkan teks Mandarin ke pengguna.
    """
    hasil: list[dict] = []
    try:
        blok = cfg.get_config("SHORTCUTS", {}) or {}
        for nama, nilai in blok.items():
            if nama == "ENABLED" or not isinstance(nilai, dict):
                continue
            mod = str(nilai.get("modifier", "") or "").strip()
            tombol = str(nilai.get("key", "") or "").strip()
            if not tombol:
                continue
            keterangan = _KETERANGAN_PINTASAN.get(nama)
            if not keterangan:
                asli = str(nilai.get("description", "") or "")
                # Buang keterangan beraksara Han agar tidak tampil ke pengguna.
                keterangan = (
                    nama
                    if any("\u4e00" <= ch <= "\u9fff" for ch in asli)
                    else (asli or nama)
                )
            hasil.append(
                {
                    "nama": nama,
                    "modifier": mod,
                    "key": tombol,
                    "keterangan": keterangan,
                }
            )
    except Exception as e:
        logger.debug(f"Gagal membaca pintasan: {e}")
    return hasil


def _daftar_mcp_mati(cfg) -> list[str]:
    """Daftar nama tool MCP yang dimatikan (MCP_TOOLS.DISABLED)."""
    try:
        from src.mcp.tool_catalog import normalize_disabled

        return normalize_disabled(cfg.get_config("MCP_TOOLS.DISABLED", []) or [])
    except Exception as e:
        logger.debug(f"Gagal membaca daftar MCP: {e}")
        return []


def _daftar_kata_bangun(cfg) -> list[str]:
    """Label kata bangun yang benar-benar aktif (dibaca dari berkas kata kunci).

    Mesin pengenal suara (sherpa-onnx KWS) membaca daftar kata dari
    ``models/<bahasa>/keywords.txt`` yang disalin ke direktori data pengguna -
    BUKAN dari ``WAKE_WORD_OPTIONS.WAKE_WORD``. Karena itu antarmuka harus
    menampilkan isi berkas itu, supaya pengguna tahu kata apa saja yang
    dikenali, bukan menebak.
    """
    try:
        from src.utils.resource_finder import get_user_keywords_path

        lang = cfg.get_config("WAKE_WORD_OPTIONS.WAKE_WORD_LANG", "en") or "en"
        jalur = get_user_keywords_path(lang)
        if not jalur or not jalur.is_file():
            return []
        hasil: list[str] = []
        for baris in jalur.read_text(encoding="utf-8").splitlines():
            baris = baris.strip()
            if not baris or baris.startswith("#"):
                continue
            pos = baris.rfind("@")
            if pos < 0:
                continue
            label = baris[pos + 1 :].strip()
            if label and label not in hasil:
                hasil.append(label)
        return hasil
    except Exception as e:
        logger.debug(f"Gagal membaca daftar kata bangun: {e}")
        return []


def _daftar_kamera() -> list[dict]:
    """Pembungkus tipis agar mudah diganti saat pengujian."""
    from src.mcp.tools.camera.diagnostik import daftar_kamera

    return daftar_kamera()


# --- Pesan aktivasi -------------------------------------------------------
#
# Mesin aktivasi (``src/activation/service.py``) berasal dari py-xiaozhi dan
# mengirim pesan dalam Bahasa Mandarin. Pesan itu dipakai bersama jalur QML,
# jadi berkas aslinya tidak diubah - penerjemahannya dilakukan di sini, di
# perbatasan antarmuka web, supaya SELA tetap berbahasa Indonesia saja.
_TERJEMAHAN_AKTIVASI = {
    "v1协议初始化完成": "Inisialisasi protokol v1 selesai",
    "初始化失败": "Inisialisasi gagal",
    "设备需要激活": "Perangkat perlu diaktifkan",
    "设备已激活": "Perangkat sudah aktif",
    "已自动修复激活状态": "Status aktivasi diperbaiki otomatis",
    "服务器取消授权，需要重新激活": "Server mencabut izin; perlu aktivasi ulang",
    "保持本地激活状态": "Status aktivasi lokal dipertahankan",
}

# Rentang aksara Han yang lazim; dipakai hanya untuk mendeteksi pesan yang
# belum diterjemahkan, bukan untuk menampilkannya.
_AKSARA_HAN = re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf]")


def _pesan_aktivasi(pesan: str, hasil: dict) -> str:
    """Terjemahkan pesan aktivasi ke Bahasa Indonesia.

    Bila pesannya belum dikenal, jangan tampilkan aksara Han ke pengguna -
    susun kalimat Indonesia dari penanda status yang tersedia.
    """
    teks = (pesan or "").strip()
    if not teks:
        return ""
    if teks in _TERJEMAHAN_AKTIVASI:
        return _TERJEMAHAN_AKTIVASI[teks]
    if not _AKSARA_HAN.search(teks):
        return teks

    if hasil.get("need_activation_ui"):
        return "Perangkat perlu diaktifkan"
    if hasil.get("local_activated") and hasil.get("server_activated"):
        return "Perangkat sudah aktif"
    if hasil.get("local_activated"):
        return "Status aktivasi lokal dipertahankan"
    return "Status aktivasi belum pasti"


class _PengukurLevel:
    """Penampung level audio dari aliran mikrofon aplikasi.

    Dipasang sebagai pendengar pada AudioCodec, mengumpulkan blok audio yang
    SUDAH mengalir (tidak membuka perangkat baru), lalu menghitung RMS dan
    puncaknya.
    """

    def __init__(self) -> None:
        self._rms: list[float] = []
        self._puncak: list[float] = []

    def on_audio_data(self, audio_data) -> None:
        try:
            import numpy as np

            data = np.asarray(audio_data, dtype=np.float32).reshape(-1)
            if data.size == 0:
                return
            self._rms.append(float(np.sqrt(np.mean(data * data))))
            self._puncak.append(float(np.max(np.abs(data))))
        except Exception:
            pass

    @property
    def jumlah(self) -> int:
        return len(self._rms)

    def rms(self) -> float:
        if not self._rms:
            return 0.0
        # Pakai nilai tertinggi: pengguna mungkin baru bicara di akhir jendela.
        return max(self._rms)

    def puncak(self) -> float:
        return max(self._puncak) if self._puncak else 0.0


class SelaWebServer:
    """Pembungkus aiohttp untuk antarmuka web SELA."""

    def __init__(
        self,
        bridge: SelaBridge,
        host: str = "127.0.0.1",
        port: int = 8765,
        on_config_changed: Optional[Any] = None,
        manager: Optional[Any] = None,
    ):
        self._bridge = bridge
        # Dipakai uji mikrofon untuk membaca level dari aliran audio aplikasi.
        self._manager = manager
        self._host = host
        self._port = port
        self._on_config_changed = on_config_changed
        self._runner: Optional[web.AppRunner] = None
        self._site: Optional[web.TCPSite] = None
        self._app: Optional[web.Application] = None
        self._dist = _resolve_dist_dir()

    @property
    def port(self) -> int:
        return self._port

    @property
    def host(self) -> str:
        return self._host

    @property
    def dist_dir(self) -> Path:
        return self._dist

    @property
    def url(self) -> str:
        return f"http://{self._host}:{self._port}/"

    # ------------------------------------------------------------------
    def build_app(self) -> web.Application:
        @web.middleware
        async def _referrer_policy_middleware(
            request: web.Request, handler
        ) -> web.StreamResponse:
            resp = await handler(request)
            if isinstance(resp, web.StreamResponse) and not isinstance(
                resp, web.WebSocketResponse
            ) and not resp.prepared:
                resp.headers.setdefault(
                    "Referrer-Policy", "strict-origin-when-cross-origin"
                )
            return resp

        app = web.Application(middlewares=[_referrer_policy_middleware])
        app.router.add_get("/ws", self._ws_handler)
        app.router.add_get("/api/status", self._status_handler)
        app.router.add_get("/api/config", self._config_get_handler)
        app.router.add_post("/api/config", self._config_post_handler)
        app.router.add_post("/api/admin/verifikasi", self._admin_verifikasi_handler)
        app.router.add_get("/api/log", self._log_handler)
        app.router.add_get("/api/devices", self._devices_handler)
        app.router.add_get("/api/audio/uji-mikrofon", self._uji_mikrofon_handler)
        app.router.add_route("*", "/api/camera", self._camera_handler)
        app.router.add_route("*", "/api/mcp/tools", self._mcp_tools_handler)
        app.router.add_get("/api/perangkat", self._perangkat_handler)
        app.router.add_post("/api/perangkat/periksa", self._periksa_perangkat_handler)
        app.router.add_post(
            "/api/perangkat/identitas-baru", self._identitas_baru_handler
        )
        app.router.add_post("/api/buka-tautan", self._buka_tautan_handler)
        app.router.add_get("/", self._index_handler)
        # Aset statis (JS/CSS/model 3D).
        if self._dist.is_dir():
            app.router.add_static("/", self._dist, show_index=False)
        else:
            logger.warning(
                f"SelaWebServer: {self._dist} tidak ada - jalankan 'npm run build' di webui/"
            )
        app.router.add_get("/{tail:.*}", self._spa_fallback)
        self._app = app
        return app

    async def start(self) -> None:
        app = self.build_app()
        self._runner = web.AppRunner(app, access_log=None)
        await self._runner.setup()
        self._site = web.TCPSite(self._runner, self._host, self._port)
        await self._site.start()

        # Bila port diminta 0, sistem operasi memilih port bebas. Ambil port
        # NYATA dari soket agar self.url tidak menghasilkan "http://...:0/"
        # yang tidak bisa dibuka peramban.
        try:
            soket = self._site._server.sockets[0]  # type: ignore[union-attr]
            port_nyata = int(soket.getsockname()[1])
            if port_nyata and port_nyata != self._port:
                logger.info(f"SelaWebServer: port {self._port} -> {port_nyata}")
                self._port = port_nyata
        except Exception as e:
            logger.debug(f"SelaWebServer: tidak bisa membaca port nyata: {e}")

        logger.info(f"SelaWebServer: aktif di {self.url}")

    async def stop(self) -> None:
        try:
            if self._runner:
                await self._runner.cleanup()
        except Exception as e:
            logger.debug(f"SelaWebServer: penutupan dilewati: {e}")
        finally:
            self._runner = None
            self._site = None
            logger.info("SelaWebServer: dihentikan")

    # ------------------------------------------------------------------
    # Handler
    # ------------------------------------------------------------------
    async def _index_handler(self, request: web.Request) -> web.StreamResponse:
        index = self._dist / "index.html"
        if index.is_file():
            return web.FileResponse(index)
        return web.Response(text=_FALLBACK_HTML, content_type="text/html")

    async def _spa_fallback(self, request: web.Request) -> web.StreamResponse:
        """Rute tak dikenal -> index.html (aplikasi satu halaman)."""
        rel = request.match_info.get("tail", "")
        candidate = (self._dist / rel).resolve() if rel else None
        # Cegah path traversal keluar dari dist.
        if candidate and self._dist.is_dir():
            try:
                candidate.relative_to(self._dist.resolve())
                if candidate.is_file():
                    return web.FileResponse(candidate)
            except ValueError:
                pass
        return await self._index_handler(request)

    async def _status_handler(self, request: web.Request) -> web.StreamResponse:
        return web.json_response(
            {
                "app": "SELA AI",
                "ui": "web",
                "clients": self._bridge.client_count,
                "dist_ok": self._dist.is_dir(),
            }
        )

    # --- Setelan (membaca & menulis config py-xiaozhi yang sesungguhnya) ---

    # Pemetaan kunci ramah-UI -> jalur config asli.
    _PETA_SETELAN = {
        "wakeWord": "WAKE_WORD_OPTIONS.USE_WAKE_WORD",
        "aec": "AEC_OPTIONS.ENABLED",
        "autoConversation": "SYSTEM_OPTIONS.AUTO_CONVERSATION",
        "inputDevice": "AUDIO_DEVICES.input_device_name",
        "outputDevice": "AUDIO_DEVICES.output_device_name",
        "wakeWordText": "WAKE_WORD_OPTIONS.WAKE_WORD",
        "wakeWordThreshold": "WAKE_WORD_OPTIONS.KEYWORDS_THRESHOLD",
        "serverUrl": "SYSTEM_OPTIONS.NETWORK.WEBSOCKET_URL",
        # Kamera (setara CameraTab di py-xiaozhi)
        "cameraIndex": "CAMERA.camera_index",
        "cameraBackend": "CAMERA.backend",
        # Pintasan papan tik (setara ShortcutsTab)
        "shortcutsEnabled": "SHORTCUTS.ENABLED",
        # MCP per-tool: daftar tool yang DIMATIKAN (setara McpToolsTab)
        "mcpDisabled": "MCP_TOOLS.DISABLED",
    }

    async def _config_get_handler(self, request: web.Request) -> web.StreamResponse:
        try:
            from src.constants.system import SystemConstants
            from src.utils.config_manager import get_config

            cfg = get_config()
            data = {
                "wakeWord": bool(cfg.get_config("WAKE_WORD_OPTIONS.USE_WAKE_WORD", False)),
                "wakeWordText": cfg.get_config("WAKE_WORD_OPTIONS.WAKE_WORD", "") or "",
                "wakeWordThreshold": float(
                    cfg.get_config("WAKE_WORD_OPTIONS.KEYWORDS_THRESHOLD", 0.2) or 0.2
                ),
                "aec": bool(cfg.get_config("AEC_OPTIONS.ENABLED", False)),
                "autoConversation": bool(
                    cfg.get_config("SYSTEM_OPTIONS.AUTO_CONVERSATION", True)
                ),
                "inputDevice": cfg.get_config("AUDIO_DEVICES.input_device_name", "") or "",
                "outputDevice": cfg.get_config("AUDIO_DEVICES.output_device_name", "") or "",
                "inputDeviceMode": cfg.get_config("AUDIO_DEVICES.input_device_mode", "system_default") or "system_default",
                "outputDeviceMode": cfg.get_config("AUDIO_DEVICES.output_device_mode", "system_default") or "system_default",
                "activeInputDevice": getattr(getattr(getattr(self._manager, "_codec", None), "device_config", None), "input_device_name", "") or "",
                "activeOutputDevice": getattr(getattr(getattr(self._manager, "_codec", None), "device_config", None), "output_device_name", "") or "",
                "serverUrl": cfg.get_config("SYSTEM_OPTIONS.NETWORK.WEBSOCKET_URL", "") or "",
                "connected": bool(
                    cfg.get_config("SYSTEM_OPTIONS.NETWORK.WEBSOCKET_ACCESS_TOKEN", None)
                ),
                "version": SystemConstants.APP_VERSION,
                "appName": SystemConstants.APP_DISPLAY_NAME,
                # Batas panjang teks yang boleh diketik di antarmuka.
                "maxTextLength": MAKS_PANJANG_TEKS,
                # --- Kamera ---
                "cameraIndex": int(cfg.get_config("CAMERA.camera_index", 0) or 0),
                "cameraBackend": cfg.get_config("CAMERA.backend", "auto") or "auto",
                "cameraDevice": cfg.get_config("CAMERA.device", "") or "",
                # --- Pintasan papan tik ---
                "shortcutsEnabled": bool(cfg.get_config("SHORTCUTS.ENABLED", True)),
                "shortcuts": _ringkas_pintasan(cfg),
                # --- MCP per-tool ---
                "mcpDisabled": _daftar_mcp_mati(cfg),
                # Kata bangun yang BENAR-BENAR aktif (dibaca dari berkas kata
                # kunci, bukan dari setelan). Dulu antarmuka menampilkan
                # pemilih kata bangun yang menulis WAKE_WORD_OPTIONS.WAKE_WORD,
                # padahal kunci itu tidak dibaca oleh mesin pengenal suara -
                # jadi pemilihnya tidak pernah berpengaruh. Lebih baik
                # menampilkan daftar yang sesungguhnya.
                "wakeWords": _daftar_kata_bangun(cfg),
            }
            return web.json_response({"ok": True, "config": data})
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal membaca config: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    # --- Perangkat & aktivasi ---------------------------------------------
    #
    # Pengguna baru sering bertanya: "kenapa aplikasi langsung bisa memakai AI,
    # padahal py-xiaozhi meminta kode untuk masuk ke xiaozhi.me?" Jawabannya
    # bergantung pada status aktivasi perangkat. Bagian ini membuat status itu
    # TERLIHAT, bukan tersembunyi di dalam log, dan menyediakan jalan ke konsol
    # xiaozhi.me supaya pengguna bisa mengatur agent-nya.

    async def _perangkat_handler(self, request: web.Request) -> web.StreamResponse:
        """Identitas perangkat + status aktivasi (tanpa panggilan jaringan)."""
        try:
            from src.activation.identity import DeviceIdentity
            from src.utils.config_manager import get_config

            cfg = get_config()
            identitas = DeviceIdentity()
            identitas.init_paths()
            data = identitas.load_efuse_data()

            otoritas = (
                cfg.get_config("SYSTEM_OPTIONS.NETWORK.AUTHORIZATION_URL", "") or ""
            ).rstrip("/")
            return web.json_response(
                {
                    "ok": True,
                    "serialNumber": data.get("serial_number") or "",
                    "deviceId": data.get("mac_address") or "",
                    "activated": bool(data.get("activation_status", False)),
                    "activationVersion": cfg.get_config(
                        "SYSTEM_OPTIONS.NETWORK.ACTIVATION_VERSION", "v1"
                    ),
                    "authorizationUrl": otoritas,
                    "consoleUrl": f"{otoritas}/console/agents" if otoritas else "",
                    "serverUrl": cfg.get_config(
                        "SYSTEM_OPTIONS.NETWORK.WEBSOCKET_URL", ""
                    )
                    or "",
                    # Alasan identitas dianggap tidak sah ("" = wajar). Dipakai
                    # antarmuka untuk menjelaskan kenapa kode aktivasi tidak
                    # muncul, bukan sekadar menampilkan "sudah aktif".
                    "identityWarning": identitas.identitas_mencurigakan(),
                }
            )
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal membaca data perangkat: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    async def _identitas_baru_handler(self, request: web.Request) -> web.StreamResponse:
        """Buat identitas perangkat baru supaya kode aktivasi muncul.

        Dipakai ketika identitas tersimpan tidak sah - mis. MAC adaptor virtual
        yang nilainya sama di semua komputer, sehingga server xiaozhi menjawab
        "perangkat sudah terdaftar" dan tidak pernah mengirim kode. Setelah
        identitas lama disisihkan (TIDAK dihapus), server melihat perangkat
        yang benar-benar baru dan mengirim kode aktivasi.

        Setelah ini perangkat HARUS didaftarkan ulang di xiaozhi.me. Itu memang
        tujuannya: pengguna ingin mengikat perangkat ke akunnya sendiri.
        """
        try:
            from src.activation import ActivationService
            from src.activation.identity import DeviceIdentity

            identitas = DeviceIdentity()
            cadangan = identitas.reset_identity()

            layanan = await ActivationService.create()
            hasil = await layanan.initialize()
            data = layanan.get_activation_data() or {}
            kode = str(data.get("code") or "")

            # Setelah identitas dibuat ulang, perangkat memang belum aktif.
            return web.json_response(
                {
                    "ok": True,
                    "backup": cadangan.name if cadangan else "",
                    "deviceId": identitas.get_mac_address() or "",
                    "serialNumber": identitas.get_serial_number() or "",
                    "needActivation": bool(hasil.get("need_activation_ui", False)),
                    "message": _pesan_aktivasi(hasil.get("message"), hasil),
                    "error": str(hasil.get("error") or ""),
                    "code": kode,
                }
            )
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal membuat identitas baru: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    async def _periksa_perangkat_handler(self, request: web.Request) -> web.StreamResponse:
        """Periksa ulang status aktivasi ke server xiaozhi.

        Bila server memang belum mengenal perangkat ini, jawabannya memuat kode
        aktivasi - dan kode itu dikembalikan apa adanya supaya bisa ditampilkan
        di antarmuka. Bila perangkat sudah terdaftar, server tidak mengirim
        kode; itu bukan kesalahan.
        """
        try:
            from src.activation import ActivationService

            layanan = await ActivationService.create()
            hasil = await layanan.initialize()
            data = layanan.get_activation_data() or {}
            kode = str(data.get("code") or "")
            return web.json_response(
                {
                    "ok": bool(hasil.get("success", False)),
                    "needActivation": bool(hasil.get("need_activation_ui", False)),
                    "localActivated": bool(hasil.get("local_activated", False)),
                    "serverActivated": bool(hasil.get("server_activated", False)),
                    "message": _pesan_aktivasi(hasil.get("message"), hasil),
                    "error": str(hasil.get("error") or ""),
                    "code": kode,
                }
            )
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal memeriksa aktivasi: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    async def _buka_tautan_handler(self, request: web.Request) -> web.StreamResponse:
        """Buka tautan di peramban bawaan sistem.

        Hanya alamat http/https yang diizinkan, dan hanya ke host yang memang
        dipakai aplikasi ini (server xiaozhi + konsolnya). Tanpa batas itu,
        halaman apa pun yang terbuka di antarmuka bisa meminta aplikasi
        membuka tautan sembarangan di komputer pengguna.
        """
        try:
            isi = await request.json()
        except Exception:
            isi = {}
        url = str((isi or {}).get("url") or "").strip()
        if not url:
            return web.json_response({"ok": False, "error": "url kosong"}, status=400)

        try:
            from urllib.parse import urlparse

            bagian = urlparse(url)
        except Exception:
            bagian = None
        if not bagian or bagian.scheme not in ("http", "https") or not bagian.hostname:
            return web.json_response({"ok": False, "error": "url tidak sah"}, status=400)

        host = bagian.hostname.lower()
        if not any(host == h or host.endswith("." + h) for h in self._HOST_TAUTAN):
            logger.warning(f"SelaWebServer: tautan ke host {host} ditolak")
            return web.json_response(
                {"ok": False, "error": "host tidak diizinkan"}, status=403
            )

        try:
            from src.ui.web.launcher import _buka_peramban_bawaan

            berhasil = await asyncio.to_thread(_buka_peramban_bawaan, url)
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal membuka tautan: {e}")
            berhasil = False
        return web.json_response({"ok": bool(berhasil), "url": url})

    # Host yang boleh dibuka aplikasi di peramban bawaan sistem.
    _HOST_TAUTAN = ("xiaozhi.me", "tenclass.net")

    async def _camera_handler(self, request: web.Request) -> web.StreamResponse:
        """Daftar kamera + uji kamera (setara CameraTab py-xiaozhi).

        GET  -> daftar kamera yang terdeteksi beserta pilihan sekarang.
        POST -> uji kamera: buka, ambil satu bingkai, laporkan hasilnya.
        """
        if request.method == "POST":
            try:
                from src.mcp.tools.camera.diagnostik import uji_kamera

                hasil = await asyncio.to_thread(uji_kamera)
                return web.json_response(hasil)
            except Exception as e:
                logger.warning(f"Uji kamera gagal: {e}")
                return web.json_response(
                    {"ok": False, "error": f"Uji kamera gagal: {e}"}, status=500
                )

        try:
            from src.utils.config_manager import get_config

            cfg = get_config()
            kamera = await asyncio.to_thread(_daftar_kamera)
            return web.json_response(
                {
                    "ok": True,
                    "cameras": kamera,
                    "selected": int(cfg.get_config("CAMERA.camera_index", 0) or 0),
                    "backend": cfg.get_config("CAMERA.backend", "auto") or "auto",
                }
            )
        except Exception as e:
            logger.warning(f"Gagal membaca daftar kamera: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    async def _mcp_tools_handler(self, request: web.Request) -> web.StreamResponse:
        """Katalog tool MCP + sakelar aktif/nonaktif per tool.

        GET  -> katalog tool (dikelompokkan) beserta daftar tool yang dimatikan.
        POST -> simpan daftar tool yang dimatikan ke MCP_TOOLS.DISABLED.
        """
        try:
            from src.mcp.tool_catalog import (
                builtin_catalog_rows,
                discover_plugin_catalog_rows,
            )
            from src.utils.config_manager import get_config

            cfg = get_config()

            if request.method == "POST":
                try:
                    payload = await request.json()
                except Exception:
                    return web.json_response(
                        {"ok": False, "error": "JSON tidak valid"}, status=400
                    )
                mati = payload.get("disabled") if isinstance(payload, dict) else None
                if not isinstance(mati, list):
                    return web.json_response(
                        {"ok": False, "error": "Field 'disabled' harus berupa daftar"},
                        status=400,
                    )
                from src.mcp.tool_catalog import normalize_disabled

                bersih = normalize_disabled(mati)
                cfg.update_config("MCP_TOOLS.DISABLED", bersih)
                logger.info(f"Setelan MCP diperbarui: {len(bersih)} tool dimatikan")
                # Beri tahu mesin AI agar sesi disambung ulang dengan daftar baru.
                if self._on_config_changed:
                    await self._on_config_changed()
                return web.json_response({"ok": True, "disabled": bersih})

            katalog = builtin_catalog_rows()
            try:
                katalog += discover_plugin_catalog_rows()
            except Exception as e:
                logger.debug(f"Katalog plugin dilewati: {e}")

            return web.json_response(
                {
                    "ok": True,
                    "tools": katalog,
                    "disabled": _daftar_mcp_mati(cfg),
                }
            )
        except Exception as e:
            logger.warning(f"Gagal membaca katalog MCP: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)


    # Kata sandi admin untuk membuka halaman pengaturan. Nilainya sengaja
    # TIDAK ditanam di kode antarmuka (JavaScript bisa dibaca siapa pun),
    # melainkan diperiksa di sini.
    _SANDI_ADMIN = "cirebon250904"

    async def _admin_verifikasi_handler(self, request: web.Request) -> web.StreamResponse:
        """Periksa kata sandi admin untuk membuka pengaturan."""
        try:
            payload = await request.json()
        except Exception:
            return web.json_response(
                {"ok": False, "error": "Permintaan tidak valid"}, status=400
            )
        p = payload or {}
        sandi = str(p.get("sandi") or p.get("password") or "")
        if sandi == self._SANDI_ADMIN:
            return web.json_response({"ok": True})
        logger.info("SelaWebServer: percobaan buka pengaturan dengan sandi salah")
        return web.json_response(
            {"ok": False, "error": "Kata sandi salah. Coba lagi."}, status=403
        )

    async def _log_handler(self, request: web.Request) -> web.StreamResponse:
        """Kembalikan sejumlah baris terakhir log aplikasi.

        Dipakai halaman pengaturan untuk menampilkan log waktu nyata, supaya
        pengguna bisa melihat sendiri penyebab masalah tanpa membuka berkas
        log secara manual.
        """
        try:
            jumlah = int(request.query.get("baris", "200"))
        except Exception:
            jumlah = 200
        jumlah = max(20, min(1000, jumlah))

        jalur = None
        try:
            from src.utils.resource_finder import get_user_data_dir

            kandidat = get_user_data_dir() / "logs" / "app.log"
            if kandidat.is_file():
                jalur = kandidat
        except Exception:
            jalur = None

        if jalur is None:
            # Cadangan: lokasi standar aplikasi di Windows.
            import pathlib as _pl

            kandidat = _pl.Path.home() / "AppData/Local/sela-ai/sela-ai/logs/app.log"
            jalur = kandidat if kandidat.is_file() else None

        if jalur is None:
            return web.json_response(
                {"ok": False, "error": "Berkas log tidak ditemukan.", "lines": []}
            )

        try:
            import collections

            with open(jalur, "r", encoding="utf-8", errors="replace") as f:
                baris = list(collections.deque(f, maxlen=jumlah))
            return web.json_response(
                {
                    "ok": True,
                    "path": str(jalur),
                    "lines": [b.rstrip("\n") for b in baris],
                }
            )
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal membaca log: {e}")
            return web.json_response(
                {"ok": False, "error": str(e), "lines": []}, status=500
            )

    async def _config_post_handler(self, request: web.Request) -> web.StreamResponse:
        try:
            payload = await request.json()
        except Exception:
            return web.json_response({"ok": False, "error": "JSON tidak valid"}, status=400)

        updates = payload.get("updates") if isinstance(payload, dict) else None
        if not isinstance(updates, dict):
            return web.json_response({"ok": False, "error": "Field 'updates' wajib"}, status=400)

        try:
            from src.utils.config_manager import get_config

            cfg = get_config()
            diterapkan = []
            for kunci, nilai in updates.items():
                path = self._PETA_SETELAN.get(kunci)
                if not path:
                    continue
                nilai_simpan = nilai
                if kunci in ("inputDevice", "outputDevice"):
                    teks = str(nilai or "").strip()
                    for akhiran in (" (默认)", " (Bawaan Sistem)", " (Bawaan)", " (Default)"):
                        if teks.endswith(akhiran):
                            teks = teks[: -len(akhiran)].strip()
                    nilai_simpan = teks
                    kunci_mode = (
                        "AUDIO_DEVICES.input_device_mode"
                        if kunci == "inputDevice"
                        else "AUDIO_DEVICES.output_device_mode"
                    )
                    cfg.update_config(kunci_mode, "manual" if teks else "system_default")
                cfg.update_config(path, nilai_simpan)
                diterapkan.append(kunci)

            # Beri tahu mesin AI agar perangkat audio dimuat ulang.
            if diterapkan and self._on_config_changed:
                await self._on_config_changed()
            return web.json_response({"ok": True, "applied": diterapkan})
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal menulis config: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    async def _uji_mikrofon_handler(self, request: web.Request) -> web.StreamResponse:
        """Ukur level mikrofon dari aliran audio yang SEDANG dipakai aplikasi.

        Penting: pengukuran memakai aliran milik aplikasi, bukan membuka
        perangkat baru. Di Linux/ALSA perangkat hanya boleh dibuka satu proses;
        membuka stream kedua menghasilkan SENYAP, sehingga uji sebelumnya
        selalu melaporkan RMS 0 walaupun mikrofon sebenarnya sehat.

        Berguna saat pengguna melaporkan "mikrofon tertekan tetapi suara saya
        tidak menjadi teks": bila level mendekati nol, masalahnya di perangkat
        atau izin mikrofon - bukan di mesin AI.
        """
        try:
            detik = float(request.query.get("detik", "3"))
        except Exception:
            detik = 3.0
        detik = max(1.0, min(8.0, detik))

        codec = getattr(self._manager, "_codec", None) if self._manager else None
        if codec is None:
            return web.json_response(
                {
                    "ok": False,
                    "error": (
                        "Aliran audio belum siap. Tunggu beberapa detik setelah "
                        "aplikasi terbuka lalu coba lagi."
                    ),
                }
            )

        try:
            import numpy as np

            kelas = _PengukurLevel()
            codec.add_audio_listener(kelas)
            try:
                await asyncio.sleep(detik)
            finally:
                try:
                    codec.remove_audio_listener(kelas)
                except Exception:
                    pass

            if kelas.jumlah == 0:
                return web.json_response(
                    {
                        "ok": False,
                        "error": (
                            "Tidak ada data audio masuk. Mikrofon mungkin tidak "
                            "aktif, diredam, atau dipakai proses lain."
                        ),
                    }
                )

            rms = kelas.rms()
            puncak = kelas.puncak()

            if rms < 0.001:
                nilai = "hening"
                saran = (
                    "Mikrofon hampir tidak menangkap suara. Periksa: "
                    "(1) mikrofon tidak diredam - jalankan 'alsamixer', tekan F4 "
                    "lalu M bila muncul 'MM'; "
                    "(2) volume rekam dinaikkan; "
                    "(3) perangkat masukan yang dipilih sudah benar; "
                    "(4) pengguna tergabung di grup 'audio'. "
                    "Uji cepat: arecord -d 3 -f S16_LE -r 16000 tes.wav && aplay tes.wav"
                )
            elif rms < 0.01:
                nilai = "pelan"
                saran = (
                    "Suara tertangkap tetapi lemah. Naikkan volume rekam "
                    "(alsamixer) atau dekatkan mikrofon."
                )
            else:
                nilai = "baik"
                saran = "Mikrofon menangkap suara dengan baik."

            logger.info(
                f"Uji mikrofon: rms={rms:.4f} puncak={puncak:.4f} "
                f"({kelas.jumlah} blok, {nilai})"
            )
            return web.json_response(
                {
                    "ok": True,
                    "rms": round(rms, 5),
                    "puncak": round(puncak, 5),
                    "detik": detik,
                    "blok": kelas.jumlah,
                    "nilai": nilai,
                    "saran": saran,
                }
            )
        except Exception as e:
            logger.warning(f"Uji mikrofon gagal: {e}")
            return web.json_response(
                {"ok": False, "error": f"Uji mikrofon gagal: {e}"}, status=500
            )

    async def _devices_handler(self, request: web.Request) -> web.StreamResponse:
        try:
            from src.utils.audio_utils import list_audio_devices

            segarkan = request.query.get("refresh") in ("1", "true", "yes")
            bus = getattr(self._manager, "_bus", None) if self._manager else None
            if segarkan and bus is not None:
                from src.core.event_bus import Events

                loop = asyncio.get_running_loop()
                fut = loop.create_future()
                await bus.emit(Events.AUDIO_DEVICES_REFRESH_REQUEST, fut)
                devices = await asyncio.wait_for(fut, timeout=6.0)
            else:
                devices = await asyncio.to_thread(
                    list_audio_devices, include_virtual=True
                )
            return web.json_response({"ok": True, "devices": devices})
        except Exception as e:
            logger.warning(f"SelaWebServer: gagal membaca perangkat audio: {e}")
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    async def _ws_handler(self, request: web.Request) -> web.StreamResponse:
        ws = web.WebSocketResponse(heartbeat=30, max_msg_size=4 * 1024 * 1024)
        await ws.prepare(request)
        await self._bridge.add_client(ws)
        try:
            async for msg in ws:
                if msg.type == WSMsgType.TEXT:
                    try:
                        payload = json.loads(msg.data)
                    except (ValueError, TypeError):
                        continue
                    if isinstance(payload, dict):
                        await self._bridge.handle_command(payload)
                elif msg.type == WSMsgType.ERROR:
                    logger.debug(f"SelaWebServer: galat WebSocket: {ws.exception()}")
        finally:
            await self._bridge.remove_client(ws)
        return ws

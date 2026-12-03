# Riwayat Perubahan SELA AI

Semua perubahan penting pada SELA AI dicatat di berkas ini.

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/),
dan penomoran versi mengikuti [Semantic Versioning](https://semver.org/lang/id/).

Catatan rilis di GitHub diambil dari bagian versi yang sesuai di berkas ini
(lihat `.github/workflows/release.yml`).

---

## [1.0.0] - 2026-12-03

**Rilis dasar baru SELA AI V1.0 untuk Universitas Catur Insan Cendekia (UCIC):
antarmuka 3D modern anti-slop (Desktop & Kios Potret), avatar bawaan terbaru
`sela_v2.glb`, koneksi server tahan lama tanpa putus mendadak, perutean audio
otomatis ke speaker eksternal / TV HDMI / Bluetooth, dan stabilitas lintas platform.**

### Ditambahkan

- **Pelacakan perangkat audio default sistem secara langsung**
  (`src/utils/audio_utils.py`, `src/plugins/audio.py`, `src/utils/audio_device.py`):
  memantau perubahan endpoint audio default OS (Windows CoreAudio `ctypes`, Linux
  PipeWire/PulseAudio `pactl`, macOS CoreAudio) tanpa mengganggu PortAudio, lalu
  memuat ulang stream audio otomatis saat speaker eksternal, headset Bluetooth,
  atau TV HDMI dicolokkan atau dipilih sebagai default.
- **Pilihan `Ikuti Default Sistem (Otomatis)` dan tombol `Segarkan`** di
  Pengaturan -> Suara & Mikrofon, beserta tampilan nama perangkat aktif saat ini.
- **Pipeline lipsync 5-vokal formant (`a`, `i`, `u`, `e`, `o`)** di `SelaBridge`
  dan `Avatar3D.jsx` dengan pelarasan laju sampel perangkat nyata dan pencahayaan
  studio 3D 100% offline (`<Lightformer>` `<Environment>`).
- **Dukungan screenshot Wayland** (`grim`, `spectacle`, `xfce4-screenshooter`) pada
  alat MCP tangkapan layar Linux.
- **Uji regresi baru:** `tests/test_audio_routing_fixes.py`,
  `tests/test_cross_platform_fixes.py`, dan perluasan `tests/test_sambung_ulang.py`.

### Diperbaiki

- **Koneksi server AI anti putus saat diam / jaringan tidak stabil:**
  - Exponential backoff dengan jitter dan fase pemulihan latar lambat permanen
    (`continuous=True`) di `Protocol` + `ProtocolManager`.
  - WebSocket keepalive (`ping_interval=15`, `ping_timeout=15`), pembersihan soket
    lama sebelum sambung ulang, serta heartbeat `/ws` 15 detik di peramban
    (`bridge.js`) beserta pemulihan otomatis saat `online` / `visibilitychange`.
  - Penutupan kanal audio normal saat diam tetap menampilkan status **Siap**
    alih-alih menakuti pengguna dengan indikator merah palsu.
- **Audio terjebak di speaker internal laptop:**
  - Preferensi host API WASAPI pada Windows (`WASAPI > DirectSound > MME`),
    migrasi otomatis konfigurasi speaker internal lama ke `"system_default"`,
    serta fallback kontrol volume CoreAudio pure `ctypes` (`windows.py`) dan
    probing `pactl` / kontrol ALSA pada Linux (`linux.py`).
- **Stabilitas Windows / Linux / macOS & jendela desktop native:**
  - Perbaikan `--jendela-native` pada `main.py` untuk biner PyInstaller beku,
    batas ukuran jendela potret, dan penghentian bersih saat jendela ditutup.
  - Serialisasi enumerasi kamera OpenCV ke satu worker khusus (`_CAMERA_EXECUTOR`
    + COM multithreaded Windows) guna menghilangkan crash heap `0xC0000374` saat
    halaman Pengaturan dibuka berulang kali atau bersamaan.
  - Perbaikan `CFRunLoopRun` hotkey macOS dan pencegahan deadlock event loop saat
    menghentikan backend `pynput`.
- **Perombakan menyeluruh UI Desktop & Kios Potret + model 3D terbaru (`sela_v2.glb`):**
  - Desain antarmuka bebas AI slop dengan kontras teks terverifikasi WCAG di mode
    Terang dan Gelap, headroom kamera 3D studio yang lega, spectrum audio di dasar
    panggung tanpa menutupi wajah avatar, serta tata letak potret tanpa klip.
  - Perbaikan payload verifikasi Gerbang Admin (`{ sandi }`) dan kompatibilitas
    chip balasan cepat (`{ label, text }`).

### Diperbarui

- Seluruh tangkapan layar dokumentasi di `docs/tangkapan-layar/` diperbarui
  memakai model 3D terbaru (`sela_v2.glb`) dan antarmuka Bahasa Indonesia penuh.
- Dokumen `README.md` serta panduan di `docs/` diperbarui mengikuti arsitektur dan
  hasil verifikasi terbaru.

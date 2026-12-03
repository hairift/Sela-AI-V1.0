# SELA AI

**Asisten kampus berbasis suara** untuk Universitas Catur Insan Cendekia (UCIC).
Antarmuka desktop dan kios potret modern dengan avatar 3D interaktif (`sela_v2.glb`)
di atas mesin AI [py-xiaozhi](https://github.com/huangjunsen0406/py-xiaozhi)
yang dipertahankan paritas penuhnya.

> Dirancang untuk **Windows**, **Linux / Raspberry Pi 4B (RAM 2 GB)**, dan **macOS**.

## Tampilan (Model 3D Terbaru `sela_v2.glb`)

| Desktop (Terang) | Desktop (Gelap) |
| --- | --- |
| ![Tampilan desktop terang](docs/tangkapan-layar/01-desktop.png) | ![Tampilan desktop gelap](docs/tangkapan-layar/07-status-terhubung.png) |

| Potret Kios (Terang) | Percakapan & Lipsync Aktif |
| --- | --- |
| ![Tampilan potret kios](docs/tangkapan-layar/02-potret.png) | ![Percakapan aktif dan lipsync SELA](docs/tangkapan-layar/05-hasil-build-exe.png) |

| Pengaturan Sistem | Bantuan & Panduan |
| --- | --- |
| ![Halaman pengaturan](docs/tangkapan-layar/03-pengaturan.png) | ![Halaman bantuan](docs/tangkapan-layar/04-bantuan.png) |

---

## Daftar isi

1. [Fitur](#fitur)
2. [Arsitektur](#arsitektur)
3. [Menjalankan cepat](#menjalankan-cepat)
4. [Mode tampilan](#mode-tampilan)
5. [Pemeriksaan lingkungan (`--doctor`)](#pemeriksaan-lingkungan---doctor)
6. [Membangun paket instalasi (.exe / .deb / .dmg)](#membangun-paket-instalasi)
7. [Pemecahan masalah](#pemecahan-masalah)
8. [Struktur proyek](#struktur-proyek)
9. [Dokumen lain](#dokumen-lain)

---

## Fitur

| Fitur | Keterangan |
| --- | --- |
| **Antarmuka Desktop & Kios Potret** | Tata letak khusus desktop 2-kolom dan kios potret (Raspberry Pi), emblem UCIC di bilah navigasi, tema Terang/Gelap atomik berkontras tinggi WCAG >= 4.5:1 |
| **Avatar 3D `sela_v2.glb` + Lipsync** | Dua paket model 3D (`v1.1` `sela_v2.glb` bawaan dan `v1.0` `sela.glb`), 8 animasi gestur, dan lipsync 5-vokal formant (`a`, `i`, `u`, `e`, `o`) mengikuti audio nyata |
| **Percakapan Suara Otomatis (Hands-Free)** | Klik mikrofon sekali untuk rekam, otomatis kirim saat diam, dan otomatis dengar lagi setelah SELA selesai bicara; dapat dihidupkan/dimatikan lewat **Pengaturan > Suara & Mikrofon** |
| **YouTube Inline, Musik & Berita Terpisah** | Cari dan putar video YouTube langsung di gelembung chat (`cari_youtube`), putar musik nyata via `yt-dlp` + FFmpeg ke `AudioCodec`, serta berita terpisah khusus Kampus UCIC dan berita umum Indonesia (`cari_berita`) |
| **Pengetahuan 15 Portal Resmi UCIC** | Data hasil scraping dari 15 portal UCIC (akademik, S2 Magister Manajemen, katalog buku `pustaka.cic.ac.id`, SIMANTU, LPPM, jurnal, alumni, karier, SIPUTRA), tanpa nominal biaya prodi (diarahkan ke CS/PMB UCIC) |
| **Koneksi Server Stabil** | Reconnect eksponensial dengan fase pemulihan latar lambat permanen + heartbeat WebSocket agar sesi aman didiamkan lama |
| **Audio Dinamis TV HDMI / Bluetooth** | Mengikuti perangkat audio default OS (`Ikuti Default Sistem`) melalui WASAPI/PipeWire dan otomatis beralih ketika speaker eksternal / TV / Bluetooth tersambung |
| **Jendela Desktop Native** | Membuka jendela desktop `pywebview` tanpa bilah alamat peramban (`--jendela-native`); otomatis mundur ke Chromium/peramban sistem bila backend GUI tidak tersedia |
| **Kata Bangun & Suara Dua Arah** | Kata bangun `SELA`, `HaiHai`, `HelloSela` aktif langsung; kendalikan lewat tombol atau suara penuh Bahasa Indonesia |
| **Pengaturan Lengkap (Admin)** | Dilindungi Gerbang Admin untuk tema, percakapan otomatis, perangkat audio (+ tombol Segarkan), kata bangun, kamera melayang, pilihan model 3D, pintasan, alat MCP, dan perangkat |
| **Tetap Satu Mesin AI** | Seluruh kecerdasan (protokol, audio Opus/AEC, MCP, wake word) tetap 100% mengikuti kiblat `py-xiaozhi` |

---

## Arsitektur

```
┌──────────────────────────────────────────────────────────────┐
│  Jendela Native (pywebview) / Peramban                       │
│  React + Three.js + studio lighting offline · webui/         │
└───────────────▲───────────────────────────┬──────────────────┘
                │ WebSocket /ws (heartbeat) │ HTTP /api/*
                │ (status, teks, 5-vokal)   │ (config, devices)
┌───────────────┴───────────────────────────▼──────────────────┐
│  Server lokal (aiohttp)   src/ui/web/server.py               │
│  Jembatan EventBus        src/ui/web/bridge.py               │
└───────────────▲───────────────────────────┬──────────────────┘
                │ EventBus (sama seperti QML)│
┌───────────────┴───────────────────────────▼──────────────────┐
│  MESIN AI py-xiaozhi (paritas penuh)                         │
│  Protocol (WS/MQTT) · Audio (WASAPI/Opus/AEC) · MCP · Wake   │
└──────────────────────────────────────────────────────────────┘
```

Antarmuka web hanyalah **ViewPort tambahan**. Mode `gui` (QML), `cli`, `tui`,
dan `gpio` tetap ada dan berfungsi seperti semula. Detail lengkap ada di
[`docs/ARSITEKTUR.md`](docs/ARSITEKTUR.md).

---

## Menjalankan cepat

### Windows

```bat
run_windows.bat
```

### Linux / Raspberry Pi

```bash
bash run_linux.sh
```

### macOS

```bash
bash run_macos.command
```

Skrip di atas menyiapkan antarmuka web, virtual environment, dan dependensi, lalu
membuka aplikasi.

### Menjalankan manual

```bash
# 1. Bangun antarmuka web (sekali saja)
cd webui
npm install
npm run build
cd ..

# 2. Pasang dependensi Python
python -m venv .venv
.venv/bin/pip install -r requirements.txt      # Windows: .venv\Scripts\pip

# 3. Jalankan
.venv/bin/python main.py
```

Aplikasi membuka jendela native atau melayani `http://127.0.0.1:8765/`.

---

## Mode tampilan

| Perintah | Kegunaan |
| --- | --- |
| `python main.py` | Antarmuka web dalam jendela desktop native (default) |
| `python main.py --portrait` | Tata letak **potret** (kios layar sentuh 7") |
| `python main.py --kiosk` | **Layar penuh tanpa bingkai** (mode pameran) |
| `python main.py --portrait --kiosk` | Kombinasi untuk Raspberry Pi + layar potret |
| `python main.py --doctor` | Periksa lingkungan lalu keluar |
| `python main.py --mode cli` | Antarmuka terminal (hemat daya, cocok untuk SSH) |
| `python main.py --mode gui` | Antarmuka QML lama (butuh `PySide6`) |
| `python main.py --mode gpio` | Tombol fisik (khusus Linux / Raspberry Pi) |

### Membuka halaman langsung lewat URL

```
http://127.0.0.1:8765/?halaman=pengaturan
http://127.0.0.1:8765/?halaman=bantuan
```

### Variabel lingkungan penting

| Variabel | Bawaan | Keterangan |
| --- | --- | --- |
| `SELA_WEBUI_PORT` | `8765` | Port server antarmuka lokal |
| `SELA_PORTRAIT` | `0` | `1` = ukuran jendela potret |
| `SELA_KIOSK` | `0` | `1` = buka Chromium kios layar penuh |

---

## Pemeriksaan lingkungan (`--doctor`)

```bash
.venv/bin/python main.py --doctor      # Windows: .venv\Scripts\python.exe main.py --doctor
```

Memeriksa versi Python, paket wajib, hak tulis data, library Opus, AEC, perangkat
audio (input & output default), konfigurasi & akun, bundel `webui/dist`, jaringan ke
server AI, dan ketersediaan port.

---

## Membangun paket instalasi

Semua skrip membangun antarmuka web terlebih dahulu, lalu menjalankan `unifypy`
(PyInstaller + installer tiap OS):

| Platform | Perintah | Hasil |
| --- | --- | --- |
| Windows | `scripts\build_windows.bat` | `installer\sela-ai-1.0.1-x86_64.exe` |
| Linux | `bash scripts/build_linux.sh` | `installer/sela-ai_1.0.1_amd64.deb` |
| macOS | `bash scripts/build_macos.sh` | `installer/SELA AI-1.0.1.dmg` |

Prasyarat tiap platform ada di [`docs/BUILD.md`](docs/BUILD.md). Otomatisasi lima
target rilis tersedia lewat `.github/workflows/build.yml` dan
`.github/workflows/release.yml` ketika tag `v*.*.*` didorong.

---

## Pemecahan masalah

Ringkasan masalah dan perbaikan ada di [`docs/PERBAIKAN.md`](docs/PERBAIKAN.md).
Untuk audio ke TV HDMI atau speaker Bluetooth eksternal, pastikan perangkat tujuan
sudah dipilih sebagai perangkat pemutaran default OS, atau klik tombol **Segarkan**
di menu **Pengaturan -> Suara & Mikrofon** (opsi bawaan: `Ikuti Default Sistem`).

---

## Struktur proyek

```
Sela-AI-V1.0/
├── main.py                  # Titik masuk (web/gui/cli/tui/gpio, --doctor, --jendela-native)
├── build.json               # Konfigurasi paket instalasi
├── requirements.txt         # Dependensi Python
├── run_windows.bat          # Peluncur Windows
├── run_linux.sh             # Peluncur Linux / Raspberry Pi
├── run_macos.command        # Peluncur macOS
├── src/
│   ├── ui/
│   │   ├── web/             # Server aiohttp, jembatan EventBus, peluncur native
│   │   ├── gui/             # Antarmuka QML lama (tetap ada)
│   │   ├── cli/  tui/  gpio/
│   │   └── shared/          # ViewPort + factory
│   ├── audio_codecs/        # Opus + AEC + sinkronisasi lipsync
│   ├── protocols/           # WebSocket / MQTT tahan reconnect
│   ├── mcp/                 # Alat MCP (musik, kamera serial, cuaca, volume, kampus)
│   └── utils/               # Diagnostik (--doctor), Opus loader, audio routing dinamis
├── webui/                   # Antarmuka React + Three.js (sumber + dist terkompilasi)
│   ├── src/components/      # Avatar3D, ChatPanel, Navbar, Settings, GerbangAdmin, Help, ...
│   ├── src/lib/             # bridge.js, useSelaBridge.js, translations.js, percakapan.js
│   └── public/models/       # Model 3D avatar (sela_v2.glb default, sela.glb)
├── libs/                    # Opus & AEC untuk win/mac/linux (x64 & arm64)
├── scripts/                 # Skrip build & pengujian UI Chrome CDP
└── docs/                    # Dokumentasi + tangkapan layar terbaru
```

---

## Bahasa jawaban SELA

Antarmuka aplikasi (web, CLI, TUI) **seluruhnya Bahasa Indonesia**. Bahasa jawaban
model AI ditentukan oleh konfigurasi peran pada server xiaozhi (lihat
[`docs/KONFIGURASI_XIAOZHI_ROLE.md`](docs/KONFIGURASI_XIAOZHI_ROLE.md)).

## Status verifikasi

| Diperiksa | Hasil |
| --- | --- |
| `--doctor` | **11/11 lolos** (`0 gagal`, `0 peringatan`) |
| Uji Python (`pytest tests/`) | **290 lulus, 3 dilewati** (3 lewati = uji QML `PySide6` opsional) |
| Uji JS UI (`node --test`) | **79/79 lulus** |
| ESLint UI (`webui/src`) | **0 galat, 0 peringatan** |
| Paritas kiblat (`cek_paritas_kiblat.py`) | **hilang=0** (`src=210`, `models=15`, `assets/sounds=407`, `scripts=34`) |
| Verifikasi Chrome CDP (`5 skrip repo` + `verify_ui_and_screenshots.py`) | **Semua lulus**, logo UCIC navbar, hands-free mic, kartu embed YouTube (`youtube-nocookie.com`), saklar Pengaturan `Percakapan Suara Otomatis`, kontras Light 17,85:1 & Dark 15,66:1 (`strong` 17,16:1) |
| Pemutaran musik & pencari web langsung | Aliran lagu `yt-dlp` terurai FFmpeg ke `AudioCodec` FIFO (`7508` sampel PCM) + pra-resolusi aktif; berita UCIC/umum & pencarian YouTube `cari_youtube` terverifikasi langsung |
| Audio WASAPI & enumerasi kamera paralel | **AudioCodec terbuka 48kHz**, **5x `/api/camera` serentak stabil tanpa crash** |
| Peluncur jendela native (`--jendela-native`) | **Jendela desktop pywebview berjalan stabil** |

---

## Dokumen lain

- [`docs/INSTALASI.md`](docs/INSTALASI.md) : pemasangan di Windows / Linux / Raspberry Pi / macOS
- [`docs/BUILD.md`](docs/BUILD.md) : membangun `.exe`, `.deb`, `.dmg` selangkah demi selangkah
- [`docs/PERBAIKAN.md`](docs/PERBAIKAN.md) : akar masalah & perbaikan koneksi, audio, dan lintas platform
- [`docs/ARSITEKTUR.md`](docs/ARSITEKTUR.md) : cara kerja jembatan antarmuka dan mesin AI
- [`docs/PENGUJIAN.md`](docs/PENGUJIAN.md) : daftar periksa pengujian sebelum dipasang
- [`docs/KONFIGURASI_XIAOZHI_ROLE.md`](docs/KONFIGURASI_XIAOZHI_ROLE.md) : naskah Role Introduction siap tempel di xiaozhi.me

---

## Lisensi

Perangkat lunak kepemilikan (UCIC). Mesin AI merujuk pada [py-xiaozhi](https://github.com/huangjunsen0406/py-xiaozhi).

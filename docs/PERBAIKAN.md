# Akar Masalah & Perbaikan (Windows · Linux · macOS)

Dokumen ini mencatat **penyebab sebenarnya** dari masalah utama yang dilaporkan
pada Windows, Linux, dan macOS (kegagalan buka aplikasi, audio terjebak di
speaker internal laptop, putus koneksi server saat diam, dan race kamera)
beserta perbaikan yang sudah diterapkan.

---

## Ringkasan

| # | Gejala | Akar masalah | Status |
| --- | --- | --- | --- |
| K1 | Putus koneksi ke server AI setelah diam atau jaringan goyang | Penutupan kanal audio normal mengosongkan status ke merah (`Terputus`), WebSocket tanpa ping berkala, serta retry berhenti terlalu cepat | Diperbaiki (reconnect eksponensial + pulih latar lambat permanen + heartbeat 15d + status Siap saat siaga) |
| S1 | Audio tetap keluar di speaker internal laptop meski TV HDMI / Bluetooth aktif | `AudioDeviceManager` memaku nama speaker bawaan ke `config.json`, MME 31 karakter gagal dicocokkan, serta tanpa pemantau perubahan endpoint default OS | Diperbaiki (mode `system_default` dinamis, preferensi WASAPI/PipeWire, poller endpoint OS 2,5d, fallback CoreAudio `ctypes`) |
| P1 | Crash acak (`0xC0000374`) saat membuka halaman Pengaturan berulang di Windows | Dua permintaan `/api/camera` membuka `cv2.VideoCapture` MSMF secara bersamaan dari thread berbeda tanpa kunci serialisasi | Diperbaiki (`_CAMERA_EXECUTOR` + `_CAMERA_LOCK` + `COINIT_MULTITHREADED`) |
| W1 | Windows: aplikasi tidak terbuka sama sekali | Mode bawaan lama `gui` wajib `PySide6 + qasync`; bila tidak ada -> `sys.exit(1)` **tanpa dialog**; `--jendela-native` juga perlu ditangani pada biner terkemas | Diperbaiki |
| W2 | Windows: tidak ada pesan galat | Paket dibuat `windowed=True` (tanpa konsol) sehingga traceback hilang | Diperbaiki |
| W3 | Windows: keluar sendiri setelah beberapa detik | Kegagalan alur aktivasi mengembalikan kode 1 tanpa pelaporan | Diperbaiki (galat kini terlihat + tercatat) |
| W4 | Semua OS: audio gagal -> aplikasi langsung keluar | Plugin `audio` memicu `exit 1` tanpa mode degradasi | Diperbaiki (mode degradasi + pesan jelas) |
| L1 | Linux: terbuka tetapi suara tidak merespons | `libportaudio2` / `portaudio19-dev` belum terpasang | Dikenali otomatis + panduan perbaikan |
| L2 | Linux: mikrofon tidak terdeteksi | Pengguna tidak ada di grup `audio`, atau PulseAudio/PipeWire tidak berjalan | Dikenali otomatis |
| L3 | Linux: Opus gagal dimuat | Arsitektur library tidak cocok (mis. `x64` di `arm64`) | Dikenali otomatis |
| L4 | Linux/macOS: sulit tahu penyebab galat | Tidak ada alat diagnostik | Ditambah `--doctor` |
| L5 | Linux Wayland: tangkapan layar gagal | Hanya mengandalkan utilitas X11 | Ditambah `grim`, `spectacle`, dan `xfce4-screenshooter` |
| F1 | Fitur musik mengklaim sedang memutar tetapi suara tidak keluar | Endpoint API musik bawaan mati / gagal tanpa pra-verifikasi aliran sebelum mengembalikan pesan sukses ke LLM | Diperbaiki di `v1.0.1` (`yt-dlp>=2025.1.0` + cadangan Kuwo + pra-resolusi aliran sebelum lapor sukses) |
| F2 | Fitur berita kosong atau mencampur berita umum dengan informasi internal UCIC | Tidak ada pengurai feed berita UCIC dan berita umum Indonesia di `websearch` | Diperbaiki di `v1.0.1` (memisah portal berita UCIC `cic.ac.id`/`simantu`/`lppm` vs Google News RSS & Antara News RSS + `cari_youtube` inline player) |
| U1 | Gelembung chat putih dengan teks tebal putih saat beralih ke Dark Mode pada perangkat lambat / SwiftShader | `ChatBubble` memiliki `transition-colors` sementara elemen `<strong>` di dalamnya tidak, sehingga perubahan warna tertinggal tidak sinkron | Diperbaiki di `v1.0.1` (penyelarasan transisi tema atomik `tema-sedang-ganti` + menghapus `transition-colors` asimetris di `ChatBubble`) |
| M1 | macOS: dukungan bundel & pintasan global | Belum ada konfigurasi DMG serta `CFRunLoopRun` / stop coroutine belum aman | Diperbaiki (`CFRunLoop` di thread khusus + `wrap_future` + DMG x64/arm64) |
| A1 | Suara kode aktivasi berbahasa Mandarin | `side_effects.py` mengunci `locale="zh-CN"` | Diperbaiki -> `id-ID` |
| A2..A4 | Teks Mandarin di alur aktivasi, log windowed non-UTF8 | Belum diterjemahkan & `StreamHandler(None)` | Diperbaiki |

---

## Windows

### W1: Mode bawaan memaksa PySide6

**Sebelumnya:** `main.py` memakai `--mode gui` sebagai bawaan. Mode itu
memerlukan `PySide6` + `qasync`. Bila keduanya tidak terpasang, program hanya
mencatat error ke log lalu `sys.exit(1)`; dan karena tidak ada konsol, pengguna
melihat "aplikasi tidak mau terbuka".

**Perbaikan:** mode bawaan kini **`web`**, yang **tidak membutuhkan PySide6**.
Antarmuka dibuka di peramban/jendela Chromium. Mode `gui` tetap tersedia bila
PySide6 dipasang (`pip install -e ".[gui]"`).

### W2: Galat hilang karena tidak ada konsol

**Perbaikan:** fungsi baru `_report_fatal()` di `main.py`:

1. Menulis traceback lengkap ke
   `%LOCALAPPDATA%\sela-ai\logs\crash-<tanggal>.log`
2. Di Windows, menampilkan **kotak dialog** berisi jenis galat dan lokasi log
3. Di Linux/macOS, memastikan pesan muncul di `stderr`

Jadi tidak ada lagi kegagalan yang "senyap".

### W3: Aktivasi gagal = keluar senyap

Alur aktivasi perangkat butuh koneksi ke layanan OTA. Bila gagal, program
memang harus berhenti; tetapi pengguna harus **tahu mengapa**.

**Perbaikan:** kegagalan kini tercatat dan dilaporkan lewat `_report_fatal()`,
dan `run_windows.bat` menampilkan kode keluar serta menyarankan
`python main.py --doctor`.

### W4: Kegagalan audio mematikan aplikasi

**Perbaikan:** saat audio gagal tetapi `XIAOZHI_DEGRADED_AUDIO=1`, aplikasi
tetap berjalan dan menampilkan banner peringatan (`SYSTEM_NOTICE`) alih-alih
langsung keluar. Pengguna masih bisa memakai antarmuka dan melihat statusnya.

---

## Linux (termasuk Raspberry Pi)

### L1 / L2: Perangkat audio tidak siap

Ini penyebab paling umum "suara tidak merespons". Periksa dengan:

```bash
python main.py --doctor
```

Bila muncul `[GAGAL] Perangkat audio`, pasang paket sistem:

```bash
sudo apt update
sudo apt install libportaudio2 portaudio19-dev libopus0
```

Pastikan pengguna punya akses mikrofon:

```bash
sudo usermod -aG audio $USER     # lalu keluar & masuk kembali
```

Dan layanan suara berjalan:

```bash
systemctl --user status pipewire   # atau: pulseaudio --check
```

`run_linux.sh` sekarang memperingatkan lebih awal bila `libportaudio` atau
`libopus` tidak terdeteksi.

### L3: Arsitektur library Opus

SELA membawa Opus untuk semua kombinasi (`libs/libopus/<platform>/<arch>/`).
Bila library yang terpilih tidak cocok arsitektur, pemuatan gagal. `--doctor`
melaporkan jalur library yang benar-benar dipakai, sehingga ketidakcocokan
langsung terlihat:

```
[ OK ] Library Opus (wajib untuk suara)
        dimuat dari libs/libopus/linux/arm64/libopus.so
```

### Catatan khusus Raspberry Pi

- Bangun paket `.deb` **di Pi itu sendiri** agar arsitekturnya `arm64`.
- Mikrofon USB lebih andal daripada mikrofon bawaan HDMI.
- Untuk layar sentuh 7", jalankan `python main.py --portrait --kiosk`.

---

## macOS

Belum pernah dikonfigurasi sebelumnya. Sekarang tersedia:

- `bundle_identifier`, `minimum_system_version`, kategori aplikasi
- Deskripsi pemakaian **mikrofon**, pengenalan suara, dan kamera (wajib untuk
  aplikasi macOS; tanpa ini macOS akan menolak akses audio)
- Konfigurasi DMG (`volname`, ukuran jendela, ukuran ikon)
- Skrip build: `bash scripts/build_macos.sh`

Prasyarat: `brew install python@3.12 node portaudio opus`.

---

## Cara memverifikasi sendiri

```bash
# 1. Periksa lingkungan
python main.py --doctor

# 2. Jalankan antarmuka web
python main.py
#    Buka http://127.0.0.1:8765/

# 3. Uji antarmuka tanpa perangkat audio (hanya untuk memastikan tampil)
XIAOZHI_DISABLE_AUDIO=1 python main.py      # Windows: set XIAOZHI_DISABLE_AUDIO=1
```

---

## Batas verifikasi

Perbaikan di dokumen ini dibagi menjadi dua tingkat kepercayaan:

| Tingkat | Cakupan |
| --- | --- |
| **Terverifikasi di lingkungan pengembangan** | Antarmuka web dibangun & dirender, server + jembatan WebSocket berjalan, `--doctor` berjalan, sintaks seluruh modul Python valid |
| **Perlu diuji di perangkat Anda** | Perilaku audio nyata (mikrofon → jawaban), aktivasi akun, dan hasil paket `.exe` / `.deb` / `.dmg` pada Windows/Linux/Raspberry Pi/macOS |

Untuk tingkat kedua, jalankan `--doctor` lebih dulu di setiap perangkat -
laporannya akan langsung menunjukkan bagian yang belum siap.

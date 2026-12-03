# Riwayat Perubahan SELA AI

Semua perubahan penting pada SELA AI dicatat di berkas ini.

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/),
dan penomoran versi mengikuti [Semantic Versioning](https://semver.org/lang/id/).

Catatan rilis di GitHub diambil dari bagian versi yang sesuai di berkas ini
(lihat `.github/workflows/release.yml`).

---

## [1.0.1] - 2026-12-03

**Pembaruan fitur interaktif, data resmi 15 situs UCIC, dan perbaikan fungsionalitas menyeluruh: mode suara otomatis hands-free dengan saklar di Pengaturan, pencarian & pemutar YouTube inline di ruang chat, perbaikan pemutar musik & berita UCIC/umum, logo UCIC pada bilah navigasi, serta perbaikan kontras Dark Mode.**

### Ditambahkan

- **Mode percakapan suara otomatis (Hands-Free) & saklar Pengaturan**
  (`src/utils/config_manager.py`, `src/plugins/ui_session.py`, `src/ui/web/bridge.py`,
  `src/ui/web/server.py`, `webui/src/lib/useSelaBridge.js`, `webui/src/components/Settings.jsx`):
  - Klik mikrofon satu kali untuk merekam, otomatis terkirim saat pengguna diam,
    menunggu SELA selesai berbicara (TTS), lalu membuka kembali mikrofon secara
    otomatis hingga pengguna mengklik berhenti; tetap mati saat aplikasi baru dibuka.
  - Saklar **Percakapan Suara Otomatis (Hands-Free)** tersedia di **Pengaturan > Suara & Mikrofon**
    (`SYSTEM_OPTIONS.AUTO_CONVERSATION` / `/api/config` `autoConversation`) agar
    pengguna dapat mengaktifkan atau menonaktifkannya kapan saja.
- **Pencarian & Pemutar YouTube inline di chat**
  (`src/mcp/tools/websearch/service.py`, `src/mcp/tools/websearch/register.py`,
  `src/ui/web/server.py`, `webui/src/components/ChatBubble.jsx`):
  - Alat MCP `cari_youtube` mengembalikan tautan resmi `https://www.youtube.com/watch?v=...`
    untuk topik yang diminta (mis. profil atau sarana prasarana UCIC).
  - `ChatBubble.jsx` otomatis merender kartu **Pemutar YouTube** inline (`youtube-nocookie.com/embed/...`)
    dengan header `Referrer-Policy: strict-origin-when-cross-origin` dari `SelaWebServer`
    agar video dapat langsung diputar di dalam percakapan.
- **Pembaruan menyeluruh basis pengetahuan 15 portal resmi UCIC**
  (`src/data/ucic_dataset.json`, `src/mcp/tools/kampus/rag.py`, `service.py`, `register.py`):
  - Pengambilan data nyata (*web scraping*) dari 15 portal resmi UCIC termasuk `cic.ac.id`,
    `pmb.cic.ac.id`, Wikipedia UCIC, `simantu.cic.ac.id`, `my.cic.ac.id/portal/mahasiswa/`,
    `pustaka.cic.ac.id` (katalog SLiMS MODS XML + pencari langsung `_cari_pustaka_live`),
    `sidata.cic.ac.id`, `sinergi.cic.ac.id`, `digitalcenter.cic.ac.id/hki/`,
    `alumni.cic.ac.id`, `siputra.cic.ac.id`, `lppm.cic.ac.id`, `karirakademi.id`,
    `fakultasucic.cic.ac.id`, dan `journal.cic.ac.id`.
  - Penambahan informasi program studi S2 **Magister Manajemen** beserta daftar dosennya,
    struktur organisasi terbaru, jurnal, HKI, karier, serta peminjaman ruang SIPUTRA.

### Diperbaiki

- **Pemutar musik sekarang benar-benar memutar audio**
  (`pyproject.toml`, `requirements.txt`, `src/mcp/tools/music/online_search.py`,
  `download.py`, `playback.py`, `music_player.py`, `register.py`):
  - Menambahkan `yt-dlp>=2025.1.0` untuk pencarian & resolusi URL audio real-time
    dengan cadangan API Kuwo serta pra-resolusi aliran lagu sebelum melaporkan status berhasil.
  - Audio didekode lewat FFmpeg langsung ke antrean PCM `AudioCodec` tanpa lagi mengklaim
    berhasil saat aliran audio kosong.
- **Fitur berita kini berfungsi dan dipisah antara berita UCIC vs berita umum**
  (`src/mcp/tools/websearch/service.py`, `register.py`):
  - `cari_berita` kini memisahkan berita internal kampus UCIC (`cic.ac.id/berita`,
    `simantu.cic.ac.id/spmi-ucic/berita`, `lppm.cic.ac.id/berita` plus cadangan offline)
    dan berita umum/Indonesia (Google News RSS & Antara News RSS).
- **Pembersihan data dosen & informasi biaya kampus** (`src/data/ucic_dataset.json`, `docs/`):
  - Menghapus seluruh entri dan referensi nama dosen almarhum Bpk. Kusnadi di dataset,
    pustaka, kode, dan dokumentasi.
  - Menghapus angka biaya spesifik per program studi (mis. Teknik Informatika dan prodi lainnya)
    dan mengarahkan seluruh pertanyaan biaya kuliah ke Customer Service / Admin PMB UCIC
    (`WhatsApp 0812 1670 0519` atau `https://pmb.cic.ac.id`).
- **Sinkronisasi warna Dark Mode pada gelembung percakapan**
  (`webui/src/components/ChatBubble.jsx`, `webui/src/App.jsx`, `webui/src/index.css`):
  - Menghapus `transition-colors` asimetris pada wadah gelembung pesan dan mematikan transisi CSS
    sesaat ketika tema berpindah (`tema-sedang-ganti`) sehingga latar gelembung `#131b2e` dan
    teks tebal putih berubah serempak tanpa pernah menghasilkan teks putih di atas latar putih.

### Diperbarui

- Logo bilah navigasi (`Navbar.jsx`) dan favicon kini menggunakan lambang resmi UCIC (`logo-ucic.png`)
  menggantikan lencana teks `SL`.
- Teks bantuan kontrol suara pada layar potret diringkas agar tidak terpotong di lebar 430 px,
  dan seluruh tangkapan layar di `docs/tangkapan-layar/` beserta dokumentasi rilis telah diperbarui.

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

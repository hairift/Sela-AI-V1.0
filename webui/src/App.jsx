/**
 * Kerangka utama antarmuka SELA AI.
 *
 * Menyatukan avatar 3D, panel percakapan, menu, pengaturan, dan bantuan.
 * Tata letak menyesuaikan diri:
 *   - Layar potret (kios Raspberry Pi): avatar penuh, panel chat menjadi
 *     lembaran bawah yang bisa dibuka/tutup.
 *   - Layar desktop: avatar di tengah, panel chat mengambang di kanan.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Navbar from './components/Navbar'
import Avatar3D from './components/Avatar3D'
import ChatPanel from './components/ChatPanel'
import VoiceControls from './components/VoiceControls'
import HamburgerMenu from './components/HamburgerMenu'
import Settings from './components/Settings'
import GerbangAdmin from './components/GerbangAdmin'
import Help from './components/Help'
import KartuKamera from './components/KartuKamera'
import useSelaBridge from './lib/useSelaBridge'
import { KUNCI_KAMERA, KUNCI_KAMERA_TERBUKA, KUNCI_POSISI_KAMERA, LEBAR_PIL_KAMERA, POSISI_KARTU_BAWAAN, TINGGI_PIL_KAMERA, jepitPosisiKartu } from './lib/percakapan'
import useUkuranJendela from './lib/useUkuranJendela'
import { t } from './lib/translations'

/** Ikon kamera (lensa) untuk pil kecil pengganti kartu kamera. */
function IconLensa() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.9} viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.822 1.316z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z"
      />
    </svg>
  )
}

let urutSesi = 0
const idSesi = () => `s${Date.now().toString(36)}${(urutSesi++).toString(36)}`

const KUNCI_TEMA = 'sela-tema'

// Halaman yang boleh dibuka langsung lewat URL, mis. ?halaman=pengaturan.
// Berguna untuk kios: petugas bisa membuka halaman setelan tanpa mengklik menu,
// dan memudahkan pengujian otomatis tiap halaman.
const HALAMAN_SAH = new Set(['beranda', 'pengaturan', 'bantuan'])

// Emosi dari mesin AI -> animasi sekali-jalan pada avatar 3D.
// Nama animasi harus sama persis dengan yang ada di dalam sela.glb:
// Confused, Goodbye, Greeting, Idle, Nodding, Shaking Head, Talking, Thinking.
const PETA_EMOSI_ANIMASI = {
  // positif
  happy: 'Nodding',
  laughing: 'Nodding',
  funny: 'Nodding',
  cool: 'Nodding',
  confident: 'Nodding',
  delicious: 'Nodding',
  kissy: 'Nodding',
  loving: 'Nodding',
  relaxed: 'Nodding',
  // bingung / ragu
  confused: 'Confused',
  silly: 'Confused',
  embarrassed: 'Confused',
  // sedih
  sad: 'Confused',
  crying: 'Confused',
  // tidak setuju / terkejut
  angry: 'Shaking Head',
  shocked: 'Shaking Head',
  surprised: 'Shaking Head',
  // menyapa / berpamitan
  greeting: 'Greeting',
  goodbye: 'Goodbye',
}

function halamanAwal() {
  if (typeof window === 'undefined') return 'beranda'
  const param = new URLSearchParams(window.location.search).get('halaman')
  return param && HALAMAN_SAH.has(param) ? param : 'beranda'
}

function temaAwal() {
  try {
    const tersimpan = localStorage.getItem(KUNCI_TEMA)
    if (tersimpan) return tersimpan
  } catch (_) {
    // diabaikan
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

/**
 * Apakah kartu kamera melayang dinyalakan.
 *
 * Disimpan di peramban (bukan di config mesin AI) karena ini murni soal
 * tampilan kios. Halaman Pengaturan menulis nilai yang sama.
 */
function kameraAwal() {
  try {
    return localStorage.getItem(KUNCI_KAMERA) !== '0'
  } catch (_) {
    return true
  }
}

/**
 * Apakah kartu kamera sedang dibentangkan (bukan dilipat jadi ikon kecil).
 *
 * Ini tingkat kedua, terpisah dari saklar induk di Pengaturan: saklar induk
 * mematikan kamera sepenuhnya (ikon kecil pun hilang), sedangkan lipatan ini
 * hanya menyembunyikan kartunya.
 */
function kameraTerbukaAwal() {
  try {
    return localStorage.getItem(KUNCI_KAMERA_TERBUKA) !== '0'
  } catch (_) {
    return true
  }
}

/**
 * Posisi pil kecil pengganti kartu kamera saat kartunya dilipat.
 *
 * Dibaca dari posisi terakhir kartunya, supaya pil muncul persis di tempat
 * kartu tadi berada - bukan melompat ke sudut layar. Nilainya dijepit agar
 * pil tidak keluar dari jendela.
 *
 * Catatan riwayat: di v1.0.10 ikon pelipat ini dipaku di ``top-24 left-6``
 * (sudut kiri atas). Akibatnya setiap kali lipatan diterapkan ulang - dan itu
 * terjadi tiap kali pengguna kembali dari halaman Pengaturan - ikon kamera
 * melompat ke kiri layar. Sekarang posisinya selalu mengikuti kartunya.
 */
function posisiPilKamera() {
  try {
    const tersimpan = JSON.parse(localStorage.getItem(KUNCI_POSISI_KAMERA) || 'null')
    if (tersimpan && Number.isFinite(tersimpan.x) && Number.isFinite(tersimpan.y)) {
      return jepitPosisiKartu(tersimpan, LEBAR_PIL_KAMERA, TINGGI_PIL_KAMERA)
    }
  } catch (_) {
    // diabaikan
  }
  return jepitPosisiKartu(POSISI_KARTU_BAWAAN, LEBAR_PIL_KAMERA, TINGGI_PIL_KAMERA)
}

export default function App() {
  const {
    terhubung,
    aiTerhubung,
    aiStandby,
    statusTeks,
    stateAvatar,
    merekam,
    modeOtomatis,
    emosi,
    pesan,
    lip,
    catatan,
    langkahAlat,
    permintaanFoto,
    aksi,
  } = useSelaBridge()

  const [menuTerbuka, setMenuTerbuka] = useState(false)
  const [halaman, setHalaman] = useState(halamanAwal)
  const [arsip, setArsip] = useState([])
  const [sesiAktif, setSesiAktif] = useState('live')
  const [panelTerbuka, setPanelTerbuka] = useState(true)
  const [tema, setTema] = useState(temaAwal)
  const [kameraMelayang, setKameraMelayang] = useState(kameraAwal)
  // Kartu kamera sedang dibentangkan atau dilipat jadi ikon kecil.
  const [kameraTerbuka, setKameraTerbuka] = useState(kameraTerbukaAwal)
  // Kamera benar-benar menyala (bukan sekadar kartunya dibentangkan). Dipakai
  // pil kecil untuk menunjukkan SELA masih melihat walau kartu dilipat.
  const [kameraSiap, setKameraSiap] = useState(false)
  // Foto yang menunggu dikirim bersama pertanyaan pengguna.
  const [lampiranFoto, setLampiranFoto] = useState(null)
  // Animasi sekali-jalan yang dipicu oleh emosi dari mesin AI.
  const [gerakan, setGerakan] = useState(null)
  const emosiSebelumnya = useRef(null)

  // Beri tahu mesin AI apakah kamera peramban boleh dipakai. Bila kartunya
  // mati, alat "take_photo" kembali memakai kamera perangkat seperti semula.
  useEffect(() => {
    aksi.setKameraAktif?.(kameraMelayang)
  }, [kameraMelayang, aksi])

  useEffect(() => {
    if (!emosi) return
    const kunci = String(emosi).toLowerCase()
    if (kunci === emosiSebelumnya.current) return
    emosiSebelumnya.current = kunci
    const nama = PETA_EMOSI_ANIMASI[kunci]
    if (!nama) return
    // `kunci` unik tiap kali supaya animasi yang sama bisa diputar ulang.
    setGerakan({ nama, kunci: `${nama}-${Date.now()}` })
  }, [emosi])

  // Kait diagnostik: memungkinkan pengujian otomatis mengirim teks tanpa
  // menyentuh antarmuka (lihat scripts/cek_lipsync_visual.py).
  useEffect(() => {
    window.__selaKirim = (teks) => aksi.kirimTeks(teks)
    window.__selaMic = () => aksi.rekamToggle()
    return () => {
      delete window.__selaKirim
      delete window.__selaMic
    }
  }, [aksi])

  useEffect(() => {
    const root = document.documentElement
    root.classList.add('tema-sedang-ganti')
    if (tema === 'dark') root.classList.add('dark')
    else root.classList.remove('dark')
    // Paksa flush gaya sebelum mengembalikan transisi agar seluruh panel berganti serempak.
    void window.getComputedStyle(root).color
    const raf = window.requestAnimationFrame(() => {
      root.classList.remove('tema-sedang-ganti')
    })
    try {
      localStorage.setItem(KUNCI_TEMA, tema)
    } catch (_) {
      // diabaikan
    }
    return () => {
      window.cancelAnimationFrame(raf)
      root.classList.remove('tema-sedang-ganti')
    }
  }, [tema])

  // Jaga URL tetap sinkron dengan halaman aktif (tanpa memuat ulang).
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return
    const url = new URL(window.location.href)
    if (halaman === 'beranda') url.searchParams.delete('halaman')
    else url.searchParams.set('halaman', halaman)
    window.history.replaceState(null, '', url.toString())
  }, [halaman])

  // Pesan yang ditampilkan: percakapan berjalan atau sesi arsip yang dipilih.
  const pesanTampil = useMemo(() => {
    if (sesiAktif === 'live') return pesan
    const s = arsip.find((x) => x.id === sesiAktif)
    return s ? s.pesan : pesan
  }, [sesiAktif, arsip, pesan])

  // Posisi pil kecil pengganti kartu kamera (null selagi kartu dibentangkan).
  // Ikut dihitung ulang saat jendela berubah ukuran, supaya pil tidak pernah
  // tertinggal di luar layar setelah jendela diperkecil.
  const { lebar: lebarJendela, tinggi: tinggiJendela } = useUkuranJendela()
  const isPortrait = lebarJendela > 0 && (lebarJendela < 1024 || tinggiJendela > lebarJendela)
  const posisiPil = useMemo(
    () => (kameraTerbuka ? null : posisiPilKamera()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kameraTerbuka, lebarJendela, tinggiJendela],
  )

  const sesiBaru = useCallback(() => {
    setArsip((lama) => {
      if (pesan.length === 0) return lama
      const pertama = pesan.find((p) => p.peran === 'user')
      const judul = (pertama?.teks || 'Percakapan').slice(0, 40)
      return [{ id: idSesi(), judul, pesan }, ...lama].slice(0, 30)
    })
    aksi.bersihkanPercakapan()
    setSesiAktif('live')
    setMenuTerbuka(false)
    setHalaman('beranda')
  }, [pesan, aksi])

  const kirimPesan = useCallback(
    (teks) => {
      if (!teks?.trim()) return
      if (sesiAktif !== 'live') {
        // Mulai percakapan baru bila sedang melihat arsip.
        setSesiAktif('live')
        aksi.bersihkanPercakapan()
      }
      // Bila ada foto terlampir, kirim gambarnya lebih dulu supaya alat
      // kamera mesin AI memakai foto itu, lalu gelembungnya baru muncul.
      if (lampiranFoto) {
        aksi.kirimBingkai?.(lampiranFoto)
        aksi.tambahFoto?.(lampiranFoto, teks.trim())
        setLampiranFoto(null)
      }
      aksi.kirimTeks(teks.trim())
    },
    [aksi, sesiAktif, lampiranFoto],
  )

  const pilihSesi = useCallback((id) => {
    setSesiAktif(id)
    setMenuTerbuka(false)
    setHalaman('beranda')
    setPanelTerbuka(true)
  }, [])

  const hapusSesi = useCallback(
    (id) => {
      setArsip((lama) => lama.filter((s) => s.id !== id))
      setSesiAktif((kini) => (kini === id ? 'live' : kini))
    },
    [],
  )

  // Setiap kali pengguna berpindah halaman, pastikan SAMBUNGAN siap.
  // Sebelumnya keluar dari Pengaturan kadang meninggalkan sambungan setengah
  // siap sehingga SELA diam sampai aplikasi dijalankan ulang.
  //
  // Sejak v1.0.15 aksi ini TIDAK membuka mikrofon lagi. Dulu ia sekaligus
  // memastikan "sesi dengar aktif", sehingga sekadar membuka atau menyegarkan
  // halaman sudah menyalakan rekaman - tombol mikrofon tampak merekam padahal
  // pengguna belum menekannya. Mikrofon sekarang hanya dibuka oleh tombol
  // mikrofon itu sendiri.
  //
  // Sekaligus membaca ulang setelan kartu kamera, karena halaman Pengaturan
  // menulisnya ke penyimpanan peramban.
  useEffect(() => {
    setKameraMelayang(kameraAwal())
    setKameraTerbuka(kameraTerbukaAwal())
    const tunda = setTimeout(() => aksi.siapSiaga?.(), 300)
    return () => clearTimeout(tunda)
  }, [halaman, aksi])

  // Foto sadar (tombol "Ambil Foto", atau permintaan yang datang dari teks
  // pengguna): TIDAK langsung jadi gelembung. Foto dilampirkan ke kotak teks
  // supaya pengguna bisa bertanya tentang foto itu.
  //
  // Permintaan dari MESIN AI sendiri (alat take_photo) tidak dilampirkan -
  // gambar itu hanya dipakai AI untuk menjawab, tanpa mengganggu kotak teks.
  const tanganiBingkai = useCallback(
    (dataUrl, sumber = 'pengguna') => {
      aksi.kirimBingkai?.(dataUrl)
      if (sumber === 'ai') return
      setLampiranFoto(dataUrl)
      setPanelTerbuka(true)
      setHalaman('beranda')
    },
    [aksi],
  )

  // Bingkai hidup: hanya disimpan di mesin AI, tidak mengganggu percakapan.
  const tanganiBingkaiHidup = useCallback(
    (dataUrl) => {
      aksi.kirimBingkai?.(dataUrl)
    },
    [aksi],
  )

  // Tombol silang pada kartu kamera melipat kartunya jadi ikon kecil - sama
  // seperti panel obrolan. Mematikan kamera sepenuhnya tetap hanya dari
  // halaman Pengaturan.
  const lipatKamera = useCallback(() => {
    setKameraTerbuka(false)
    try {
      localStorage.setItem(KUNCI_KAMERA_TERBUKA, '0')
    } catch (_) {
      // diabaikan
    }
  }, [])

  const bentangkanKamera = useCallback(() => {
    setKameraTerbuka(true)
    try {
      localStorage.setItem(KUNCI_KAMERA_TERBUKA, '1')
    } catch (_) {
      // diabaikan
    }
  }, [])

  // Escape menutup menu / kembali ke beranda.
  useEffect(() => {
    const handler = (e) => {
      if (e.key !== 'Escape') return
      if (menuTerbuka) setMenuTerbuka(false)
      else if (halaman !== 'beranda') setHalaman('beranda')
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [menuTerbuka, halaman])

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[#f6f7fb] dark:bg-[#0b101b] text-slate-900 dark:text-slate-50">
      {halaman === 'beranda' ? (
        <>
          <Navbar
            onMenuClick={() => setMenuTerbuka(true)}
            theme={tema}
            setTheme={setTema}
            terhubung={terhubung}
            aiTerhubung={aiTerhubung}
            aiStandby={aiStandby}
            statusTeks={statusTeks}
            onReconnect={aksi.sambungUlang}
          />

          {catatan && (
            <div
              role="status"
              className="shrink-0 px-4 py-2 bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200 text-center"
            >
              {catatan}
            </div>
          )}

          <main
            className={`flex-1 relative min-h-0 overflow-hidden ${
              isPortrait
                ? 'flex flex-col'
                : panelTerbuka
                  ? 'grid grid-cols-12'
                  : 'flex flex-col'
            }`}
          >
            {/* Panggung Avatar 3D + Dok Kontrol Suara */}
            <div
              className={`relative flex flex-col min-h-0 overflow-hidden ${
                isPortrait
                  ? panelTerbuka
                    ? 'h-[41%] min-h-[220px] shrink-0'
                    : 'flex-1'
                  : panelTerbuka
                    ? 'col-span-6 h-full'
                    : 'flex-1 h-full'
              }`}
            >
              <div className="flex-1 min-h-0 relative">
                <Avatar3D
                  state={stateAvatar}
                  emotion={emosi}
                  theme={tema}
                  lip={lip}
                  gerakan={gerakan}
                  isPortrait={isPortrait}
                />
              </div>

              <div className="shrink-0 relative z-20">
                <VoiceControls
                  stateAvatar={stateAvatar}
                  merekam={merekam}
                  modeOtomatis={modeOtomatis}
                  onRekam={aksi.rekamToggle}
                  terhubung={terhubung}
                  aiTerhubung={aiTerhubung}
                  terbuka={panelTerbuka}
                  isPortrait={isPortrait}
                />
              </div>
            </div>

            {/* Panel percakapan terpisah rapi agar tidak menutupi wajah & badan avatar */}
            <div
              className={
                isPortrait
                  ? panelTerbuka
                    ? 'flex-1 min-h-0 flex flex-col z-20'
                    : 'shrink-0 z-20'
                  : panelTerbuka
                    ? 'col-span-6 h-full min-h-0 flex flex-col z-20'
                    : 'absolute bottom-4 right-4 z-20'
              }
            >
              <ChatPanel
                pesan={pesanTampil}
                onKirim={kirimPesan}
                onRekam={aksi.rekamToggle}
                onSesiBaru={sesiBaru}
                onTutup={(tutup) => setPanelTerbuka(!tutup)}
                terbuka={panelTerbuka}
                stateAvatar={stateAvatar}
                merekam={merekam}
                terhubung={terhubung}
                volume={lip?.v || 0}
                langkahAlat={langkahAlat}
                lampiran={lampiranFoto}
                onHapusLampiran={() => setLampiranFoto(null)}
                isPortrait={isPortrait}
              />
            </div>

            {/* Kamera mengambang (kartu + pil terlipat) */}
            {kameraMelayang && (
              <>
                <KartuKamera
                  permintaan={permintaanFoto}
                  onBingkai={tanganiBingkai}
                  onBingkaiHidup={tanganiBingkaiHidup}
                  onTutup={lipatKamera}
                  onSiap={setKameraSiap}
                  tersembunyi={!kameraTerbuka}
                />
                {posisiPil && (
                  <button
                    type="button"
                    onClick={bentangkanKamera}
                    data-kamera-ikon="1"
                    style={{ left: posisiPil.x, top: posisiPil.y }}
                    className="fixed z-40 flex items-center gap-2 px-3.5 py-2.5 rounded-2xl
                      bg-white/95 dark:bg-[#131b2e]/95 border border-slate-200 dark:border-slate-700
                      shadow-lg hover:bg-slate-50 dark:hover:bg-slate-800
                      text-xs font-semibold text-slate-900 dark:text-slate-100 transition-colors"
                    title={t.id.cameraShow}
                  >
                    <span className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      <IconLensa />
                    </span>
                    <span>{t.id.cameraOpen}</span>
                    {kameraSiap && (
                      <span
                        data-kamera-live="1"
                        className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400"
                        title={t.id.cameraLive}
                      />
                    )}
                  </button>
                )}
              </>
            )}
          </main>
        </>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden min-h-0">
          {halaman === 'pengaturan' && (
            <GerbangAdmin onBack={() => setHalaman('beranda')}>
              <Settings
                onBack={() => setHalaman('beranda')}
                theme={tema}
                setTheme={setTema}
                terhubung={terhubung}
              />
            </GerbangAdmin>
          )}
          {halaman === 'bantuan' && <Help onBack={() => setHalaman('beranda')} />}
        </div>
      )}

      <HamburgerMenu
        isOpen={menuTerbuka}
        onClose={() => setMenuTerbuka(false)}
        sesi={arsip}
        sesiAktif={sesiAktif}
        onSesiBaru={sesiBaru}
        onPilihSesi={pilihSesi}
        onHapusSesi={hapusSesi}
        onOpenSettings={() => {
          setMenuTerbuka(false)
          setHalaman('pengaturan')
        }}
        onOpenHelp={() => {
          setMenuTerbuka(false)
          setHalaman('bantuan')
        }}
      />
    </div>
  )
}

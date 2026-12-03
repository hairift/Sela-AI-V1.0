/**
 * Halaman Pengaturan.
 *
 * Nilai yang ditampilkan di sini benar-benar dibaca dari config mesin AI
 * (py-xiaozhi) lewat /api/config, dan setiap perubahan langsung disimpan
 * serta diterapkan tanpa memulai ulang aplikasi.
 */

import { useEffect, useMemo, useState } from 'react'
import { t } from '../lib/translations'
import {
  KUNCI_KAMERA,
  MODEL_3D,
  KUNCI_MODEL_3D,
  model3dBaca,
  MODEL_3D_BAWAAN,
} from '../lib/percakapan'

const IconChevronLeft = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
  </svg>
)

function Kartu({ judul, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b2e] shadow-sm overflow-hidden">
      <h2 className="px-5 pt-4 pb-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800/80">
        {judul}
      </h2>
      <div className="px-5 pb-4 divide-y divide-slate-200 dark:divide-slate-800">{children}</div>
    </section>
  )
}

function Baris({ label, keterangan, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">{label}</p>
        {keterangan && (
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
            {keterangan}
          </p>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Sakelar({ aktif, onChange, disabled }) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange?.(!aktif)}
      disabled={disabled}
      className={`relative w-11 h-6 rounded-full transition-colors duration-200 ${
        aktif ? 'bg-blue-700 dark:bg-blue-500' : 'bg-slate-300 dark:bg-slate-700'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      aria-pressed={aktif}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
          aktif ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

// Mesin kamera (backend OpenCV). "auto" membiarkan OpenCV memilih sendiri.
const BACKEND_KAMERA = [
  { value: 'auto', label: 'Otomatis' },
  { value: 'v4l2', label: 'V4L2 (Linux)' },
  { value: 'dshow', label: 'DirectShow (Windows)' },
  { value: 'avfoundation', label: 'AVFoundation (macOS)' },
]

// Nama kelompok tool MCP dalam Bahasa Indonesia. Kelompok berasal dari nama
// direktori di src/mcp/tools/, jadi peta ini yang menerjemahkannya.
const LABEL_KELOMPOK_MCP = {
  app: 'Aplikasi',
  camera: 'Kamera',
  kampus: 'Pengetahuan Kampus',
  music: 'Musik',
  screenshot: 'Tangkapan Layar',
  volume: 'Volume Suara',
  weather: 'Cuaca',
  websearch: 'Pencarian Web',
}

export default function Settings({ onBack, theme, setTheme, terhubung = false }) {
  const [config, setConfig] = useState(null)
  const [perangkat, setPerangkat] = useState({ input: [], output: [] })
  const [galat, setGalat] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  // Alamat server disunting lokal dulu, baru dikirim saat tombol Simpan ditekan
  // (supaya tidak menyimpan alamat setengah diketik).
  const [alamatServer, setAlamatServer] = useState('')
  // Log waktu nyata dari mesin AI.
  const [logBaris, setLogBaris] = useState([])
  const [logJalur, setLogJalur] = useState('')
  // Setelan tampilan yang disimpan di peramban (bukan di config mesin AI).
  const [kameraMelayang, setKameraMelayang] = useState(() => {
    try {
      return localStorage.getItem(KUNCI_KAMERA) !== '0'
    } catch (_) {
      return true
    }
  })
  const [logMemuat, setLogMemuat] = useState(false)
  // Versi model 3D avatar yang dipakai (disimpan di peramban).
  const [model3dAktif, setModel3dAktif] = useState(() => MODEL_3D_BAWAAN.id)
  // Hasil uji mikrofon.
  const [ujiMicMemuat, setUjiMicMemuat] = useState(false)
  const [ujiMicHasil, setUjiMicHasil] = useState(null)
  // --- Kamera (setara CameraTab py-xiaozhi) ---
  const [kamera, setKamera] = useState([])
  const [kameraMemuat, setKameraMemuat] = useState(false)
  const [ujiKameraMemuat, setUjiKameraMemuat] = useState(false)
  const [ujiKameraHasil, setUjiKameraHasil] = useState(null)
  // --- Tool MCP (setara McpToolsTab py-xiaozhi) ---
  const [mcpTools, setMcpTools] = useState([])
  const [mcpMemuat, setMcpMemuat] = useState(false)
  const [mcpCari, setMcpCari] = useState('')
  // --- Perangkat & aktivasi ---
  const [infoPerangkat, setInfoPerangkat] = useState(null)
  const [periksaPerangkat, setPeriksaPerangkat] = useState(false)
  const [hasilPeriksa, setHasilPeriksa] = useState(null)
  const [salinan, setSalinan] = useState('')

  const muatPerangkat = async () => {
    try {
      const r = await fetch('/api/perangkat')
      const d = await r.json()
      if (d.ok) setInfoPerangkat(d)
    } catch (_) {
      // Biarkan data lama tetap tampil.
    }
  }

  const periksaAktivasi = async () => {
    setPeriksaPerangkat(true)
    setHasilPeriksa(null)
    try {
      const r = await fetch('/api/perangkat/periksa', { method: 'POST' })
      const d = await r.json()
      setHasilPeriksa(d.ok || d.code || d.needActivation ? d : { ...d, ok: false })
      await muatPerangkat()
    } catch (_) {
      setHasilPeriksa({ ok: false, error: t.id.perangkatGagal })
    } finally {
      setPeriksaPerangkat(false)
    }
  }

  // Buat identitas perangkat baru. Dipakai saat identitas lama tidak sah
  // (mis. MAC adaptor virtual yang sama di semua komputer) sehingga server
  // menganggap perangkat "sudah terdaftar" dan tidak pernah mengirim kode.
  const buatIdentitasBaru = async () => {
    setPeriksaPerangkat(true)
    setHasilPeriksa(null)
    try {
      const r = await fetch('/api/perangkat/identitas-baru', { method: 'POST' })
      const d = await r.json()
      setHasilPeriksa(d.ok ? d : { ...d, ok: false })
      await muatPerangkat()
    } catch (_) {
      setHasilPeriksa({ ok: false, error: t.id.perangkatGagal })
    } finally {
      setPeriksaPerangkat(false)
    }
  }

  const bukaKonsol = async (url) => {
    if (!url) return
    try {
      const r = await fetch('/api/buka-tautan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      const d = await r.json()
      if (!d.ok) setGalat(t.id.perangkatTautanGagal)
    } catch (_) {
      setGalat(t.id.perangkatTautanGagal)
    }
  }

  const salinTeks = async (teks) => {
    if (!teks) return
    try {
      await navigator.clipboard.writeText(teks)
      setSalinan(teks)
      setTimeout(() => setSalinan(''), 1500)
    } catch (_) {
      // Papan klip bisa ditolak peramban; abaikan diam-diam.
    }
  }

  const muatKamera = async () => {
    setKameraMemuat(true)
    try {
      const r = await fetch('/api/camera')
      const d = await r.json()
      if (d.ok) setKamera(Array.isArray(d.cameras) ? d.cameras : [])
    } catch (_) {
      // Biarkan daftar lama tetap tampil.
    } finally {
      setKameraMemuat(false)
    }
  }

  const ujiKamera = async () => {
    setUjiKameraMemuat(true)
    setUjiKameraHasil(null)
    try {
      const r = await fetch('/api/camera', { method: 'POST' })
      const d = await r.json()
      if (d.ok) setUjiKameraHasil({ baik: true, pesan: d.pesan || t.id.cameraTestOk })
      else setUjiKameraHasil({ baik: false, pesan: d.error || t.id.cameraTestFail })
    } catch (_) {
      setUjiKameraHasil({ baik: false, pesan: t.id.cameraTestFail })
    } finally {
      setUjiKameraMemuat(false)
    }
  }

  const muatMcp = async () => {
    setMcpMemuat(true)
    try {
      const r = await fetch('/api/mcp/tools')
      const d = await r.json()
      if (d.ok) setMcpTools(Array.isArray(d.tools) ? d.tools : [])
    } catch (_) {
      // Biarkan katalog lama tetap tampil.
    } finally {
      setMcpMemuat(false)
    }
  }

  // Nyalakan/matikan satu tool MCP. Daftar yang disimpan adalah daftar tool
  // yang DIMATIKAN, sama seperti MCP_TOOLS.DISABLED di py-xiaozhi.
  const ubahToolMcp = async (nama, aktifkan) => {
    const lama = Array.isArray(config?.mcpDisabled) ? config.mcpDisabled : []
    const baru = aktifkan
      ? lama.filter((n) => n !== nama)
      : Array.from(new Set([...lama, nama]))
    setConfig((c) => ({ ...c, mcpDisabled: baru }))
    setMenyimpan(true)
    try {
      const r = await fetch('/api/mcp/tools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disabled: baru }),
      })
      const d = await r.json()
      if (!d.ok) setGalat(d.error || 'Gagal menyimpan tool MCP')
      else setGalat('')
    } catch (_) {
      setGalat('Gagal menyimpan tool MCP.')
    } finally {
      setMenyimpan(false)
    }
  }

  // Kelompokkan tool MCP untuk ditampilkan, sekaligus saring dengan kata cari.
  const kelompokMcp = useMemo(() => {
    const q = mcpCari.trim().toLowerCase()
    const cocok = mcpTools.filter((tl) => {
      if (!q) return true
      return (
        String(tl.name || '').toLowerCase().includes(q) ||
        String(tl.label || '').toLowerCase().includes(q)
      )
    })
    const peta = new Map()
    for (const tl of cocok) {
      const g = tl.group || 'lainnya'
      if (!peta.has(g)) peta.set(g, [])
      peta.get(g).push(tl)
    }
    return Array.from(peta.entries()).map(([nama, tools]) => ({
      nama,
      label: LABEL_KELOMPOK_MCP[nama] || nama.replace(/_/g, ' '),
      tools: tools.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))),
    }))
  }, [mcpTools, mcpCari])

  const ujiMikrofon = async () => {
    setUjiMicMemuat(true)
    setUjiMicHasil(null)
    try {
      const r = await fetch('/api/audio/uji-mikrofon?detik=3')
      const d = await r.json()
      if (d.ok) {
        setUjiMicHasil({
          nilai: d.nilai,
          pesan: `${t.id.micLevel}: RMS ${d.rms} | ${t.id.micPeak} ${d.puncak} - ${d.saran}`,
        })
      } else {
        setUjiMicHasil({ nilai: 'hening', pesan: d.error || t.id.micTestFail })
      }
    } catch (_) {
      setUjiMicHasil({ nilai: 'hening', pesan: t.id.micTestFail })
    } finally {
      setUjiMicMemuat(false)
    }
  }

  const muatLog = async () => {
    setLogMemuat(true)
    try {
      const r = await fetch('/api/log?baris=300')
      const d = await r.json()
      if (d.ok) {
        setLogBaris(Array.isArray(d.lines) ? d.lines : [])
        setLogJalur(d.path || '')
      }
    } catch (_) {
      // Biarkan daftar log lama tetap tampil.
    } finally {
      setLogMemuat(false)
    }
  }

  const muat = async () => {
    try {
      const [rCfg, rDev] = await Promise.all([
        fetch('/api/config'),
        fetch('/api/devices'),
      ])
      const dCfg = await rCfg.json()
      const dDev = await rDev.json()
      if (dCfg.ok) {
        setConfig(dCfg.config)
        setAlamatServer(dCfg.config?.serverUrl || '')
      } else setGalat(dCfg.error || 'Gagal memuat pengaturan')
      if (dDev.ok) setPerangkat(dDev.devices)
      // Katalog kamera dan tool MCP dimuat terpisah agar kegagalan salah
      // satunya tidak membuat seluruh halaman pengaturan gagal dibuka.
      muatKamera()
      muatMcp()
      muatPerangkat()
    } catch (e) {
      setGalat('Tidak bisa menghubungi mesin AI. Pastikan aplikasi SELA sedang berjalan.')
    }
  }

  // Dimuat sekali saat halaman pengaturan dibuka.
  useEffect(() => {
    muat()
    setModel3dAktif(model3dBaca().id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Ganti versi model 3D avatar. Disimpan di peramban, lalu Avatar3D
  // diberi tahu lewat peristiwa supaya model baru langsung dipakai tanpa
  // memuat ulang halaman. Model lama TIDAK dihapus - pilihan bisa dibalik.
  const pilihModel3d = (id) => {
    const pilihan = MODEL_3D.find((m) => m.id === id)
    if (!pilihan) return
    setModel3dAktif(pilihan.id)
    try {
      localStorage.setItem(KUNCI_MODEL_3D, pilihan.id)
    } catch (_) {
      // diabaikan
    }
    try {
      window.dispatchEvent(new Event('sela-model-3d'))
    } catch (_) {
      // diabaikan
    }
  }

  const simpan = async (updates) => {
    setConfig((lama) => ({ ...lama, ...updates }))
    setMenyimpan(true)
    try {
      const r = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates }),
      })
      const d = await r.json()
      if (!d.ok) setGalat(d.error || 'Gagal menyimpan')
      else setGalat('')
    } catch (e) {
      setGalat('Gagal menyimpan ke mesin AI.')
    } finally {
      setMenyimpan(false)
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#f6f7fb] dark:bg-[#0b101b]">
      <div className="sticky top-0 z-10 flex items-center gap-3 px-5 py-3.5 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
          aria-label={t.id.back}
        >
          <IconChevronLeft />
        </button>
        <div>
          <h1 className="text-base font-bold text-slate-900 dark:text-slate-50">{t.id.settingsTitle}</h1>
          <p className="text-xs text-slate-600 dark:text-slate-300">{t.id.settingsSubtitle}</p>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {galat && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            {galat}
          </div>
        )}

        <Kartu judul={t.id.sectionDisplay}>
          <Baris label={t.id.theme}>
            <div className="flex rounded-xl overflow-hidden border border-gray-200 dark:border-slate-700">
              {['light', 'dark'].map((mode) => (
                <button
                  key={mode}
                  onClick={() => setTheme?.(mode)}
                  className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                    theme === mode
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {mode === 'light' ? t.id.themeLight : t.id.themeDark}
                </button>
              ))}
            </div>
          </Baris>
          <Baris label={t.id.language}>
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
              {t.id.languageValue}
            </span>
          </Baris>
        </Kartu>

        <Kartu judul={t.id.sectionAi}>
          <Baris label={t.id.wakeWord} keterangan={t.id.wakeWordDesc}>
            <Sakelar
              aktif={Boolean(config?.wakeWord)}
              disabled={!config}
              onChange={(v) => simpan({ wakeWord: v })}
            />
          </Baris>
          <Baris
            label={t.id.wakeWordChoice}
            keterangan={t.id.wakeWordChoiceDesc}
          >
            {/* Daftar kata yang BENAR-BENAR dikenali, dibaca dari berkas kata
                kunci mesin pengenal suara. Dulu di sini ada pemilih kata yang
                menulis WAKE_WORD_OPTIONS.WAKE_WORD - kunci yang tidak pernah
                dibaca oleh pengenal suara, sehingga memilih "Hai Hai" tidak
                mengubah apa pun dan terasa seperti rusak. */}
            <span className="flex items-center gap-1.5 flex-wrap justify-end max-w-[230px]">
              {(config?.wakeWords?.length ? config.wakeWords : ['SELA']).map((k) => (
                <span
                  key={k}
                  data-kata-bangun={k}
                  className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-blue-500/12 text-blue-600 dark:text-blue-400"
                >
                  {k}
                </span>
              ))}
            </span>
          </Baris>
          <Baris
            label={t.id.wakeWordSensitivity}
            keterangan={t.id.wakeWordSensitivityDesc}
          >
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="0.05"
                max="0.6"
                step="0.05"
                value={config?.wakeWordThreshold ?? 0.2}
                disabled={!config}
                onChange={(e) =>
                  simpan({ wakeWordThreshold: Number(e.target.value) })
                }
                className="w-28 accent-blue-600"
              />
              <span className="text-xs font-mono text-slate-700 dark:text-slate-200 w-9 text-right">
                {(config?.wakeWordThreshold ?? 0.2).toFixed(2)}
              </span>
            </div>
          </Baris>
          <Baris label={t.id.serverUrlLabel} keterangan={t.id.serverUrlDesc}>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={alamatServer}
                disabled={!config}
                onChange={(e) => setAlamatServer(e.target.value)}
                placeholder="wss://..."
                className="w-[190px] text-[11px] px-2 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-300 outline-none"
              />
              <button
                onClick={() => simpan({ serverUrl: alamatServer.trim() })}
                disabled={!config || alamatServer.trim() === (config?.serverUrl || '')}
                className="text-[11px] px-2 py-1.5 rounded-lg bg-blue-600 text-white font-semibold disabled:opacity-40"
              >
                {t.id.simpan}
              </button>
            </div>
          </Baris>
          <Baris label={t.id.connectionStatus}>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                terhubung ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${terhubung ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-600 dark:bg-amber-400'}`} />
              {terhubung ? t.id.connected : t.id.disconnected}
            </span>
          </Baris>
        </Kartu>

        <Kartu judul={t.id.sectionAudio}>
          <Baris label={t.id.autoConversation} keterangan={t.id.autoConversationDesc}>
            <Sakelar
              aktif={config ? Boolean(config.autoConversation) : true}
              disabled={!config}
              onChange={(v) => simpan({ autoConversation: v })}
            />
          </Baris>
          <Baris
            label={t.id.inputDevice}
            keterangan={
              config?.activeInputDevice
                ? `Aktif saat ini: ${config.activeInputDevice}`
                : 'Otomatis mengikuti mikrofon default sistem.'
            }
          >
            <select
              value={config?.inputDevice || ''}
              disabled={!config}
              onChange={(e) => simpan({ inputDevice: e.target.value })}
              className="w-full sm:w-64 text-xs px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">Ikuti Default Sistem (Otomatis)</option>
              {perangkat.input.map((d) => (
                <option key={d.index} value={d.raw_name || d.name}>
                  {d.label || d.name}
                </option>
              ))}
            </select>
          </Baris>
          <Baris
            label={t.id.outputDevice}
            keterangan={
              config?.activeOutputDevice
                ? `Aktif saat ini: ${config.activeOutputDevice}`
                : 'Mengikuti perangkat audio default OS (TV HDMI, Bluetooth, atau Speaker).'
            }
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                value={config?.outputDevice || ''}
                disabled={!config}
                onChange={(e) => simpan({ outputDevice: e.target.value })}
                className="w-full sm:w-64 text-xs px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="">Ikuti Default Sistem (Otomatis)</option>
                {perangkat.output.map((d) => (
                  <option key={d.index} value={d.raw_name || d.name}>
                    {d.label || d.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const r = await fetch('/api/devices?refresh=1')
                    const d = await r.json()
                    if (d.ok && d.devices) {
                      setPerangkat({
                        input: d.devices.input || [],
                        output: d.devices.output || [],
                      })
                    }
                    const rc = await fetch('/api/config')
                    const dc = await rc.json()
                    if (dc.ok && dc.config) setConfig(dc.config)
                  } catch (_) {
                    // abaikan
                  }
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
              >
                Segarkan
              </button>
            </div>
          </Baris>
          <Baris
            label={t.id.micTest}
            keterangan={t.id.micTestDesc}
          >
            <button
              onClick={ujiMikrofon}
              disabled={ujiMicMemuat}
              className="text-[11px] px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-40"
            >
              {ujiMicMemuat ? t.id.micTesting : t.id.micTestBtn}
            </button>
          </Baris>
          {ujiMicHasil && (
            <div className="px-5 pb-3">
              <p
                className={`text-[11px] leading-relaxed rounded-lg px-3 py-2 ${
                  ujiMicHasil.nilai === 'baik'
                    ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {ujiMicHasil.pesan}
              </p>
            </div>
          )}
          <Baris label={t.id.aecLabel} keterangan={t.id.aecDesc}>
            <Sakelar
              aktif={Boolean(config?.aec)}
              disabled={!config}
              onChange={(v) => simpan({ aec: v })}
            />
          </Baris>
        </Kartu>

        <Kartu judul={t.id.sectionCamera}>
          <Baris label={t.id.cameraFloat} keterangan={t.id.cameraFloatDesc}>
            <Sakelar
              aktif={kameraMelayang}
              onChange={(v) => {
                setKameraMelayang(v)
                try {
                  localStorage.setItem(KUNCI_KAMERA, v ? '1' : '0')
                } catch (_) {
                  // diabaikan
                }
              }}
            />
          </Baris>
          <Baris label={t.id.cameraDevice} keterangan={t.id.cameraDeviceDesc}>
            <select
              value={String(config?.cameraIndex ?? 0)}
              disabled={!config || kamera.length === 0}
              onChange={(e) => simpan({ cameraIndex: Number(e.target.value) })}
              className="max-w-[190px] text-xs px-2 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-300 outline-none"
            >
              {kamera.length === 0 && (
                <option value={String(config?.cameraIndex ?? 0)}>
                  {kameraMemuat ? t.id.cameraLoading : t.id.cameraNone}
                </option>
              )}
              {kamera.map((k) => (
                <option key={k.key ?? k.index} value={String(k.index ?? 0)}>
                  {k.name}
                </option>
              ))}
            </select>
          </Baris>
          <Baris label={t.id.cameraBackend} keterangan={t.id.cameraBackendDesc}>
            <select
              value={config?.cameraBackend || 'auto'}
              disabled={!config}
              onChange={(e) => simpan({ cameraBackend: e.target.value })}
              className="max-w-[190px] text-xs px-2 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-300 outline-none"
            >
              {BACKEND_KAMERA.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </Baris>
          <Baris label={t.id.cameraTest} keterangan={t.id.cameraTestDesc}>
            <button
              onClick={ujiKamera}
              disabled={ujiKameraMemuat}
              className="text-[11px] px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-40"
            >
              {ujiKameraMemuat ? t.id.cameraTesting : t.id.cameraTestBtn}
            </button>
          </Baris>
          {ujiKameraHasil && (
            <div className="px-5 pb-3">
              <p
                className={`text-[11px] leading-relaxed rounded-lg px-3 py-2 ${
                  ujiKameraHasil.baik
                    ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {ujiKameraHasil.pesan}
              </p>
            </div>
          )}
        </Kartu>

        <Kartu judul={t.id.modelTitle}>
          <p className="px-5 pt-1 pb-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.id.modelDesc}
          </p>
          <div className="px-5 pb-4 space-y-2">
            {MODEL_3D.map((m) => {
              const dipakai = m.id === model3dAktif
              return (
                <button
                  key={m.id}
                  type="button"
                  data-model-3d={m.id}
                  data-dipakai={dipakai ? '1' : '0'}
                  onClick={() => pilihModel3d(m.id)}
                  className={`w-full flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition-colors ${
                    dipakai
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-gray-200 dark:border-slate-700 hover:border-blue-400'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                        {m.versi}
                      </span>
                      {dipakai && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-600 text-white">
                          {t.id.modelCurrent}
                        </span>
                      )}
                    </span>
                    <span className="block text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {m.berkas} · {m.ukuran} · {t.id.modelDetail}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      dipakai ? 'border-blue-600 bg-blue-600' : 'border-gray-300 dark:border-slate-600'
                    }`}
                  >
                    {dipakai && (
                      <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="px-5 pb-4 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.id.modelRestartNote}
          </p>
        </Kartu>

        <Kartu judul={t.id.sectionShortcuts}>
          <Baris label={t.id.shortcutsEnabled} keterangan={t.id.shortcutsEnabledDesc}>
            <Sakelar
              aktif={Boolean(config?.shortcutsEnabled)}
              disabled={!config}
              onChange={(v) => simpan({ shortcutsEnabled: v })}
            />
          </Baris>
          {(config?.shortcuts || []).map((s) => (
            <Baris key={s.nama} label={s.keterangan}>
              <kbd className="text-[11px] font-mono px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-700">
                {[s.modifier, s.key].filter(Boolean).join(' + ')}
              </kbd>
            </Baris>
          ))}
        </Kartu>

        <Kartu judul={t.id.sectionMcp}>
          <div className="px-5 pb-4 space-y-3">
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.id.mcpDesc}
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={mcpCari}
                onChange={(e) => setMcpCari(e.target.value)}
                placeholder={t.id.mcpSearchPlaceholder}
                className="flex-1 text-[11px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-300 outline-none"
              />
              <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {(config?.mcpDisabled || []).length} {t.id.mcpDisabledCount}
              </span>
            </div>
            {mcpMemuat && mcpTools.length === 0 ? (
              <p className="text-[11px] text-slate-600 dark:text-slate-300">{t.id.logLoading}</p>
            ) : mcpTools.length === 0 ? (
              <p className="text-[11px] text-slate-600 dark:text-slate-300">{t.id.mcpNone}</p>
            ) : kelompokMcp.length === 0 ? (
              <p className="text-[11px] text-slate-600 dark:text-slate-300">{t.id.mcpNotFound}</p>
            ) : (
              <div className="space-y-3">
                {kelompokMcp.map((grup) => (
                  <div key={grup.nama}>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300 mb-1.5">
                      {grup.label}
                    </p>
                    <div className="space-y-1.5">
                      {grup.tools.map((tl) => {
                        const mati = (config?.mcpDisabled || []).includes(tl.name)
                        return (
                          <div key={tl.name} className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-gray-700 dark:text-gray-200 truncate">
                                {tl.label || tl.name}
                              </p>
                              <p className="text-[10px] text-slate-600 dark:text-slate-300 font-mono truncate">
                                {tl.name}
                              </p>
                            </div>
                            <Sakelar
                              aktif={!mati}
                              disabled={!config}
                              onChange={(v) => ubahToolMcp(tl.name, v)}
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Kartu>

        <Kartu judul={t.id.sectionPerangkat}>
          <div className="px-5 py-3 space-y-3">
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.id.perangkatDesc}
            </p>

            <Baris label={t.id.perangkatSerial}>
              <span className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-gray-600 dark:text-gray-300 max-w-[190px] truncate">
                  {infoPerangkat?.serialNumber || t.id.perangkatKosong}
                </span>
                {infoPerangkat?.serialNumber && (
                  <button
                    type="button"
                    data-salin-serial="1"
                    onClick={() => salinTeks(infoPerangkat.serialNumber)}
                    className="text-[10px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-700"
                  >
                    {salinan === infoPerangkat.serialNumber ? t.id.perangkatDisalin : t.id.perangkatSalin}
                  </button>
                )}
              </span>
            </Baris>

            <Baris label={t.id.perangkatId}>
              <span className="text-[11px] font-mono text-gray-600 dark:text-gray-300">
                {infoPerangkat?.deviceId || t.id.perangkatKosong}
              </span>
            </Baris>

            <Baris label={t.id.perangkatStatus}>
              <span
                data-perangkat-status={infoPerangkat?.activated ? 'aktif' : 'belum'}
                className={`text-[11px] font-semibold px-2 py-1 rounded-lg ${
                  infoPerangkat?.activated
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                }`}
              >
                {infoPerangkat?.activated ? t.id.perangkatAktif : t.id.perangkatBelum}
              </span>
            </Baris>

            <Baris label={t.id.perangkatVersi}>
              <span className="text-[11px] font-mono text-slate-700 dark:text-slate-200">
                {infoPerangkat?.activationVersion || '-'}
              </span>
            </Baris>

            {/* Penjelasan kenapa kode aktivasi tidak muncul. Tanpa ini pengguna
                hanya melihat "Aktif" dan bingung karena dasbornya tidak pernah
                mengenal perangkat ini - padahal identitasnya memang tidak sah
                (MAC adaptor virtual yang sama di semua komputer). */}
            {infoPerangkat?.identityWarning && (
              <div
                data-perangkat-peringatan="1"
                className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 space-y-1"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                  {t.id.perangkatPeringatan}
                </p>
                <p className="text-[10px] leading-relaxed text-amber-700 dark:text-amber-300">
                  {infoPerangkat.identityWarning}
                </p>
              </div>
            )}

            <div className="pt-1 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  data-periksa-aktivasi="1"
                  onClick={periksaAktivasi}
                  disabled={periksaPerangkat}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-40"
                >
                  {periksaPerangkat ? t.id.perangkatMemeriksa : t.id.perangkatPeriksa}
                </button>
                <button
                  type="button"
                  data-identitas-baru="1"
                  onClick={() => {
                    if (window.confirm(t.id.perangkatIdentitasBaruKonfirmasi)) {
                      buatIdentitasBaru()
                    }
                  }}
                  disabled={periksaPerangkat}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg bg-amber-800 text-white font-semibold hover:bg-amber-900 disabled:opacity-40"
                >
                  {t.id.perangkatIdentitasBaru}
                </button>
                <button
                  type="button"
                  data-konsol-xiaozhi="1"
                  onClick={() => bukaKonsol(infoPerangkat?.consoleUrl)}
                  disabled={!infoPerangkat?.consoleUrl}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-semibold hover:bg-slate-900 disabled:opacity-40"
                >
                  {t.id.perangkatKonsol}
                </button>
              </div>

              {hasilPeriksa?.code && (
                <div
                  data-kode-aktivasi="1"
                  className="rounded-xl border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20 px-3 py-2 space-y-1"
                >
                  <p className="text-[10px] font-bold uppercase tracking-widest text-blue-500">
                    {hasilPeriksa.backup
                      ? t.id.perangkatKodeBaru
                      : t.id.perangkatKode}
                  </p>
                  <p className="text-lg font-mono font-bold text-blue-700 dark:text-blue-300 tracking-wider">
                    {hasilPeriksa.code}
                  </p>
                  <p className="text-[10px] text-blue-600/80 dark:text-blue-300/80 leading-relaxed">
                    {t.id.perangkatKodeHint}
                  </p>
                  {hasilPeriksa.backup && (
                    <p className="text-[10px] text-blue-600/70 dark:text-blue-300/70 leading-relaxed">
                      {t.id.perangkatCadangan}:{' '}
                      <span className="font-mono">{hasilPeriksa.backup}</span>
                    </p>
                  )}
                </div>
              )}

              {hasilPeriksa && !hasilPeriksa.code && (
                <p
                  data-hasil-periksa={hasilPeriksa.ok ? 'ok' : 'gagal'}
                  className="text-[10px] text-slate-600 dark:text-slate-300 leading-relaxed"
                >
                  {hasilPeriksa.ok
                    ? t.id.perangkatSudahTerdaftar
                    : hasilPeriksa.error || t.id.perangkatGagal}
                </p>
              )}

              <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.id.perangkatIdentitasBaruDesc}
              </p>
              <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.id.perangkatKonsolDesc}
              </p>
            </div>
          </div>
        </Kartu>

        <Kartu judul={t.id.logTitle}>
          <div className="px-5 pb-4 space-y-2">
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.id.logDesc}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={muatLog}
                className="text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-700 dark:bg-slate-700 text-white font-semibold hover:bg-slate-800"
              >
                {t.id.logRefresh}
              </button>
              {logJalur && (
                <span className="text-[10px] text-slate-600 dark:text-slate-300 truncate">
                  {logJalur}
                </span>
              )}
            </div>
            <pre className="text-[10px] leading-relaxed font-mono text-emerald-300 bg-slate-950 rounded-xl p-3 max-h-64 overflow-auto whitespace-pre-wrap break-all">
              {logMemuat
                ? t.id.logLoading
                : logBaris.length
                  ? logBaris.slice(-120).join('\n')
                  : t.id.logEmpty}
            </pre>
          </div>
        </Kartu>

        <Kartu judul={t.id.aboutApp}>
          <Baris label={t.id.version}>
            <span className="text-xs font-mono text-slate-700 dark:text-slate-200">
              {config?.version || '1.0.0'}
            </span>
          </Baris>
          <Baris label="Mesin AI">
            <span className="text-xs font-mono text-slate-700 dark:text-slate-200">py-xiaozhi</span>
          </Baris>
        </Kartu>

        {menyimpan && (
          <p className="text-center text-[11px] text-blue-500 font-medium">Menyimpan...</p>
        )}

        <p className="text-center text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
          {t.id.restartNote}
        </p>
      </div>
    </div>
  )
}

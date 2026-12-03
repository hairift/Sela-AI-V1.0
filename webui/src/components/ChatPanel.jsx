/**
 * Panel percakapan & komposer pesan SELA AI (kompatibel Desktop 2-kolom & Kios Potret).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ChatBubble from './ChatBubble'
import PapanAlat from './PapanAlat'
import { t } from '../lib/translations'
import { MAKS_PANJANG_TEKS, balasanUntuk, topikDari } from '../lib/percakapan'

const PROMPT_PEMBUKA = [
  { kategori: 'Kampus', teks: 'Program studi UCIC?' },
  { kategori: 'PMB', teks: 'Cara daftar di UCIC?' },
  { kategori: 'Biaya', teks: 'Biaya kuliah UCIC?' },
  { kategori: 'Lokasi', teks: 'Kontak dan lokasi UCIC?' },
]

export default function ChatPanel({
  pesan = [],
  onKirim,
  onRekam,
  onSesiBaru,
  onTutup,
  terbuka = true,
  stateAvatar = 'idle',
  merekam = false,
  terhubung = false,
  volume = 0,
  langkahAlat = [],
  lampiran = null,
  onHapusLampiran,
  isPortrait = false,
}) {
  const [nilai, setNilai] = useState('')
  const [fokus, setFokus] = useState(false)
  const [diBawah, setDiBawah] = useState(true)
  const [saranPeta, setSaranPeta] = useState({})

  const gulirRef = useRef(null)
  const chipRef = useRef(null)
  const inputRef = useRef(null)
  const diBawahRef = useRef(true)
  const terpakaiRef = useRef([])
  const rafRef = useRef(0)

  const cepat = useMemo(() => {
    const raw =
      Array.isArray(t.id.quickReplies) && t.id.quickReplies.length > 0
        ? t.id.quickReplies
        : PROMPT_PEMBUKA.map((p) => ({ label: p.kategori, text: p.teks }))
    return raw.map((q) =>
      typeof q === 'string'
        ? { label: q, text: q }
        : { label: String(q?.label || q?.text || ''), text: String(q?.text || q?.label || '') },
    )
  }, [])

  const gulirKeBawah = useCallback((halus = false) => {
    const el = gulirRef.current
    if (!el) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior: halus ? 'smooth' : 'auto',
    })
  }, [])

  useEffect(() => {
    if (diBawahRef.current) gulirKeBawah(false)
  }, [pesan, langkahAlat, isPortrait, gulirKeBawah])

  useEffect(() => {
    const el = gulirRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => {
      if (diBawahRef.current) gulirKeBawah(false)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [gulirKeBawah])

  const tanganiTumbuh = useCallback(() => {
    if (!diBawahRef.current) return
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => gulirKeBawah(false))
  }, [gulirKeBawah])

  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  const tanganiGulir = (e) => {
    const el = e.currentTarget
    const dekat = el.scrollHeight - el.scrollTop - el.clientHeight < 64
    diBawahRef.current = dekat
    setDiBawah(dekat)
  }

  const tanganiGeserManual = () => {
    const el = gulirRef.current
    if (!el) return
    const dekat = el.scrollHeight - el.scrollTop - el.clientHeight < 64
    diBawahRef.current = dekat
    setDiBawah(dekat)
  }

  const indeksJawabanTerakhir = useMemo(() => {
    for (let i = pesan.length - 1; i >= 0; i -= 1) {
      if (pesan[i]?.peran === 'assistant') return i
    }
    return -1
  }, [pesan])

  const teksPenggunaTerakhir = useMemo(() => {
    for (let i = pesan.length - 1; i >= 0; i -= 1) {
      if (pesan[i]?.peran === 'user') return pesan[i].teks || ''
    }
    return ''
  }, [pesan])

  useEffect(() => {
    if (indeksJawabanTerakhir < 0) return
    const m = pesan[indeksJawabanTerakhir]
    if (!m?.id || saranPeta[m.id]) return
    const topik = topikDari(`${teksPenggunaTerakhir} ${m.teks}`)
    const pilihan = balasanUntuk(topik, 3, terpakaiRef.current)
    terpakaiRef.current = [...terpakaiRef.current.slice(-12), ...pilihan.map((x) => x.text)]
    setSaranPeta((lama) => ({ ...lama, [m.id]: pilihan }))
  }, [indeksJawabanTerakhir, pesan, saranPeta, teksPenggunaTerakhir])

  const kirim = (e) => {
    e?.preventDefault?.()
    const teks = nilai.trim()
    if (!teks && !lampiran) return
    const payload = teks || 'Lihat foto kamera ini'
    setNilai('')
    onKirim?.(payload.slice(0, MAKS_PANJANG_TEKS))
    inputRef.current?.focus()
  }

  const kirimCepat = useCallback(
    (teks) => {
      if (!teks || !terhubung) return
      onKirim?.(String(teks).slice(0, MAKS_PANJANG_TEKS))
    },
    [onKirim, terhubung],
  )

  const geserChip = (arah) =>
    chipRef.current?.scrollBy({ left: arah * 160, behavior: 'smooth' })

  const sedangMendengar = merekam && stateAvatar !== 'speaking'
  const sisa = MAKS_PANJANG_TEKS - nilai.length
  const hampirPenuh = sisa <= 4
  const sedangBekerja = langkahAlat.length > 0
  const adaIsi = Boolean(nilai.trim() || lampiran)

  if (!terbuka) {
    return (
      <div className="shrink-0 flex justify-center sm:justify-end p-3">
        <button
          type="button"
          onClick={() => onTutup?.(false)}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#131b2e] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-sm font-semibold shadow-md hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
        >
          <svg
            className="w-4 h-4 text-blue-700 dark:text-blue-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>Buka Panel Obrolan ({pesan.length})</span>
        </button>
      </div>
    )
  }

  return (
    <section
      aria-label="Panel percakapan"
      className={`flex flex-col min-h-0 bg-white dark:bg-[#0f172a] ${
        isPortrait
          ? 'flex-1 rounded-t-2xl border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]'
          : 'h-full border-l border-slate-200 dark:border-slate-800'
      }`}
    >
      {/* Header panel */}
      <div className="shrink-0 h-12 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/60">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate">
            Percakapan
          </h2>
          {pesan.length > 0 && (
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              {pesan.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {pesan.length > 0 && (
            <button
              type="button"
              onClick={onSesiBaru}
              title="Mulai sesi percakapan baru"
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              Sesi Baru
            </button>
          )}
          <button
            type="button"
            onClick={() => onTutup?.(true)}
            aria-label="Tutup panel obrolan"
            title="Sembunyikan panel obrolan"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Daftar pesan atau keadaan awal */}
      <div
        ref={gulirRef}
        onScroll={tanganiGulir}
        onWheel={tanganiGeserManual}
        onTouchMove={tanganiGeserManual}
        className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-2 bg-[#f6f7fb] dark:bg-[#0b101b]"
      >
        {pesan.length === 0 ? (
          <div className={`min-h-full flex flex-col justify-center max-w-md mx-auto ${isPortrait ? 'py-1' : 'py-4'}`}>
            <div className={`rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b2e] shadow-sm ${isPortrait ? 'p-3.5' : 'p-5'}`}>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                Layanan Informasi UCIC
              </p>
              <h3 className={`mt-1 font-bold text-slate-900 dark:text-slate-50 leading-snug ${isPortrait ? 'text-base' : 'text-lg'}`}>
                Halo, saya SELA. Ada yang bisa saya bantu hari ini?
              </h3>
              <p className={`mt-1 text-slate-600 dark:text-slate-300 leading-relaxed ${isPortrait ? 'text-xs' : 'text-sm'}`}>
                Tanyakan langsung lewat mikrofon atau pilih topik kampus di bawah ini.
              </p>

              <div className={`grid gap-2 ${isPortrait ? 'mt-2.5 grid-cols-2' : 'mt-4 grid-cols-1 sm:grid-cols-2'}`}>
                {PROMPT_PEMBUKA.map((item) => (
                  <button
                    key={item.teks}
                    type="button"
                    disabled={!terhubung}
                    onClick={() => kirimCepat(item.teks)}
                    className={`text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 hover:border-blue-600 dark:hover:border-blue-400 hover:bg-blue-50/70 dark:hover:bg-blue-950/50 transition-colors disabled:opacity-50 ${isPortrait ? 'p-2.5' : 'p-3'}`}
                  >
                    <span className="block text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                      {item.kategori}
                    </span>
                    <span className="block mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                      {item.teks}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {pesan.map((m, i) => {
              const adalahTerakhir = i === indeksJawabanTerakhir
              const isLoading = Boolean(m.memuat)
              const saran = adalahTerakhir && !isLoading ? saranPeta[m.id] || [] : []
              return (
                <ChatBubble
                  key={m.id || i}
                  role={m.peran}
                  text={m.teks}
                  gambar={m.gambar}
                  isLoading={isLoading}
                  isSpeaking={adalahTerakhir && stateAvatar === 'speaking'}
                  volume={adalahTerakhir ? volume : 0}
                  mengetik={m.peran === 'assistant' && !m.memuat && Boolean(m.animasi ?? true)}
                  saran={saran}
                  onSaran={kirimCepat}
                  onTumbuh={tanganiTumbuh}
                />
              )
            })}
            {sedangBekerja && <PapanAlat langkah={langkahAlat} label={t.id.toolWorking} />}
          </>
        )}
      </div>

      {/* Tombol lompat ke bawah saat menggulir ke atas */}
      {!diBawah && pesan.length > 0 && (
        <div className="relative h-0 flex justify-center">
          <button
            type="button"
            onClick={() => {
              diBawahRef.current = true
              setDiBawah(true)
              gulirKeBawah(true)
            }}
            aria-label="Gulir ke pesan terbaru"
            className="absolute -top-10 z-10 px-3 py-1.5 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-md flex items-center gap-1"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
            <span>Pesan terbaru</span>
          </button>
        </div>
      )}

      {/* Chip pertanyaan cepat saat percakapan aktif */}
      {pesan.length > 0 && (
        <div className="shrink-0 px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => geserChip(-1)}
            aria-label="Sebelumnya"
            className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>

          <div ref={chipRef} className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {cepat.map((item) => (
              <button
                key={item.text}
                type="button"
                disabled={!terhubung}
                onClick={() => kirimCepat(item.text)}
                className="shrink-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-600 dark:hover:border-blue-400 hover:text-blue-800 dark:hover:text-blue-200 transition-colors disabled:opacity-50"
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => geserChip(1)}
            aria-label="Berikutnya"
            className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>
        </div>
      )}

      {/* Lampiran foto kamera */}
      {lampiran && (
        <div
          data-lampiran="1"
          className="shrink-0 px-3 pt-2 bg-white dark:bg-[#0f172a] border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5"
        >
          <img
            src={lampiran}
            alt={t.id.photoAttached}
            className="w-12 h-12 rounded-lg object-cover border border-slate-300 dark:border-slate-600"
          />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {t.id.photoAttached}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              {t.id.photoAskHint}
            </p>
          </div>
          <button
            type="button"
            onClick={onHapusLampiran}
            aria-label={t.id.photoRemove}
            className="px-2 py-1 rounded-lg text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60"
          >
            Hapus
          </button>
        </div>
      )}

      {/* Komposer input teks */}
      <form
        onSubmit={kirim}
        className="safe-bottom shrink-0 p-3 bg-white dark:bg-[#0f172a] border-t border-slate-200 dark:border-slate-800"
      >
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 transition-colors bg-[#f6f7fb] dark:bg-[#131b2e] ${
            fokus
              ? 'border-blue-700 dark:border-blue-400'
              : 'border-slate-200 dark:border-slate-700'
          }`}
        >
          <input
            ref={inputRef}
            id="kolom-pesan"
            type="text"
            value={nilai}
            maxLength={MAKS_PANJANG_TEKS}
            onFocus={() => setFokus(true)}
            onBlur={() => setFokus(false)}
            onChange={(e) => setNilai(e.target.value)}
            placeholder="Ketik pertanyaan singkat…"
            disabled={!terhubung}
            aria-label="Ketik pertanyaan untuk SELA"
            className="flex-1 min-w-0 py-1.5 bg-transparent text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
          />

          <span
            id="batas-teks"
            title={t.id.textLimitHint}
            className={`text-[11px] font-mono font-semibold shrink-0 ${
              hampirPenuh
                ? 'text-amber-800 dark:text-amber-300'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {nilai.length}/{MAKS_PANJANG_TEKS}
          </span>

          {isPortrait && onRekam && (
            <button
              type="button"
              onClick={onRekam}
              disabled={!terhubung}
              aria-label={sedangMendengar ? 'Kirim suara' : 'Rekam suara'}
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                sedangMendengar
                  ? 'bg-red-700 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-600'
              }`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              </svg>
            </button>
          )}

          <button
            id="tombol-kirim"
            type="submit"
            disabled={!terhubung || !adaIsi}
            aria-label="Kirim pesan"
            className="h-9 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-45 transition-colors"
          >
            <span>Kirim</span>
            <svg
              className="w-3.5 h-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M22 2L11 13" />
              <path d="M22 2l-7 20-4-9-9-4 20-7z" />
            </svg>
          </button>
        </div>
        <p className="mt-1 px-1 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
          <span>Pertanyaan panjang bisa disampaikan langsung lewat mikrofon.</span>
        </p>
      </form>
    </section>
  )
}

/**
 * Gerbang kata sandi admin untuk melindungi halaman Pengaturan dari akses kios publik.
 * Kata sandi diverifikasi penuh di sisi server (/api/admin/verifikasi).
 */

import { useCallback, useEffect, useState } from 'react'

const KUNCI_SIMPAN = 'sela-admin-terbuka'

export default function GerbangAdmin({ children, onBack }) {
  const [terbuka, setTerbuka] = useState(false)
  const [memeriksa, setMemeriksa] = useState(true)
  const [sandi, setSandi] = useState('')
  const [memverifikasi, setMemverifikasi] = useState(false)
  const [galat, setGalat] = useState('')

  useEffect(() => {
    try {
      setTerbuka(sessionStorage.getItem(KUNCI_SIMPAN) === '1')
    } catch (_) {
      setTerbuka(false)
    } finally {
      setMemeriksa(false)
    }
  }, [])

  const kirim = useCallback(
    async (e) => {
      e?.preventDefault?.()
      if (!sandi || memverifikasi) return
      setMemverifikasi(true)
      setGalat('')
      try {
        const r = await fetch('/api/admin/verifikasi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sandi }),
        })
        const data = await r.json().catch(() => ({}))
        if (data.ok) {
          try {
            sessionStorage.setItem(KUNCI_SIMPAN, '1')
          } catch (_) {
            // abaikan
          }
          setTerbuka(true)
        } else {
          setGalat(data.error || 'Kata sandi salah. Silakan coba kembali.')
        }
      } catch (_) {
        setGalat('Gagal menghubungi server lokal aplikasi.')
      } finally {
        setMemverifikasi(false)
      }
    },
    [sandi, memverifikasi],
  )

  if (memeriksa) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#f6f7fb] dark:bg-[#0b101b]">
        <p className="text-sm text-slate-600 dark:text-slate-300">Memeriksa akses admin…</p>
      </div>
    )
  }

  if (terbuka) return children

  return (
    <div className="flex-1 overflow-y-auto bg-[#f6f7fb] dark:bg-[#0b101b] flex items-center justify-center p-4">
      <form
        onSubmit={kirim}
        className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b2e] p-6 shadow-md space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0">
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Akses Admin Diperlukan
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Masukkan kata sandi pengelola untuk membuka pengaturan.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sandi-admin-input"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Kata Sandi Admin
          </label>
          <input
            id="sandi-admin-input"
            type="password"
            value={sandi}
            onChange={(e) => setSandi(e.target.value)}
            placeholder="Masukkan kata sandi…"
            autoFocus
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400"
          />
        </div>

        {galat && (
          <p
            role="alert"
            className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2"
          >
            {galat}
          </p>
        )}

        <button
          type="submit"
          disabled={!sandi || memverifikasi}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {memverifikasi ? 'Memeriksa…' : 'Buka Pengaturan'}
        </button>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Tutup gerbang admin"
            className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Batal & Kembali ke Beranda
          </button>
        )}
      </form>
    </div>
  )
}

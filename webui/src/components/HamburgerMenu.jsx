/**
 * Laci menu samping SELA AI (riwayat sesi, bantuan, pengaturan admin).
 */

import { useEffect, useRef } from 'react'

export default function HamburgerMenu({
  isOpen,
  onClose,
  sesi = [],
  sesiAktif = 'live',
  onSesiBaru,
  onPilihSesi,
  onHapusSesi,
  onOpenSettings,
  onOpenHelp,
}) {
  const closeBtnRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return undefined
    closeBtnRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        id="menu-samping"
        role="dialog"
        aria-modal="true"
        aria-label="Menu utama SELA AI"
        className="relative z-10 w-80 max-w-[88vw] h-full bg-white dark:bg-[#0f172a] border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col animate-slide-in-left"
      >
        {/* Kepala laci */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50">SELA AI</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Asisten Kampus UCIC
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tombol Percakapan Baru */}
        <div className="p-3 border-b border-slate-200 dark:border-slate-800">
          <button
            id="tombol-sesi-baru"
            type="button"
            onClick={() => {
              onSesiBaru?.()
              onClose?.()
            }}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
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
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>Percakapan Baru</span>
          </button>
        </div>

        {/* Daftar riwayat sesi */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          <p className="px-2 pb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Riwayat Sesi
          </p>

          <button
            type="button"
            onClick={() => {
              onPilihSesi?.('live')
              onClose?.()
            }}
            className={`w-full text-left min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium transition-colors flex items-center justify-between ${
              sesiAktif === 'live'
                ? 'bg-blue-50 text-blue-900 border border-blue-200 dark:bg-blue-950/70 dark:text-blue-100 dark:border-blue-800'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className="truncate">Sesi Aktif Sekarang</span>
          </button>

          {sesi.length === 0 ? (
            <p className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
              Belum ada arsip percakapan sebelumnya.
            </p>
          ) : (
            sesi.map((item) => {
              const aktif = sesiAktif === item.id
              return (
                <div
                  key={item.id}
                  className={`group flex items-center gap-1 rounded-xl border transition-colors ${
                    aktif
                      ? 'bg-blue-50 border-blue-200 dark:bg-blue-950/70 dark:border-blue-800'
                      : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onPilihSesi?.(item.id)
                      onClose?.()
                    }}
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 text-left text-sm font-medium text-slate-800 dark:text-slate-100 truncate"
                  >
                    {item.judul || 'Percakapan tersimpan'}
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus sesi"
                    onClick={() => onHapusSesi?.(item.id)}
                    className="w-9 h-9 mr-1 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 shrink-0"
                  >
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                    </svg>
                  </button>
                </div>
              )
            })
          )}
        </div>

        {/* Navigasi bawah & kredit pengembang */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <button
            id="tombol-bantuan"
            type="button"
            onClick={onOpenHelp}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
          >
            <svg
              className="w-[18px] h-[18px] text-slate-600 dark:text-slate-300 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span>Bantuan & Panduan</span>
          </button>

          <button
            id="tombol-pengaturan"
            type="button"
            onClick={onOpenSettings}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
          >
            <svg
              className="w-[18px] h-[18px] text-slate-600 dark:text-slate-300 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>Pengaturan Sistem</span>
          </button>

          <div className="pt-2 px-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800">
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              Universitas Catur Insan Cendekia
            </p>
            <p>Karya Muhammad Arif Triyana</p>
          </div>
        </div>
      </aside>
    </div>
  )
}

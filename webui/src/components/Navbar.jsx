/**
 * Bilah navigasi atas SELA AI (kompatibel mode Desktop 1280px+ & Kios Potret 390px+).
 */

export default function Navbar({
  onMenuClick,
  theme,
  setTheme,
  terhubung,
  aiTerhubung,
  aiStandby = false,
  statusTeks = '',
  onReconnect,
}) {
  const isDark = theme === 'dark'

  const statusMeta = (() => {
    if (!terhubung) {
      return {
        label: 'Menyambung…',
        pillClass:
          'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
        dotClass: 'bg-amber-600 dark:bg-amber-400',
        spin: true,
        clickable: true,
      }
    }
    if (aiTerhubung) {
      return {
        label: aiStandby ? 'Siap' : 'Terhubung',
        pillClass:
          'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700',
        dotClass: 'bg-emerald-600 dark:bg-emerald-400',
        spin: false,
        clickable: false,
      }
    }
    const sedangPulih = /menyambung|memulihkan|menunggu/i.test(statusTeks || '')
    if (sedangPulih) {
      return {
        label: 'Menyambung…',
        pillClass:
          'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
        dotClass: 'bg-amber-600 dark:bg-amber-400',
        spin: true,
        clickable: true,
      }
    }
    return {
      label: 'Sambung ulang',
      pillClass:
        'bg-red-50 text-red-900 border-red-300 hover:bg-red-100 dark:bg-red-950/75 dark:text-red-200 dark:border-red-700',
      dotClass: 'bg-red-600 dark:bg-red-400',
      spin: false,
      clickable: true,
    }
  })()

  return (
    <header className="safe-top shrink-0 z-30 h-12 sm:h-14 px-3 sm:px-5 bg-white/95 dark:bg-[#0f172a]/95 border-b border-slate-200 dark:border-slate-800 backdrop-blur-sm flex items-center justify-between gap-2">
      {/* Kiri: Tombol menu + Identitas SELA UCIC */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          id="hamburger-btn"
          type="button"
          onClick={onMenuClick}
          aria-label="Buka menu"
          className="w-10 h-10 -ml-1 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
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
            <path d="M4 7h16M4 12h16M4 17h12" />
          </svg>
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-lg bg-blue-700 dark:bg-blue-600 text-white font-bold text-xs tracking-wider flex items-center justify-center shrink-0 shadow-sm"
          >
            SL
          </div>
          <div className="min-w-0 leading-tight">
            <div className="flex items-baseline gap-2">
              <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
                SELA AI
              </span>
              <span className="hidden md:inline-block text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                Asisten Kampus UCIC Cirebon
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Kanan: Badge koneksi + Ganti tema */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {statusMeta.clickable && onReconnect ? (
          <button
            id="status-koneksi-badge"
            type="button"
            onClick={onReconnect}
            title={statusTeks || 'Klik untuk menyambungkan ulang'}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${statusMeta.pillClass}`}
          >
            {statusMeta.spin ? (
              <svg
                className="w-3 h-3 animate-spin shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-6.22-8.56" />
              </svg>
            ) : (
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.dotClass}`} aria-hidden="true" />
            )}
            <span>{statusMeta.label}</span>
          </button>
        ) : (
          <div
            id="status-koneksi-badge"
            title={statusTeks || statusMeta.label}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border text-[11px] sm:text-xs font-semibold whitespace-nowrap ${statusMeta.pillClass}`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.dotClass}`} aria-hidden="true" />
            <span>{statusMeta.label}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-label="Ganti tema"
          title={isDark ? 'Beralih ke tema terang' : 'Beralih ke tema gelap'}
          className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0"
        >
          {isDark ? (
            <svg
              className="w-[18px] h-[18px]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg
              className="w-[18px] h-[18px]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>
      </div>
    </header>
  )
}

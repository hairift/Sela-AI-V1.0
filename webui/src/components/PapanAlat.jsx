/**
 * Papan status langkah alat MCP (saat SELA memeriksa data kampus, cuaca, atau pencarian web).
 */

export default function PapanAlat({ langkah = [], label = 'Sedang bekerja' }) {
  if (!Array.isArray(langkah) || langkah.length === 0) return null

  return (
    <div
      data-alat="1"
      className="animate-fade-in mb-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/90 px-3.5 py-2.5 shadow-sm"
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span
          className="inline-block w-3.5 h-3.5 rounded-full border-2 border-blue-600 dark:border-blue-400 border-t-transparent animate-spin"
          aria-hidden="true"
        />
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          {label}
        </span>
      </div>

      <ul className="space-y-1 pl-5">
        {langkah.map((item, idx) => {
          const isLast = idx === langkah.length - 1
          return (
            <li
              key={item.id || idx}
              className={`text-xs flex items-center gap-2 ${
                isLast
                  ? 'font-medium text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <span
                className={`inline-block w-1.5 h-1.5 rounded-sm ${
                  isLast ? 'bg-blue-600 dark:bg-blue-400' : 'bg-emerald-600 dark:bg-emerald-400'
                }`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

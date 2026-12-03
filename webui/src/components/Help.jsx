/**
 * Halaman Bantuan & Panduan SELA AI (layout editorial kontras tinggi, bebas slop).
 */

import { t } from '../lib/translations'

const PANDUAN = [
  {
    judul: t.id.helpVoiceTitle,
    isi: t.id.helpVoiceBody,
  },
  {
    judul: t.id.helpTextTitle,
    isi: t.id.helpTextBody,
  },
  {
    judul: t.id.helpTopicsTitle,
    isi: t.id.helpTopicsBody,
  },
  {
    judul: t.id.helpInterruptTitle,
    isi: t.id.helpInterruptBody,
  },
  {
    judul: t.id.helpTroubleTitle,
    isi: t.id.helpTroubleBody,
  },
  {
    judul: 'Speaker Eksternal, TV HDMI, & Bluetooth',
    isi: 'Bawaan sistem kini mengikuti perangkat pemutaran OS secara otomatis. Sambungkan TV HDMI atau speaker Bluetooth sebelum atau saat aplikasi berjalan, atau pilih manual di menu Pengaturan > Suara & Mikrofon.',
  },
]

export default function Help({ onBack }) {
  return (
    <div className="flex-1 overflow-y-auto bg-[#f6f7fb] dark:bg-[#0b101b]">
      {/* Header lengket */}
      <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#0f172a]/95 border-b border-slate-200 dark:border-slate-800 backdrop-blur-sm">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label={t.id.back}
            className="w-10 h-10 -ml-1 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
          </button>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-50 leading-tight">
              {t.id.helpTitle}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-tight">
              {t.id.helpSubtitle}
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Ringkasan Cepat */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b2e] p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
            Mulai Menggunakan SELA AI
          </h2>
          <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            SELA melayani pertanyaan seputar program studi, biaya kuliah, pendaftaran PMB, fasilitas kampus UCIC Cirebon, lokasi, hingga cuaca terkini lewat suara dua arah maupun pesan teks.
          </p>

          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-700/80">
            {PANDUAN.map((item, idx) => (
              <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {idx + 1}. {item.judul}
                </h3>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {item.isi}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Pintasan Papan Tik */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b2e] p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50 mb-3">
            {t.id.helpShortcuts}
          </h2>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-700 dark:text-slate-200">{t.id.shortcutMic}</span>
              <kbd className="px-2.5 py-1 text-xs font-mono font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100">
                Space / Ctrl+J
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-700 dark:text-slate-200">{t.id.shortcutSend}</span>
              <kbd className="px-2.5 py-1 text-xs font-mono font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100">
                Enter
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-700 dark:text-slate-200">{t.id.shortcutEsc}</span>
              <kbd className="px-2.5 py-1 text-xs font-mono font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100">
                Esc
              </kbd>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

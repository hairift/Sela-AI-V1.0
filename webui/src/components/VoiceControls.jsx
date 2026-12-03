/**
 * Dok kontrol suara SELA AI (ditempatkan di wadah solid berkontras tinggi
 * agar selalu terbaca jelas di atas panggung 3D baik mode Terang maupun Gelap).
 */

export default function VoiceControls({
  stateAvatar,
  merekam,
  modeOtomatis = false,
  onRekam,
  terhubung,
  aiTerhubung = false,
  isPortrait = false,
}) {
  const sedangBicara = stateAvatar === 'speaking'
  const sedangProses = stateAvatar === 'thinking'

  const meta = (() => {
    if (sedangBicara) {
      return {
        judul: 'Hentikan suara',
        subjudul: modeOtomatis
          ? 'SELA sedang bicara - otomatis dengar lagi setelah selesai'
          : 'SELA sedang bicara - tekan untuk menghentikan',
        btnClass:
          'bg-amber-600 hover:bg-amber-700 text-white border-amber-700 shadow-sm',
        aria: 'Hentikan SELA berbicara',
        ikon: 'stop',
      }
    }
    if (merekam) {
      return modeOtomatis
        ? {
            judul: 'Mendengarkan…',
            subjudul: isPortrait
              ? 'Otomatis kirim saat diam (klik untuk berhenti)'
              : 'Mendengarkan... otomatis kirim saat diam (klik untuk berhenti)',
            btnClass:
              'bg-red-700 hover:bg-red-800 text-white border-red-800 shadow-sm',
            aria: 'Hentikan percakapan suara otomatis',
            ikon: 'stop',
          }
        : {
            judul: 'Kirim suara',
            subjudul: 'Sedang merekam - tekan lagi untuk kirim',
            btnClass:
              'bg-red-700 hover:bg-red-800 text-white border-red-800 shadow-sm',
            aria: 'Hentikan rekaman dan kirim',
            ikon: 'send',
          }
    }
    if (sedangProses) {
      return {
        judul: 'Memproses…',
        subjudul: 'SELA sedang menyusun jawaban',
        btnClass:
          'bg-slate-700 hover:bg-slate-800 text-white border-slate-800',
        aria: 'Mulai bicara',
        ikon: 'wait',
      }
    }
    return {
      judul: 'Bicara',
      subjudul:
        aiTerhubung || terhubung
          ? modeOtomatis
            ? isPortrait
              ? 'Klik sekali bicara (otomatis)'
              : 'Klik sekali untuk bicara (otomatis kirim & lanjut dengar)'
            : 'Klik untuk berbicara'
          : 'Menunggu sambungan siap',
      btnClass:
        'bg-blue-700 hover:bg-blue-800 text-white border-blue-800 shadow-sm',
      aria: 'Mulai merekam suara',
      ikon: 'mic',
    }
  })()

  return (
    <div
      className={`w-full flex justify-center ${
        isPortrait ? 'px-3 pb-2' : 'px-4 pb-4'
      }`}
    >
      <div className="inline-flex items-center gap-3 px-3.5 py-2 rounded-2xl bg-white/95 dark:bg-[#131b2e]/95 border border-slate-200 dark:border-slate-700 shadow-lg backdrop-blur-sm max-w-full">
        <button
          id="tombol-suara"
          type="button"
          onClick={onRekam}
          disabled={!terhubung}
          aria-label={meta.aria}
          aria-pressed={Boolean(merekam)}
          className={`inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl border text-sm font-semibold transition-colors shrink-0 disabled:opacity-50 ${meta.btnClass}`}
        >
          {meta.ikon === 'stop' ? (
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : meta.ikon === 'send' ? (
            <svg
              className="w-4 h-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M22 2L11 13" />
              <path d="M22 2l-7 20-4-9-9-4 20-7z" />
            </svg>
          ) : meta.ikon === 'wait' ? (
            <svg
              className="w-4 h-4 shrink-0 animate-spin"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-6.22-8.56" />
            </svg>
          ) : (
            <svg
              className="w-4 h-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          )}
          <span>{meta.judul}</span>
        </button>

        <div className="min-w-0 pr-1">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200 leading-snug">
            {meta.subjudul}
          </p>
          {!isPortrait && (
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight mt-0.5">
              Tekan <kbd className="px-1 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600">Spasi</kbd> di mode suara
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

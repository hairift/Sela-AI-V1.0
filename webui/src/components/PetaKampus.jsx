/**
 * Kartu peta interaktif Universitas Catur Insan Cendekia (UCIC Cirebon).
 */

import { useMemo } from 'react'
import { KAMPUS } from '../lib/percakapan'
import { t } from '../lib/translations'

function koordinatDariTautan(text = '') {
  const mAt = String(text).match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (mAt) {
    return { lat: parseFloat(mAt[1]), lon: parseFloat(mAt[2]) }
  }
  const mQ = String(text).match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (mQ) {
    return { lat: parseFloat(mQ[1]), lon: parseFloat(mQ[2]) }
  }
  return null
}

export default function PetaKampus({ text = '', judul = KAMPUS.nama }) {
  const titik = useMemo(
    () => koordinatDariTautan(text) || { lat: KAMPUS.lat, lon: KAMPUS.lon },
    [text],
  )

  const delta = 0.004
  const bbox = [
    (titik.lon - delta).toFixed(6),
    (titik.lat - delta).toFixed(6),
    (titik.lon + delta).toFixed(6),
    (titik.lat + delta).toFixed(6),
  ].join('%2C')

  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${titik.lat}%2C${titik.lon}`
  const petaUrl = `https://www.openstreetmap.org/?mlat=${titik.lat}&mlon=${titik.lon}#map=17/${titik.lat}/${titik.lon}`
  const ruteUrl = `https://www.google.com/maps/dir/?api=1&destination=${titik.lat},${titik.lon}`

  return (
    <div
      data-peta="1"
      className="mt-2.5 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm"
    >
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-50 truncate">
            {judul}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
            {KAMPUS.alamat}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={ruteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white transition-colors"
          >
            {t.id.mapRoute}
          </a>
          <a
            href={petaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {t.id.mapOpen}
          </a>
        </div>
      </div>

      <div className="relative h-44 w-full bg-slate-100 dark:bg-slate-800">
        <iframe
          title={t.id.mapTitle}
          src={embedUrl}
          className="w-full h-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </div>
  )
}

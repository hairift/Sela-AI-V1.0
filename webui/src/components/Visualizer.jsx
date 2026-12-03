/**
 * Visualizer suara ringkas untuk kondisi "SELA sedang bicara" di dalam gelembung.
 */

const BAR_WEIGHTS = [0.42, 0.72, 0.96, 0.6, 1.0, 0.76, 0.92, 0.56, 0.44]

export default function Visualizer({ volume = 0, label = '' }) {
  const level = Math.max(0.18, Math.min(1, Number(volume) || 0.28))

  return (
    <div
      data-visualizer="1"
      role="status"
      aria-label={label || 'SELA sedang bicara'}
      className="flex items-center gap-2.5 py-1"
    >
      <div className="flex items-end gap-1 h-6" aria-hidden="true">
        {BAR_WEIGHTS.map((w, idx) => {
          const px = Math.round(6 + w * level * 18)
          return (
            <span
              key={idx}
              style={{ height: `${px}px` }}
              className="w-1 rounded-full bg-gradient-to-t from-blue-700 to-blue-500 dark:from-blue-500 dark:to-sky-300 transition-[height] duration-75"
            />
          )
        })}
      </div>
      {label && (
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {label}
        </span>
      )}
    </div>
  )
}

import { Scissors, Crosshair } from 'lucide-react'
import { formatTime, parseTimeInput } from '../../utils/time'

export function TrimPanel({
  duration,
  currentTime,
  trimRange,
  onTrimRangeChange,
  onSeek,
  onExportTrim,
  disabled,
  isProcessing,
}) {
  const safeDuration = Math.max(0.1, duration || 0)
  const clipDuration = Math.max(0, trimRange.end - trimRange.start)

  const setStart = (val) => {
    const clamped = Math.max(0, Math.min(val, Math.max(0, trimRange.end - 0.1)))
    onTrimRangeChange({ start: Number(clamped.toFixed(2)), end: trimRange.end })
    onSeek(clamped)
  }

  const setEnd = (val) => {
    const clamped = Math.min(safeDuration, Math.max(val, trimRange.start + 0.1))
    onTrimRangeChange({ start: trimRange.start, end: Number(clamped.toFixed(2)) })
    onSeek(clamped)
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-white">Recorte rápido (Trim)</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#8C96A6]">
          Define los puntos exactos de inicio y fin sincronizados con el reproductor para exportar
          solo el segmento seleccionado.
        </p>
      </div>

      {/* Start Time */}
      <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
        <div className="flex items-center justify-between">
          <label htmlFor="trim-start-input" className="text-xs font-medium text-[#C8D0DC]">
            Tiempo de inicio
          </label>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setStart(currentTime)}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#181D26] px-2 py-1 text-[11px] text-amber-400 transition-colors hover:border-amber-500/40 disabled:opacity-40"
          >
            <Crosshair className="h-3 w-3" />
            Usar tiempo actual ({formatTime(currentTime)})
          </button>
        </div>

        <div className="flex items-center gap-3">
          <input
            id="trim-start-input"
            type="number"
            min={0}
            max={Math.max(0, trimRange.end - 0.1)}
            step={0.1}
            disabled={disabled}
            value={trimRange.start}
            onChange={(e) => setStart(parseTimeInput(e.target.value))}
            className="w-24 rounded-lg border border-white/12 bg-[#141820] px-2.5 py-1.5 font-mono text-xs text-white focus:border-amber-500 focus:outline-none disabled:opacity-40"
          />
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.05}
            disabled={disabled}
            value={trimRange.start}
            onChange={(e) => setStart(Number(e.target.value))}
            className="studio-slider flex-1"
          />
        </div>
      </div>

      {/* End Time */}
      <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
        <div className="flex items-center justify-between">
          <label htmlFor="trim-end-input" className="text-xs font-medium text-[#C8D0DC]">
            Tiempo de fin
          </label>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setEnd(currentTime)}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#181D26] px-2 py-1 text-[11px] text-amber-400 transition-colors hover:border-amber-500/40 disabled:opacity-40"
          >
            <Crosshair className="h-3 w-3" />
            Usar tiempo actual ({formatTime(currentTime)})
          </button>
        </div>

        <div className="flex items-center gap-3">
          <input
            id="trim-end-input"
            type="number"
            min={trimRange.start + 0.1}
            max={safeDuration}
            step={0.1}
            disabled={disabled}
            value={trimRange.end}
            onChange={(e) => setEnd(parseTimeInput(e.target.value))}
            className="w-24 rounded-lg border border-white/12 bg-[#141820] px-2.5 py-1.5 font-mono text-xs text-white focus:border-amber-500 focus:outline-none disabled:opacity-40"
          />
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.05}
            disabled={disabled}
            value={trimRange.end}
            onChange={(e) => setEnd(Number(e.target.value))}
            className="studio-slider flex-1"
          />
        </div>
      </div>

      {/* Segment Summary */}
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3 text-center">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">Inicio</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-white">
            {formatTime(trimRange.start)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">Fin</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-white">
            {formatTime(trimRange.end)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">Duración</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-amber-400">
            {formatTime(clipDuration)}
          </p>
        </div>
      </div>

      <button
        id="btn-export-trim"
        type="button"
        disabled={disabled || isProcessing || clipDuration < 0.1}
        onClick={onExportTrim}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Scissors className="h-4 w-4" />
        Exportar segmento recortado
      </button>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Scissors, Crosshair, Zap } from 'lucide-react'
import { formatTime, parseTimeInput } from '../../utils/time'

function TrimTimeInput({ id, value, disabled, onCommit }) {
  const [draft, setDraft] = useState(formatTime(value))

  useEffect(() => {
    setDraft(formatTime(value))
  }, [value])

  const commit = () => {
    const parsed = parseTimeInput(draft)
    onCommit(parsed)
    setDraft(formatTime(parsed))
  }

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      disabled={disabled}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      placeholder="00:00.0"
      className="w-28 rounded-lg border border-white/12 bg-[#141820] px-2.5 py-1.5 font-mono text-xs text-white focus:border-amber-500 focus:outline-none disabled:opacity-40"
    />
  )
}

export function TrimPanel({
  duration,
  currentTime,
  trimRange,
  onTrimRangeChange,
  fastCopy,
  onFastCopyChange,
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
          Define inicio y fin en <span className="font-mono text-[#C8D0DC]">MM:SS</span> o segundos
          sincronizados con el reproductor. Admite videos largos (25+ min) vía lectura directa.
        </p>
      </div>

      {/* Start Time */}
      <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
        <div className="flex items-center justify-between gap-2">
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
            Usar actual ({formatTime(currentTime)})
          </button>
        </div>

        <div className="flex items-center gap-3">
          <TrimTimeInput
            id="trim-start-input"
            value={trimRange.start}
            disabled={disabled}
            onCommit={setStart}
          />
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={duration > 300 ? 0.5 : 0.05}
            disabled={disabled}
            value={trimRange.start}
            onChange={(e) => setStart(Number(e.target.value))}
            className="studio-slider flex-1"
          />
        </div>
      </div>

      {/* End Time */}
      <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
        <div className="flex items-center justify-between gap-2">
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
            Usar actual ({formatTime(currentTime)})
          </button>
        </div>

        <div className="flex items-center gap-3">
          <TrimTimeInput
            id="trim-end-input"
            value={trimRange.end}
            disabled={disabled}
            onCommit={setEnd}
          />
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={duration > 300 ? 0.5 : 0.05}
            disabled={disabled}
            value={trimRange.end}
            onChange={(e) => setEnd(Number(e.target.value))}
            className="studio-slider flex-1"
          />
        </div>
      </div>

      {/* Ultra-fast stream copy toggle for long videos */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1015] p-3">
        <label className="flex cursor-pointer items-start gap-2.5">
          <input
            id="chk-trim-fast-copy"
            type="checkbox"
            checked={Boolean(fastCopy)}
            onChange={(e) => onFastCopyChange?.(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-white/20 accent-amber-500"
          />
          <div className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              Modo ultrarrápido sin re-codificar
            </span>
            <span className="mt-0.5 block text-[11px] text-[#8C96A6]">
              Recomendado para videos largos (10–60 min): corta en segundos usando casi cero RAM.
            </span>
          </div>
        </label>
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

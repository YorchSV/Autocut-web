import { AudioLines, RefreshCw } from 'lucide-react'
import { formatTime } from '../../utils/time'

export function SilencePanel({
  thresholdDb,
  minSilenceDuration,
  onThresholdChange,
  onMinSilenceChange,
  silenceAnalysis,
  isAnalyzing,
  onReanalyze,
  onApplyJumpCuts,
  disabled,
  isProcessing,
}) {
  const reductionPct =
    silenceAnalysis && silenceAnalysis.totalDuration > 0
      ? Math.round((silenceAnalysis.silenceRemoved / silenceAnalysis.totalDuration) * 100)
      : 0

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-white">Eliminar silencios (Jump Cuts)</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#8C96A6]">
          Analiza la onda de audio en tu navegador con Web Audio API y une únicamente los bloques
          con voz usando <span className="font-mono text-[#C8D0DC]">trim/atrim + concat</span>.
        </p>
      </div>

      {/* Sliders */}
      <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <label htmlFor="silence-threshold-slider" className="font-medium text-[#C8D0DC]">
              Umbral de volumen (dB)
            </label>
            <span className="font-mono font-semibold text-amber-400">{thresholdDb} dB</span>
          </div>
          <input
            id="silence-threshold-slider"
            type="range"
            min={-60}
            max={-10}
            step={1}
            disabled={disabled}
            value={thresholdDb}
            onChange={(e) => onThresholdChange(Number(e.target.value))}
            className="studio-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[10px] text-[#647084]">
            <span>-60 dB (Conservador)</span>
            <span>-30 dB</span>
            <span>-10 dB (Agresivo)</span>
          </div>
        </div>

        <div className="border-t border-white/[0.06] pt-3.5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <label htmlFor="silence-duration-slider" className="font-medium text-[#C8D0DC]">
              Duración mínima de silencio
            </label>
            <span className="font-mono font-semibold text-amber-400">
              {minSilenceDuration.toFixed(2)} s
            </span>
          </div>
          <input
            id="silence-duration-slider"
            type="range"
            min={0.2}
            max={2.0}
            step={0.05}
            disabled={disabled}
            value={minSilenceDuration}
            onChange={(e) => onMinSilenceChange(Number(e.target.value))}
            className="studio-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[10px] text-[#647084]">
            <span>0.2 s (Rápido)</span>
            <span>0.5 s</span>
            <span>2.0 s (Pausado)</span>
          </div>
        </div>
      </div>

      {/* Live Analysis Metrics */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-medium text-[#E2E8F0]">Vista previa del análisis</span>
          <button
            type="button"
            disabled={disabled || isAnalyzing}
            onClick={onReanalyze}
            className="inline-flex items-center gap-1 text-[11px] text-[#9AA4B2] transition-colors hover:text-amber-400 disabled:opacity-40"
          >
            <RefreshCw className={`h-3 w-3 ${isAnalyzing ? 'animate-spin' : ''}`} />
            Recalcular
          </button>
        </div>

        {isAnalyzing ? (
          <p className="py-4 text-center text-xs text-[#8C96A6]">
            Analizando pista de audio (Web Audio / streaming WORKERFS)...
          </p>
        ) : silenceAnalysis ? (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-white/[0.06] bg-[#141820] p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">
                  Silencio a eliminar
                </p>
                <p className="mt-1 font-mono text-base font-semibold text-rose-400">
                  {silenceAnalysis.silenceRemoved.toFixed(1)} s
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#141820] p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">
                  Duración final
                </p>
                <p className="mt-1 font-mono text-base font-semibold text-emerald-400">
                  {formatTime(silenceAnalysis.speechDuration)}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#141820] p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">
                  Bloques con voz
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-white">
                  {silenceAnalysis.segmentCount}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#141820] p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">
                  Ahorro de tiempo
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-amber-400">
                  -{reductionPct}%
                </p>
              </div>
            </div>

            {silenceAnalysis.segmentCount === 0 && (
              <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-300">
                Con {thresholdDb} dB todo el audio se detecta como silencio. Baja el umbral (por
                ejemplo a -40 dB).
              </p>
            )}
          </>
        ) : !disabled ? (
          <div className="space-y-2.5 py-2 text-center">
            <p className="text-xs text-[#9AA4B2]">
              Video largo detectado: el análisis de silencios se ejecuta bajo demanda para no
              consumir memoria al abrir el archivo.
            </p>
            <button
              id="btn-analyze-audio-demand"
              type="button"
              disabled={isProcessing}
              onClick={onReanalyze}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Analizar audio ahora (modo bajo consumo)
            </button>
          </div>
        ) : (
          <p className="py-3 text-center text-xs text-[#7D8797]">
            Carga un video para detectar pausas automáticamente.
          </p>
        )}
      </div>

      <button
        id="btn-apply-jumpcuts"
        type="button"
        disabled={
          disabled ||
          isProcessing ||
          isAnalyzing ||
          !silenceAnalysis ||
          silenceAnalysis.segmentCount === 0
        }
        onClick={onApplyJumpCuts}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <AudioLines className="h-4 w-4" />
        Eliminar silencios ({silenceAnalysis ? `${silenceAnalysis.silenceRemoved.toFixed(1)}s` : '0s'})
      </button>
    </div>
  )
}

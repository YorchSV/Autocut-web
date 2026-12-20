import {
  Zap,
  CheckCircle2,
  Circle,
  Loader2,
  PauseCircle,
  SkipForward,
  AlertCircle,
  Flame,
  X,
} from 'lucide-react'
import { SubtitleStyleControls } from './SubtitleStyleControls'
import { SubtitleEditorList } from './SubtitleEditorList'
import { WHISPER_MODELS, WHISPER_LANGUAGES } from '../../utils/whisperOptions'

function StepIcon({ state }) {
  if (state === 'done') return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
  if (state === 'running') return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
  if (state === 'paused') return <PauseCircle className="h-4 w-4 shrink-0 text-sky-400" />
  if (state === 'skipped') return <SkipForward className="h-4 w-4 shrink-0 text-[#647084]" />
  if (state === 'error') return <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
  return <Circle className="h-4 w-4 shrink-0 text-[#4B5565]" />
}

export function AutoShortPanel({
  config,
  onConfigChange,
  thresholdDb,
  minSilenceDuration,
  silenceAnalysis,
  verticalMode,
  onVerticalModeChange,
  whisperModel,
  onWhisperModelChange,
  whisperLanguage,
  onWhisperLanguageChange,
  subtitleStyle,
  onSubtitleStyleChange,
  pipelineSteps,
  isPausedForReview,
  subtitles,
  onSubtitlesChange,
  currentTime,
  onSeek,
  onRunPipeline,
  onContinueAndBurn,
  onCancelReview,
  disabled,
  hasVideo = false,
  ffmpegState = 'ready',
  isProcessing,
}) {
  const updateConfig = (patch) => onConfigChange({ ...config, ...patch })
  const hasAnyStepEnabled =
    config.removeSilences || config.convertVertical || config.generateSubtitles

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-white">Auto-Short (1 Clic)</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#8C96A6]">
          Ejecuta el flujo completo en orden sincronizado: primero elimina pausas y convierte a
          9:16 en una sola pasada, luego transcribe el corte exacto y quema los subtítulos.
        </p>
      </div>

      {/* Live 3-Step Pipeline Checklist */}
      {pipelineSteps && (
        <div
          id="autoshort-checklist"
          className="rounded-xl border border-white/12 bg-[#0D1015] p-3.5"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Progreso del Pipeline</span>
            <span className="font-mono text-[11px] text-amber-400">
              {pipelineSteps.activeIndex > 0 ? `${pipelineSteps.activeIndex}/3` : 'Listo'}
            </span>
          </div>
          <ol className="space-y-2">
            {pipelineSteps.items.map((step, idx) => (
              <li
                key={step.id}
                className={`flex items-start gap-2.5 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                  step.state === 'running'
                    ? 'border-amber-500/40 bg-amber-500/[0.08] text-white'
                    : step.state === 'paused'
                      ? 'border-sky-500/40 bg-sky-500/[0.08] text-sky-100'
                      : step.state === 'done'
                        ? 'border-emerald-500/20 bg-emerald-500/[0.04] text-[#D7E2DC]'
                        : step.state === 'error'
                          ? 'border-rose-500/35 bg-rose-500/[0.08] text-rose-200'
                          : 'border-white/[0.05] bg-[#12161E] text-[#7D8797]'
                }`}
              >
                <StepIcon state={step.state} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {idx + 1}/3 · {step.label}
                    </span>
                    {step.detail && (
                      <span className="shrink-0 font-mono text-[10px] opacity-80">
                        {step.detail}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Paused Review Mode (Step 3 Inline Review & Burn) */}
      {isPausedForReview ? (
        <div
          id="autoshort-review-box"
          className="space-y-3 rounded-xl border border-sky-500/35 bg-sky-500/[0.05] p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-sky-200">
                Pausa de revisión — Edita tus subtítulos
              </p>
              <p className="mt-0.5 text-[11px] text-[#9AA4B2]">
                Los tiempos ya están sincronizados con el video cortado. Revisa el texto o el
                estilo y pulsa continuar para quemar el MP4 final.
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelReview}
              title="Cancelar pausa"
              className="rounded p-1 text-[#8C96A6] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <SubtitleEditorList
            subtitles={subtitles}
            onChange={onSubtitlesChange}
            onSeek={onSeek}
            currentTime={currentTime}
            maxHeightClass="max-h-56"
          />

          <SubtitleStyleControls
            style={subtitleStyle}
            onChange={onSubtitleStyleChange}
            compact
          />

          <button
            id="btn-continue-and-burn"
            type="button"
            disabled={isProcessing || subtitles.length === 0}
            onClick={onContinueAndBurn}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Flame className="h-4 w-4" />
            Continuar y Quemar Subtítulos
          </button>
        </div>
      ) : (
        <>
          {/* Pipeline Options */}
          <div className="space-y-2.5">
            {/* Option 1: Remove silences */}
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                config.removeSilences
                  ? 'border-white/15 bg-[#0D1015]'
                  : 'border-white/[0.06] bg-[#0B0D12] opacity-75'
              }`}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  id="chk-autoshort-silences"
                  type="checkbox"
                  checked={config.removeSilences}
                  onChange={(e) => updateConfig({ removeSilences: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 accent-amber-500"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-white">Quitar silencios</span>
                  <span className="mt-0.5 block text-[11px] text-[#8C96A6]">
                    Usa configuración actual:{' '}
                    <span className="font-mono text-[#E2E8F0]">{thresholdDb} dB</span> · mínimo{' '}
                    <span className="font-mono text-[#E2E8F0]">
                      {minSilenceDuration.toFixed(2)}s
                    </span>
                    {silenceAnalysis
                      ? ` (~${silenceAnalysis.silenceRemoved.toFixed(1)}s a eliminar)`
                      : ''}
                  </span>
                </div>
              </label>
            </div>

            {/* Option 2: Vertical 9:16 */}
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                config.convertVertical
                  ? 'border-white/15 bg-[#0D1015]'
                  : 'border-white/[0.06] bg-[#0B0D12] opacity-75'
              }`}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  id="chk-autoshort-vertical"
                  type="checkbox"
                  checked={config.convertVertical}
                  onChange={(e) => updateConfig({ convertVertical: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 accent-amber-500"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-white">
                    Convertir a vertical 9:16
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#8C96A6]">
                    Se aplica en el mismo filtro de Paso 1 para evitar doble compresión.
                  </span>
                </div>
              </label>

              {config.convertVertical && (
                <div className="mt-3 grid grid-cols-2 gap-2 pl-7">
                  <button
                    type="button"
                    onClick={() => onVerticalModeChange('crop')}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      verticalMode === 'crop'
                        ? 'border-amber-500 bg-amber-500/12 text-amber-200'
                        : 'border-white/10 bg-[#141820] text-[#9AA4B2] hover:border-white/20'
                    }`}
                  >
                    Recorte centrado
                  </button>
                  <button
                    type="button"
                    onClick={() => onVerticalModeChange('blur')}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      verticalMode === 'blur'
                        ? 'border-amber-500 bg-amber-500/12 text-amber-200'
                        : 'border-white/10 bg-[#141820] text-[#9AA4B2] hover:border-white/20'
                    }`}
                  >
                    Fondo desenfocado
                  </button>
                </div>
              )}
            </div>

            {/* Option 3: AI Subtitles */}
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                config.generateSubtitles
                  ? 'border-white/15 bg-[#0D1015]'
                  : 'border-white/[0.06] bg-[#0B0D12] opacity-75'
              }`}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  id="chk-autoshort-subtitles"
                  type="checkbox"
                  checked={config.generateSubtitles}
                  onChange={(e) => updateConfig({ generateSubtitles: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 accent-amber-500"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-white">
                    Generar y quemar subtítulos con IA
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#8C96A6]">
                    Transcribe el audio ya recortado para sincronía exacta.
                  </span>
                </div>
              </label>

              {config.generateSubtitles && (
                <div className="mt-3 space-y-2.5 pl-7">
                  <div className="grid grid-cols-2 gap-2">
                    {WHISPER_MODELS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onWhisperModelChange(m.id)}
                        className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                          whisperModel === m.id
                            ? 'border-amber-500 bg-amber-500/12 text-amber-200'
                            : 'border-white/10 bg-[#141820] text-[#9AA4B2] hover:border-white/20'
                        }`}
                      >
                        <span className="block text-[11px] font-semibold">{m.label}</span>
                        <span className="block truncate font-mono text-[9px] opacity-75">
                          {m.id.replace('Xenova/', '')}
                        </span>
                      </button>
                    ))}
                  </div>

                  <select
                    value={whisperLanguage}
                    onChange={(e) => onWhisperLanguageChange(e.target.value)}
                    aria-label="Idioma para Auto-Short"
                    className="w-full rounded-lg border border-white/10 bg-[#141820] px-2.5 py-1.5 text-[11px] text-white focus:border-amber-500 focus:outline-none"
                  >
                    {WHISPER_LANGUAGES.map((lang) => (
                      <option key={lang.value} value={lang.value} className="bg-[#11141A]">
                        Idioma: {lang.label}
                      </option>
                    ))}
                  </select>

                  <SubtitleStyleControls
                    style={subtitleStyle}
                    onChange={onSubtitleStyleChange}
                    compact
                  />
                </div>
              )}
            </div>

            {/* Option 4: Optional Pause for Review */}
            <div
              className={`rounded-xl border p-3 transition-colors ${
                !config.generateSubtitles
                  ? 'border-white/[0.04] bg-[#0B0D12] opacity-45'
                  : 'border-white/[0.08] bg-[#0D1015]'
              }`}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  id="chk-autoshort-pause"
                  type="checkbox"
                  disabled={!config.generateSubtitles}
                  checked={config.pauseForReview}
                  onChange={(e) => updateConfig({ pauseForReview: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 accent-amber-500"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-medium text-[#E2E8F0]">
                    Pausar para revisar/editar subtítulos antes del renderizado final
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#7D8797]">
                    Opcional · Permite corregir el texto antes de quemarlo en el MP4.
                  </span>
                </div>
              </label>
            </div>
          </div>

          <div className="sticky bottom-0 -mx-4 -mb-4 border-t border-white/[0.08] bg-[#11141A]/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5 sm:py-3.5">
            <button
              id="btn-process-full-video"
              type="button"
              disabled={disabled || isProcessing || !hasAnyStepEnabled}
              onClick={onRunPipeline}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Zap className="h-4 w-4 fill-current" />
              Procesar Video Completo
            </button>
            {ffmpegState === 'ready' && !hasVideo && (
              <p className="mt-1.5 text-center text-[11px] text-[#8C96A6]">
                FFmpeg listo · Carga un archivo <span className="font-mono">.mp4</span> o{' '}
                <span className="font-mono">.mov</span> para habilitar este botón.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

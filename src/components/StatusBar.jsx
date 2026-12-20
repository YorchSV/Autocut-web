import { CheckCircle2, AlertTriangle, Loader2, Cpu, RefreshCw } from 'lucide-react'

const PHASE_LABELS = {
  idle: 'Listo',
  ffmpeg_load: 'Carga de FFmpeg',
  audio_analysis: 'Análisis de audio',
  whisper_download: 'Descarga de Whisper',
  whisper_transcribe: 'Transcripción Whisper IA',
  rendering: 'Renderizado final',
  paused_review: 'Revisión de subtítulos',
  error: 'Error',
}

export function StatusBar({ ffmpegStatus, status, onRetryFfmpeg }) {
  const isBusy =
    status.phase === 'ffmpeg_load' ||
    status.phase === 'audio_analysis' ||
    status.phase === 'whisper_download' ||
    status.phase === 'whisper_transcribe' ||
    status.phase === 'rendering'

  const phaseLabel = PHASE_LABELS[status.phase] || 'Listo'
  const progress = Math.max(0, Math.min(100, Math.round(status.progress || 0)))

  return (
    <footer
      id="studio-status-bar"
      data-ffmpeg-loaded={String(Boolean(ffmpegStatus.loaded))}
      className="flex min-h-[44px] min-w-0 shrink-0 flex-wrap items-center justify-between gap-3 overflow-x-auto border-t border-white/[0.08] bg-[#0D1015] px-4 py-2 text-xs"
    >
      {/* Left: FFmpeg.wasm Runtime Diagnostics */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex min-w-0 items-start gap-2">
          {ffmpegStatus.state === 'loading' && (
            <>
              <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-amber-400" />
              <span className="text-[#C8D0DC]">Inicializando FFmpeg.wasm...</span>
            </>
          )}
          {ffmpegStatus.state === 'ready' && (
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="font-medium text-emerald-300">FFmpeg.wasm listo</span>
              <span className="hidden items-center gap-1 rounded border border-white/10 bg-[#151922] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA4B2] sm:inline-flex">
                <Cpu className="h-2.5 w-2.5 text-amber-400" />
                Single-Thread WASM · Local
              </span>
            </div>
          )}
          {ffmpegStatus.state === 'error' && (
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span className="font-semibold text-rose-300">Error al cargar FFmpeg.wasm</span>
                {onRetryFfmpeg && (
                  <button
                    id="btn-retry-ffmpeg"
                    type="button"
                    onClick={onRetryFfmpeg}
                    className="inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 hover:bg-rose-500/25"
                  >
                    <RefreshCw className="h-2.5 w-2.5" />
                    Reintentar
                  </button>
                )}
              </div>
              {ffmpegStatus.error && (
                <p
                  id="ffmpeg-error-detail"
                  className="font-mono text-[11px] leading-snug text-rose-200/90 break-words"
                >
                  {ffmpegStatus.error}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Detailed Active Phase & Progress */}
      <div className="flex flex-1 items-center justify-end gap-3 sm:max-w-xl">
        <div className="flex min-w-0 items-center gap-2">
          {isBusy && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-400" />}
          <span className="shrink-0 font-medium text-[#E2E8F0]">{phaseLabel}</span>
          {status.message && (
            <span className="truncate text-[#8C96A6]">— {status.message}</span>
          )}
        </div>

        {(isBusy || progress > 0) && (
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-white/10 sm:w-36">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  status.phase === 'error'
                    ? 'bg-rose-500'
                    : status.phase === 'whisper_download' || status.phase === 'whisper_transcribe'
                      ? 'bg-sky-400'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${Math.max(isBusy ? 6 : 0, progress)}%` }}
              />
            </div>
            <span className="w-8 text-right font-mono text-[11px] tabular-nums text-[#C8D0DC]">
              {progress}%
            </span>
          </div>
        )}
      </div>
    </footer>
  )
}

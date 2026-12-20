import { Download, Flame, Sparkles } from 'lucide-react'
import { SubtitleEditorList } from './SubtitleEditorList'
import { SubtitleStyleControls } from './SubtitleStyleControls'
import { WHISPER_MODELS, WHISPER_LANGUAGES } from '../../utils/whisperOptions'

export function SubtitlesPanel({
  model,
  onModelChange,
  language,
  onLanguageChange,
  subtitles,
  onSubtitlesChange,
  subtitleStyle,
  onSubtitleStyleChange,
  currentTime,
  onSeek,
  onTranscribe,
  onDownloadSrt,
  onBurnSubtitles,
  disabled,
  isProcessing,
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-white">Subtítulos automáticos con IA</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#8C96A6]">
          Transcribe localmente con Whisper en un Web Worker sin congelar la interfaz, edita los
          tiempos y quema el texto con <span className="font-mono text-[#C8D0DC]">Roboto-Bold.ttf</span>.
        </p>
      </div>

      {/* Model & Language */}
      <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-[#C8D0DC]">Modelo Whisper</span>
          <div className="grid grid-cols-2 gap-2">
            {WHISPER_MODELS.map((m) => {
              const active = model === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onModelChange(m.id)}
                  className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-amber-500 bg-amber-500/10 text-white'
                      : 'border-white/[0.08] bg-[#141820] text-[#9AA4B2] hover:border-white/20'
                  }`}
                >
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] opacity-75">{m.sublabel}</p>
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <label htmlFor="whisper-lang-select" className="mb-1.5 block text-xs font-medium text-[#C8D0DC]">
            Idioma del audio
          </label>
          <select
            id="whisper-lang-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="w-full rounded-lg border border-white/12 bg-[#141820] px-2.5 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
          >
            {WHISPER_LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value} className="bg-[#11141A]">
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <button
          id="btn-transcribe-whisper"
          type="button"
          disabled={disabled || isProcessing}
          onClick={onTranscribe}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-2.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Generar subtítulos con Whisper IA
        </button>
      </div>

      {/* Style controls */}
      <SubtitleStyleControls style={subtitleStyle} onChange={onSubtitleStyleChange} />

      {/* Editable Subtitle List */}
      <SubtitleEditorList
        subtitles={subtitles}
        onChange={onSubtitlesChange}
        onSeek={onSeek}
        currentTime={currentTime}
      />

      {/* Export SRT & Burn */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          id="btn-download-srt"
          type="button"
          disabled={subtitles.length === 0}
          onClick={onDownloadSrt}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#181D26] px-3 py-2.5 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          Descargar .SRT
        </button>

        <button
          id="btn-burn-subtitles"
          type="button"
          disabled={disabled || isProcessing || subtitles.length === 0}
          onClick={onBurnSubtitles}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2.5 text-xs font-semibold text-[#090B0E] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Flame className="h-3.5 w-3.5" />
          Quemar subtítulos
        </button>
      </div>
    </div>
  )
}

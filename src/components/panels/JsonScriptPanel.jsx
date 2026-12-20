import { useEffect, useRef, useState } from 'react'
import {
  FileJson,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Play,
  Mic,
  X,
  Download,
  Clapperboard,
  Code2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import { SAMPLE_JSON_SCRIPT } from '../../utils/jsonScript'
import { WHISPER_LANGUAGES, WHISPER_MODELS } from '../../utils/whisperOptions'
import { formatFileSize, formatTime, parseTimeInput } from '../../utils/time'

function formatSecondsOrMmSs(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return ''
  if (val >= 60) {
    const mins = Math.floor(val / 60)
    const secs = (val % 60).toFixed(1).padStart(4, '0')
    return `${String(mins).padStart(2, '0')}:${secs}`
  }
  return val.toFixed(1)
}

function ClipTimeInput({ value, placeholder, ariaLabel, onCommit }) {
  const [draft, setDraft] = useState(formatSecondsOrMmSs(value))

  useEffect(() => {
    setDraft(formatSecondsOrMmSs(value))
  }, [value])

  const commit = () => {
    const trimmed = draft.trim()
    if (!trimmed) {
      onCommit(null)
      return
    }
    const parsed = parseTimeInput(trimmed)
    onCommit(Number(parsed.toFixed(2)))
    setDraft(formatSecondsOrMmSs(Number(parsed.toFixed(2))))
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        }
      }}
      className="w-full rounded-md border border-white/12 bg-[#141820] px-2 py-1 font-mono text-[11px] text-white placeholder-[#525E70] focus:border-amber-500 focus:outline-none"
    />
  )
}

export function JsonScriptPanel({
  rawJsonText,
  onRawJsonTextChange,
  validationErrors,
  parsedScript,
  clips,
  jsonSubtitles,
  localizationStats,
  onLoadJsonText,
  onUpdateClip,
  voiceoverFile,
  onVoiceoverFileChange,
  verticalMode,
  onVerticalModeChange,
  whisperModel,
  onWhisperModelChange,
  whisperLanguage,
  onWhisperLanguageChange,
  onLocalizeWithWhisper,
  onDownloadJsonSrt,
  onRenderFromJson,
  onSeek,
  disabled,
  isProcessing,
}) {
  const jsonFileInputRef = useRef(null)
  const voFileInputRef = useRef(null)
  const [editorExpanded, setEditorExpanded] = useState(!parsedScript)

  const handleJsonFileUpload = async (file) => {
    if (!file) return
    try {
      const text = await file.text()
      onRawJsonTextChange(text)
      const ok = onLoadJsonText(text)
      if (ok) setEditorExpanded(false)
    } catch {
      onLoadJsonText('')
    }
  }

  const handleLoadSample = () => {
    const pretty = JSON.stringify(SAMPLE_JSON_SCRIPT, null, 2)
    onRawJsonTextChange(pretty)
    const ok = onLoadJsonText(pretty)
    if (ok) setEditorExpanded(false)
  }

  const handleValidateClick = () => {
    const ok = onLoadJsonText(rawJsonText)
    if (ok) setEditorExpanded(false)
  }

  const resolvedCount = clips.filter(
    (c) =>
      typeof c.source_start === 'number' &&
      typeof c.source_end === 'number' &&
      c.source_end > c.source_start
  ).length
  const missingCount = Math.max(0, clips.length - resolvedCount)
  const isVerticalProject = String(parsedScript?.project?.aspect_ratio || '').includes('9:16')

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-white">Edición por Guion JSON</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#8C96A6]">
          Carga un guion estructurado (<span className="font-mono text-[#C8D0DC]">project</span> +{' '}
          <span className="font-mono text-[#C8D0DC]">timeline</span>), localiza las escenas
          automáticamente con Whisper IA y renderiza el MP4 completo.
        </p>
      </div>

      {/* Section 1: JSON Upload / Paste & Validation */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-semibold text-white">Guion JSON</span>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={jsonFileInputRef}
              id="json-script-file-input"
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleJsonFileUpload(file)
                e.target.value = ''
              }}
            />
            <button
              id="btn-upload-json"
              type="button"
              onClick={() => jsonFileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#181D26] px-2.5 py-1 text-[11px] font-medium text-[#E2E8F0] transition-colors hover:border-amber-500/40 hover:text-amber-300"
            >
              <Upload className="h-3 w-3" />
              Subir .json
            </button>

            <button
              id="btn-load-sample-json"
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#141820] px-2 py-1 text-[11px] text-[#9AA4B2] transition-colors hover:border-white/25 hover:text-white"
            >
              <Code2 className="h-3 w-3" />
              Ejemplo
            </button>

            {parsedScript && (
              <button
                type="button"
                onClick={() => setEditorExpanded((v) => !v)}
                className="inline-flex items-center gap-0.5 rounded-md border border-white/10 bg-[#141820] px-2 py-1 text-[11px] text-[#9AA4B2] hover:text-white"
              >
                {editorExpanded ? (
                  <>
                    Ocultar <ChevronUp className="h-3 w-3" />
                  </>
                ) : (
                  <>
                    Editar <ChevronDown className="h-3 w-3" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {(editorExpanded || !parsedScript) && (
          <div className="space-y-2">
            <textarea
              id="json-script-textarea"
              rows={7}
              value={rawJsonText}
              onChange={(e) => onRawJsonTextChange(e.target.value)}
              placeholder='Pega aquí tu guion JSON con "project" y "timeline"...'
              spellCheck={false}
              className="w-full resize-y rounded-lg border border-white/12 bg-[#12161E] p-2.5 font-mono text-[11px] leading-relaxed text-[#E2E8F0] placeholder-[#5B6779] focus:border-amber-500 focus:outline-none"
            />
            <button
              id="btn-validate-json"
              type="button"
              onClick={handleValidateClick}
              disabled={!rawJsonText.trim()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Validar y cargar guion JSON
            </button>
          </div>
        )}

        {validationErrors?.length > 0 && (
          <div
            id="json-validation-errors"
            className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-200"
          >
            <p className="font-semibold text-rose-300">Errores en el esquema JSON:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {validationErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Section 2: Project Summary */}
      {parsedScript && (
        <>
          <div
            id="json-project-summary"
            className="rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">Proyecto</p>
                <h3 className="truncate text-sm font-semibold text-white">
                  {parsedScript.project.title}
                </h3>
              </div>
              <span className="shrink-0 rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                {parsedScript.project.aspect_ratio}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-white/[0.06] bg-[#141820] p-2">
                <p className="text-[10px] text-[#7D8797]">Duración obj.</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-white">
                  {parsedScript.project.target_duration_sec}s
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#141820] p-2">
                <p className="text-[10px] text-[#7D8797]">Audio original</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-white">
                  {Math.round(parsedScript.project.audio_strategy.original_video_volume * 100)}%
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#141820] p-2">
                <p className="text-[10px] text-[#7D8797]">Segmentos</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-white">
                  {parsedScript.timeline.length} ({clips.length} clips)
                </p>
              </div>
            </div>

            {parsedScript.project.ignore_commercial_keywords.length > 0 && (
              <div>
                <p className="mb-1 text-[10px] uppercase tracking-wider text-[#7D8797]">
                  Palabras clave ignoradas (anuncios)
                </p>
                <div className="flex flex-wrap gap-1">
                  {parsedScript.project.ignore_commercial_keywords.map((kw, idx) => (
                    <span
                      key={idx}
                      className="rounded border border-white/10 bg-[#141820] px-1.5 py-0.5 text-[10px] text-[#9AA4B2]"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Timeline segments list */}
            <div className="space-y-1.5">
              <p className="text-[10px] uppercase tracking-wider text-[#7D8797]">
                Segmentos del Timeline
              </p>
              <div className="max-h-32 space-y-1.5 overflow-y-auto pr-1">
                {parsedScript.timeline.map((seg, idx) => (
                  <div
                    key={seg.id}
                    className="rounded-lg border border-white/[0.06] bg-[#141820] px-2.5 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[#E2E8F0]">
                        {idx + 1}. {seg.label}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#8C96A6]">
                        {seg.cutCount} clips · {seg.subtitleCount} subs
                      </span>
                    </div>
                    {seg.voiceover_text && (
                      <p className="mt-0.5 line-clamp-2 text-[10px] text-[#7D8797]">
                        “{seg.voiceover_text}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {isVerticalProject && (
              <div className="border-t border-white/[0.06] pt-2.5">
                <span className="mb-1.5 block text-[11px] text-[#9AA4B2]">
                  Estilo vertical 9:16 automático
                </span>
                <div className="grid grid-cols-2 gap-2">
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
              </div>
            )}
          </div>

          {/* Section 3: AI Scene Localization with Whisper */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Localización de escenas (Whisper IA)
              </span>
              <span className="font-mono text-[10px] text-[#8C96A6]">
                {resolvedCount}/{clips.length} listos
              </span>
            </div>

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
              aria-label="Idioma para localizar escenas"
              className="w-full rounded-lg border border-white/10 bg-[#141820] px-2.5 py-1.5 text-[11px] text-white focus:border-amber-500 focus:outline-none"
            >
              {WHISPER_LANGUAGES.map((lang) => (
                <option key={lang.value} value={lang.value} className="bg-[#11141A]">
                  Idioma: {lang.label}
                </option>
              ))}
            </select>

            <button
              id="btn-localize-scenes-ai"
              type="button"
              disabled={disabled || isProcessing}
              onClick={onLocalizeWithWhisper}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-2.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Localizar escenas con IA (Whisper)
            </button>

            {localizationStats && (
              <div className="rounded-lg border border-white/[0.08] bg-[#141820] px-2.5 py-2 text-[11px] text-[#C8D0DC]">
                <span className="font-semibold text-emerald-400">
                  {localizationStats.foundCount} encontrados
                </span>
                {' · '}
                <span className="font-semibold text-amber-400">
                  {localizationStats.missingCount} pendientes
                </span>
                {localizationStats.ignoredCommercialCount > 0 && (
                  <>
                    {' · '}
                    <span className="text-[#8C96A6]">
                      {localizationStats.ignoredCommercialCount} bloques comerciales ignorados
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Section 4: Editable Clips Table/List */}
          <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Cortes de video ({clips.length})
              </span>
              <span className="text-[10px] text-[#7D8797]">Segundos o MM:SS</span>
            </div>

            <div className="min-h-0 min-w-0 max-h-72 space-y-2 overflow-y-auto overflow-x-auto pr-1">
              {clips.map((clip, idx) => {
                const isResolved =
                  typeof clip.source_start === 'number' &&
                  typeof clip.source_end === 'number' &&
                  clip.source_end > clip.source_start

                return (
                  <div
                    key={clip.uid}
                    className={`rounded-lg border p-2.5 transition-colors ${
                      isResolved
                        ? 'border-emerald-500/35 bg-emerald-500/[0.05]'
                        : 'border-amber-500/40 bg-amber-500/[0.06]'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isResolved ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                        <span className="truncate text-[11px] font-semibold text-white">
                          Clip #{idx + 1} · {clip.segmentLabel}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                            isResolved
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {isResolved
                            ? clip.matchConfidence > 0 && clip.matchConfidence < 100
                              ? `Encontrado ${clip.matchConfidence}%`
                              : 'Encontrado'
                            : 'No encontrado'}
                        </span>
                        {isResolved && (
                          <button
                            type="button"
                            onClick={() => onSeek?.(clip.source_start)}
                            title={`Ir a ${formatTime(clip.source_start)}`}
                            className="rounded bg-[#181D26] p-1 text-[#C8D0DC] hover:text-amber-300"
                          >
                            <Play className="h-3 w-3 fill-current" />
                          </button>
                        )}
                      </div>
                    </div>

                    {clip.source_cue_phrase && (
                      <p className="mb-1 text-[11px] text-[#C8D0DC]">
                        <span className="text-[#7D8797]">Frase clave:</span> “{clip.source_cue_phrase}”
                      </p>
                    )}

                    {clip.matchedText && (
                      <p className="mb-2 truncate text-[10px] text-[#8C96A6]" title={clip.matchedText}>
                        {clip.matchedText}
                      </p>
                    )}

                    <div className="grid grid-cols-3 items-end gap-2">
                      <div>
                        <label className="mb-0.5 block text-[10px] text-[#7D8797]">
                          Inicio (s / MM:SS)
                        </label>
                        <ClipTimeInput
                          value={clip.source_start}
                          placeholder="00:00"
                          ariaLabel={`Inicio clip ${idx + 1}`}
                          onCommit={(val) => {
                            const autoEnd =
                              val !== null &&
                              (clip.source_end === null || clip.source_end <= val)
                                ? Number((val + (clip.target_duration_sec || 4)).toFixed(2))
                                : clip.source_end
                            onUpdateClip(clip.uid, {
                              source_start: val,
                              source_end: autoEnd,
                            })
                          }}
                        />
                      </div>

                      <div>
                        <label className="mb-0.5 block text-[10px] text-[#7D8797]">
                          Fin (s / MM:SS)
                        </label>
                        <ClipTimeInput
                          value={clip.source_end}
                          placeholder="00:05"
                          ariaLabel={`Fin clip ${idx + 1}`}
                          onCommit={(val) => onUpdateClip(clip.uid, { source_end: val })}
                        />
                      </div>

                      <div className="rounded-md border border-white/[0.06] bg-[#141820] px-2 py-1 text-center">
                        <span className="block text-[9px] uppercase text-[#7D8797]">Obj.</span>
                        <span className="font-mono text-[11px] text-[#E2E8F0]">
                          {clip.target_duration_sec}s
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Section 5: Optional Voiceover (.mp3/.wav) + Subtitles SRT Summary */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Mic className="h-3.5 w-3.5 text-amber-400" />
                Voz en off opcional (.mp3 / .wav)
              </span>
              <span className="font-mono text-[10px] text-[#8C96A6]">
                Vol: {Math.round(parsedScript.project.audio_strategy.voiceover_volume * 100)}%
              </span>
            </div>

            <input
              ref={voFileInputRef}
              id="json-voiceover-file-input"
              type="file"
              accept=".mp3,.wav,audio/mpeg,audio/wav"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) onVoiceoverFileChange(file)
                e.target.value = ''
              }}
            />

            {voiceoverFile ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-2.5 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-emerald-200">{voiceoverFile.name}</p>
                  <p className="font-mono text-[10px] text-emerald-300/75">
                    {formatFileSize(voiceoverFile.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onVoiceoverFileChange(null)}
                  title="Quitar voz en off"
                  className="rounded p-1 text-[#9AA4B2] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                id="btn-upload-voiceover"
                type="button"
                onClick={() => voFileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 bg-[#141820] px-3 py-2 text-xs text-[#C8D0DC] transition-colors hover:border-amber-500/40 hover:text-amber-300"
              >
                <Upload className="h-3.5 w-3.5" />
                Subir archivo de voz en off (.mp3 / .wav)
              </button>
            )}

            <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs">
              <div>
                <p className="font-medium text-[#E2E8F0]">
                  Subtítulos del JSON ({jsonSubtitles.length})
                </p>
                <p className="text-[10px] text-[#7D8797]">
                  Posición: bottom_center · Roboto-Bold.ttf
                  {parsedScript.project.subtitle_style.uppercase ? ' · MAYÚSCULAS' : ''}
                </p>
              </div>
              <button
                id="btn-download-json-srt"
                type="button"
                disabled={jsonSubtitles.length === 0}
                onClick={onDownloadJsonSrt}
                className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#181D26] px-2 py-1 text-[11px] font-medium text-[#E2E8F0] hover:border-white/25 disabled:opacity-40"
              >
                <Download className="h-3 w-3" />
                .SRT
              </button>
            </div>
          </div>

          {missingCount > 0 && (
            <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              Hay {missingCount} {missingCount === 1 ? 'clip pendiente' : 'clips pendientes'} sin
              tiempos resueltos. Usa “Localizar escenas con IA” o edita inicio/fin manualmente.
            </p>
          )}

          {/* Sticky Primary Render CTA */}
          <div className="sticky bottom-0 -mx-4 -mb-4 border-t border-white/[0.08] bg-[#11141A]/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5 sm:py-3.5">
            <button
              id="btn-render-from-json"
              type="button"
              disabled={disabled || isProcessing || resolvedCount === 0}
              onClick={onRenderFromJson}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Clapperboard className="h-4 w-4" />
              Renderizar Video desde JSON
            </button>
          </div>
        </>
      )}
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Zap,
  Scissors,
  AudioLines,
  Smartphone,
  Captions,
  Download,
  FolderOpen,
  Film,
  AlertCircle,
  X,
  FileJson,
} from 'lucide-react'
import { ffmpegService } from './services/ffmpegService'
import { whisperService } from './services/whisperService'
import {
  analyzeSilences,
  decodeAudioForAnalysis,
  extractAudio16kMono,
  LARGE_VIDEO_BYTES,
} from './utils/audioAnalyzer'
import { chunksToSubtitles, generateSrt } from './utils/subtitles'
import {
  parseAndValidateJsonScript,
  resolveClipsWithTranscript,
} from './utils/jsonScript'
import { formatFileSize } from './utils/time'
import { DropZone } from './components/DropZone'
import { VideoPlayer } from './components/VideoPlayer'
import { StatusBar } from './components/StatusBar'
import { AutoShortPanel } from './components/panels/AutoShortPanel'
import { TrimPanel } from './components/panels/TrimPanel'
import { SilencePanel } from './components/panels/SilencePanel'
import { VerticalPanel } from './components/panels/VerticalPanel'
import { SubtitlesPanel } from './components/panels/SubtitlesPanel'
import { JsonScriptPanel } from './components/panels/JsonScriptPanel'

const BASE_TABS = [
  { id: 'autoshort', label: 'Auto-Short', icon: Zap },
  { id: 'trim', label: 'Recortar', icon: Scissors },
  { id: 'silence', label: 'Silencios', icon: AudioLines },
  { id: 'vertical', label: 'Vertical 9:16', icon: Smartphone },
  { id: 'subtitles', label: 'Subtítulos IA', icon: Captions },
]

const JSON_TAB = { id: 'jsonscript', label: 'Guion JSON', icon: FileJson }

export default function App() {
  const videoRef = useRef(null)
  const filePickerRef = useRef(null)
  const originalUrlRef = useRef(null)
  const processedUrlRef = useRef(null)
  const decodedAudioBufferRef = useRef(null)
  const pendingAutoShortBlobRef = useRef(null)
  const pendingAutoShortIsVerticalRef = useRef(false)

  // FFmpeg initialization status
  const [ffmpegStatus, setFfmpegStatus] = useState({
    state: 'loading',
    loaded: false,
    error: null,
    multithreaded: false,
    crossOriginIsolated: false,
    sharedArrayBuffer: false,
  })

  // Video state (original vs active processed result)
  const [originalFile, setOriginalFile] = useState(null)
  const [originalUrl, setOriginalUrl] = useState(null)
  const [processedBlob, setProcessedBlob] = useState(null)
  const [processedUrl, setProcessedUrl] = useState(null)
  const [videoDims, setVideoDims] = useState({ width: 0, height: 0 })
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)

  // UI Navigation & global operation status
  const [activeTab, setActiveTab] = useState('autoshort')
  const [isProcessing, setIsProcessing] = useState(false)
  const [errorBanner, setErrorBanner] = useState(null)
  const [status, setStatus] = useState({
    phase: 'ffmpeg_load',
    progress: 10,
    message: 'Cargando motor FFmpeg.wasm...',
  })

  // Tool 1: Trim
  const [trimRange, setTrimRange] = useState({ start: 0, end: 0 })
  const [trimFastCopy, setTrimFastCopy] = useState(false)

  // Tool 2: Silence Detection
  const [thresholdDb, setThresholdDb] = useState(-30)
  const [minSilenceDuration, setMinSilenceDuration] = useState(0.5)
  const [isAnalyzingAudio, setIsAnalyzingAudio] = useState(false)
  const [silenceAnalysis, setSilenceAnalysis] = useState(null)

  // Tool 3: Vertical 9:16
  const [verticalMode, setVerticalMode] = useState('crop')

  // Tool 4: Subtitles IA (Whisper)
  const [whisperModel, setWhisperModel] = useState('Xenova/whisper-tiny')
  const [whisperLanguage, setWhisperLanguage] = useState('spanish')
  const [subtitles, setSubtitles] = useState([])
  const [subtitlesBurned, setSubtitlesBurned] = useState(false)
  const [subtitleStyle, setSubtitleStyle] = useState({
    fontSize: 36,
    color: '#FFFFFF',
    borderWidth: 3,
    wordByWord: true,
  })

  // Tool 5: Auto-Short 1-Click Pipeline
  const [autoShortConfig, setAutoShortConfig] = useState({
    removeSilences: true,
    convertVertical: true,
    generateSubtitles: true,
    pauseForReview: false,
  })
  const [pipelineSteps, setPipelineSteps] = useState(null)
  const [isPausedForReview, setIsPausedForReview] = useState(false)

  // Optional Module: Modo Guion JSON (controlled by ON/OFF toggle)
  const [jsonModeEnabled, setJsonModeEnabled] = useState(false)
  const [rawJsonText, setRawJsonText] = useState('')
  const [jsonValidationErrors, setJsonValidationErrors] = useState([])
  const [parsedJsonScript, setParsedJsonScript] = useState(null)
  const [jsonClips, setJsonClips] = useState([])
  const [jsonSubtitles, setJsonSubtitles] = useState([])
  const [jsonSrt, setJsonSrt] = useState('')
  const [jsonVoiceoverFile, setJsonVoiceoverFile] = useState(null)
  const [jsonLocalizationStats, setJsonLocalizationStats] = useState(null)

  const visibleTabs = useMemo(
    () => (jsonModeEnabled ? [...BASE_TABS, JSON_TAB] : BASE_TABS),
    [jsonModeEnabled]
  )

  // Active video blob & URL currently shown in the player
  const activeBlob = processedBlob || originalFile
  const activeUrl = processedUrl || originalUrl
  const isEdited = Boolean(processedBlob && processedUrl)

  const initializeFfmpeg = useCallback(async ({ forceReset = false } = {}) => {
    if (forceReset) {
      ffmpegService.reset()
    }
    setErrorBanner(null)
    setFfmpegStatus((prev) =>
      prev.loaded ? prev : { ...prev, state: 'loading', error: null }
    )
    setStatus((prev) =>
      ffmpegService.loaded
        ? prev
        : {
            phase: 'ffmpeg_load',
            progress: 25,
            message: 'Inicializando FFmpeg.wasm single-thread desde /ffmpeg/...',
          }
    )
    try {
      const diag = await ffmpegService.load((msg) => {
        setStatus({ phase: 'ffmpeg_load', progress: 65, message: msg })
      })
      setFfmpegStatus({ state: 'ready', error: null, ...diag })
      setStatus({
        phase: 'idle',
        progress: 0,
        message: 'Listo para editar localmente en tu navegador.',
      })
    } catch (err) {
      const realError = err instanceof Error ? err.message : String(err)
      console.error('[AutoCut] Error al cargar FFmpeg.wasm:', err)
      setFfmpegStatus({
        state: 'error',
        loaded: false,
        error: realError || 'Error desconocido',
        multithreaded: false,
        crossOriginIsolated: Boolean(globalThis.crossOriginIsolated),
        sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
      })
      setErrorBanner(`Error al cargar FFmpeg.wasm: ${realError || 'Error desconocido'}`)
      setStatus({
        phase: 'error',
        progress: 0,
        message: realError || 'Fallo al cargar FFmpeg.wasm',
      })
    }
  }, [])

  const handleRetryFfmpeg = useCallback(() => {
    initializeFfmpeg({ forceReset: true })
  }, [initializeFfmpeg])

  // Initialize FFmpeg.wasm singleton on startup (safe under React StrictMode double-mount)
  useEffect(() => {
    initializeFfmpeg()

    return () => {
      if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current)
      if (processedUrlRef.current) URL.revokeObjectURL(processedUrlRef.current)
    }
  }, [initializeFfmpeg])

  // Helper to safely replace processed output Blob and revoke previous ObjectURL
  const commitProcessedOutput = useCallback((blob, { resetSubtitlesBurned = false } = {}) => {
    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current)
      processedUrlRef.current = null
    }
    const nextUrl = URL.createObjectURL(blob)
    processedUrlRef.current = nextUrl
    setProcessedBlob(blob)
    setProcessedUrl(nextUrl)
    setCurrentTime(0)
    if (resetSubtitlesBurned) {
      setSubtitlesBurned(true)
    } else {
      setSubtitlesBurned(false)
    }
  }, [])

  // Decode & analyze audio for the currently active video blob (supports 25+ min videos via WORKERFS)
  const decodeAndAnalyzeBlob = useCallback(
    async (blob, db = thresholdDb, minDur = minSilenceDuration) => {
      if (!blob) return null
      setIsAnalyzingAudio(true)
      try {
        const audioData = await decodeAudioForAnalysis(blob, (pct) => {
          setStatus({
            phase: 'audio_analysis',
            progress: pct,
            message: `Extrayendo audio en modo bajo consumo (${pct}%)...`,
          })
        })
        decodedAudioBufferRef.current = audioData
        const result = analyzeSilences(audioData, db, minDur)
        setSilenceAnalysis(result)
        return result
      } catch (err) {
        decodedAudioBufferRef.current = null
        setSilenceAnalysis(null)
        setErrorBanner(err?.message || 'No se pudo analizar la pista de audio.')
        return null
      } finally {
        setIsAnalyzingAudio(false)
      }
    },
    [thresholdDb, minSilenceDuration]
  )

  // Re-compute silence segments instantaneously from cached mono PCM when sliders move
  useEffect(() => {
    const cached = decodedAudioBufferRef.current
    if (!cached) return
    const updated = analyzeSilences(cached, thresholdDb, minSilenceDuration)
    setSilenceAnalysis(updated)
  }, [thresholdDb, minSilenceDuration])

  // Handle user uploading or dropping a new video file (instant open for 25+ minute videos!)
  const handleFileSelected = useCallback(
    async (file) => {
      setErrorBanner(null)
      setIsPausedForReview(false)
      setPipelineSteps(null)
      pendingAutoShortBlobRef.current = null
      decodedAudioBufferRef.current = null
      setSilenceAnalysis(null)

      if (originalUrlRef.current) {
        URL.revokeObjectURL(originalUrlRef.current)
        originalUrlRef.current = null
      }
      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current)
        processedUrlRef.current = null
      }

      const nextUrl = URL.createObjectURL(file)
      originalUrlRef.current = nextUrl

      setOriginalFile(file)
      setOriginalUrl(nextUrl)
      setProcessedBlob(null)
      setProcessedUrl(null)
      setSubtitles([])
      setSubtitlesBurned(false)
      setCurrentTime(0)
      setDuration(0)
      setTrimRange({ start: 0, end: 0 })

      const isLargeVideo = file.size > LARGE_VIDEO_BYTES
      setTrimFastCopy(isLargeVideo)

      if (isLargeVideo) {
        // Large/long video (e.g. 25+ min): open immediately without blocking RAM on Web Audio decode
        setStatus({
          phase: 'idle',
          progress: 0,
          message: `Video largo cargado (${file.name} · ${formatFileSize(file.size)}) en modo bajo consumo (WORKERFS).`,
        })
        return
      }

      setStatus({
        phase: 'audio_analysis',
        progress: 35,
        message: 'Analizando audio del video con Web Audio API...',
      })

      await decodeAndAnalyzeBlob(file, thresholdDb, minSilenceDuration)

      setStatus({
        phase: 'idle',
        progress: 0,
        message: `Video cargado: ${file.name}`,
      })
    },
    [decodeAndAnalyzeBlob, thresholdDb, minSilenceDuration]
  )

  const handleLoadedMetadata = useCallback(({ duration: dur, width, height }) => {
    setDuration(dur)
    setVideoDims({ width, height })
    if (dur >= 180) {
      setTrimFastCopy(true)
    }
    setTrimRange((prev) => {
      if (prev.end <= 0 || prev.end > dur) {
        return { start: 0, end: Number(dur.toFixed(2)) }
      }
      return prev
    })
  }, [])

  const handleSeek = useCallback((seconds) => {
    const el = videoRef.current
    if (!el) return
    const clamped = Math.max(0, Math.min(el.duration || seconds, seconds))
    el.currentTime = clamped
    setCurrentTime(clamped)
  }, [])

  const handleRevertToOriginal = useCallback(async () => {
    if (!originalFile) return
    setErrorBanner(null)
    setIsPausedForReview(false)
    setPipelineSteps(null)
    pendingAutoShortBlobRef.current = null
    decodedAudioBufferRef.current = null
    setSilenceAnalysis(null)

    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current)
      processedUrlRef.current = null
    }
    setProcessedBlob(null)
    setProcessedUrl(null)
    setSubtitlesBurned(false)
    setCurrentTime(0)

    if (originalFile.size <= LARGE_VIDEO_BYTES) {
      await decodeAndAnalyzeBlob(originalFile, thresholdDb, minSilenceDuration)
    }
    setStatus({
      phase: 'idle',
      progress: 0,
      message: 'Restaurado al video original.',
    })
  }, [originalFile, decodeAndAnalyzeBlob, thresholdDb, minSilenceDuration])

  const handleDownloadMp4 = useCallback(() => {
    const target = processedBlob || originalFile
    if (!target) return
    const baseName = (originalFile?.name || 'video').replace(/\.[^.]+$/, '')
    const filename = `autocut_${baseName}.mp4`
    const url = URL.createObjectURL(target)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [processedBlob, originalFile])

  // Tool 1: Trim (supports fast stream-copy mode for 25+ minute videos)
  const handleExportTrim = useCallback(async () => {
    if (!activeBlob) return
    setErrorBanner(null)
    setIsProcessing(true)
    try {
      setStatus({
        phase: 'rendering',
        progress: 5,
        message: trimFastCopy
          ? 'Recortando segmento en modo ultrarrápido (-c copy)...'
          : 'Recortando segmento exacto con FFmpeg.wasm...',
      })
      const outBlob = await ffmpegService.trimVideo(
        activeBlob,
        { ...trimRange, fastCopy: trimFastCopy },
        (pct) => {
          setStatus({
            phase: 'rendering',
            progress: pct,
            message: `Renderizando recorte (${pct}%)...`,
          })
        }
      )
      commitProcessedOutput(outBlob)
      decodedAudioBufferRef.current = null
      setSilenceAnalysis(null)
      if (outBlob.size <= LARGE_VIDEO_BYTES) {
        await decodeAndAnalyzeBlob(outBlob, thresholdDb, minSilenceDuration)
      }
      setStatus({
        phase: 'idle',
        progress: 100,
        message: 'Recorte completado. Listo para descargar MP4.',
      })
    } catch (err) {
      setErrorBanner(err?.message || 'Error al recortar el video.')
      setStatus({ phase: 'error', progress: 0, message: err?.message || 'Error en recorte' })
    } finally {
      setIsProcessing(false)
    }
  }, [
    activeBlob,
    trimRange,
    trimFastCopy,
    commitProcessedOutput,
    decodeAndAnalyzeBlob,
    thresholdDb,
    minSilenceDuration,
  ])

  // Tool 2: Silence Removal (Jump Cuts)
  const handleApplyJumpCuts = useCallback(async () => {
    if (!activeBlob || !silenceAnalysis?.segments?.length) return
    setErrorBanner(null)
    setIsProcessing(true)
    try {
      setStatus({
        phase: 'rendering',
        progress: 5,
        message: `Uniendo ${silenceAnalysis.segments.length} bloques con voz (trim/atrim + concat)...`,
      })
      const outBlob = await ffmpegService.processJumpCutsAndFormat(
        activeBlob,
        { segments: silenceAnalysis.segments, verticalMode: 'none' },
        (pct) => {
          setStatus({
            phase: 'rendering',
            progress: pct,
            message: `Renderizando Jump Cuts (${pct}%)...`,
          })
        }
      )
      commitProcessedOutput(outBlob)
      decodedAudioBufferRef.current = null
      setSilenceAnalysis(null)
      if (outBlob.size <= LARGE_VIDEO_BYTES) {
        await decodeAndAnalyzeBlob(outBlob, thresholdDb, minSilenceDuration)
      }
      setStatus({
        phase: 'idle',
        progress: 100,
        message: `Silencios eliminados (${silenceAnalysis.silenceRemoved.toFixed(1)}s ahorrados).`,
      })
    } catch (err) {
      setErrorBanner(err?.message || 'Error al eliminar silencios.')
      setStatus({ phase: 'error', progress: 0, message: err?.message || 'Error en Jump Cuts' })
    } finally {
      setIsProcessing(false)
    }
  }, [activeBlob, silenceAnalysis, commitProcessedOutput, decodeAndAnalyzeBlob, thresholdDb, minSilenceDuration])

  // Tool 3: Vertical 9:16
  const handleApplyVertical = useCallback(async () => {
    if (!activeBlob) return
    setErrorBanner(null)
    setIsProcessing(true)
    try {
      const modeLabel = verticalMode === 'crop' ? 'Recorte centrado' : 'Fondo desenfocado'
      setStatus({
        phase: 'rendering',
        progress: 5,
        message: `Convirtiendo a vertical 9:16 (${modeLabel})...`,
      })
      const outBlob = await ffmpegService.convertToVertical(
        activeBlob,
        { mode: verticalMode },
        (pct) => {
          setStatus({
            phase: 'rendering',
            progress: pct,
            message: `Renderizando Vertical 9:16 (${pct}%)...`,
          })
        }
      )
      commitProcessedOutput(outBlob)
      setStatus({
        phase: 'idle',
        progress: 100,
        message: `Conversión a 9:16 (${modeLabel}) completada.`,
      })
    } catch (err) {
      setErrorBanner(err?.message || 'Error al convertir a formato vertical.')
      setStatus({ phase: 'error', progress: 0, message: err?.message || 'Error en 9:16' })
    } finally {
      setIsProcessing(false)
    }
  }, [activeBlob, verticalMode, commitProcessedOutput])

  // Tool 4A: Transcribe with local Whisper Web Worker (word-level voice sync + 90s streaming blocks for 25+ min videos)
  const handleTranscribeWhisper = useCallback(async () => {
    if (!activeBlob) return
    setErrorBanner(null)
    setIsProcessing(true)
    try {
      setStatus({
        phase: 'audio_analysis',
        progress: 10,
        message:
          activeBlob.size > LARGE_VIDEO_BYTES
            ? 'Extrayendo audio 16kHz en streaming WORKERFS (video largo)...'
            : 'Extrayendo audio a 16kHz mono...',
      })
      const audio16k = await extractAudio16kMono(activeBlob, (pct) => {
        setStatus({
          phase: 'audio_analysis',
          progress: pct,
          message: `Extrayendo audio 16kHz (${pct}%)...`,
        })
      })
      const audioDur = audio16k.length / 16000

      setStatus({
        phase: 'whisper_download',
        progress: 20,
        message: `Preparando ${whisperModel} en Web Worker...`,
      })

      const result = await whisperService.transcribe(audio16k, {
        model: whisperModel,
        language: whisperLanguage,
        wordTimestamps: true,
        onProgress: ({ stage, progress, message }) => {
          setStatus({
            phase: stage === 'transcribing' ? 'whisper_transcribe' : 'whisper_download',
            progress: progress ?? 50,
            message: message || 'Procesando con Whisper IA...',
          })
        },
      })

      const parsed = chunksToSubtitles(result.chunks, duration || audioDur, {
        wordLevel: result.wordLevel,
      })
      setSubtitles(parsed)
      setSubtitlesBurned(false)

      setStatus({
        phase: 'idle',
        progress: 100,
        message:
          parsed.length > 0
            ? `Transcripción sincronizada: ${parsed.length} bloques listos al ritmo de la voz.`
            : 'Whisper no detectó voz en el audio.',
      })
    } catch (err) {
      setErrorBanner(err?.message || 'Error al transcribir audio con Whisper.')
      setStatus({ phase: 'error', progress: 0, message: err?.message || 'Error en Whisper IA' })
    } finally {
      setIsProcessing(false)
    }
  }, [activeBlob, whisperModel, whisperLanguage, duration])

  // Tool 4B: Download .SRT
  const handleDownloadSrt = useCallback(() => {
    if (!subtitles.length) return
    const srtContent = generateSrt(subtitles)
    const blob = new Blob([srtContent], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const baseName = (originalFile?.name || 'subtitulos').replace(/\.[^.]+$/, '')
    const a = document.createElement('a')
    a.href = url
    a.download = `${baseName}.srt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [subtitles, originalFile])

  // Tool 4C: Burn Subtitles with Roboto-Bold.ttf in MEMFS
  const handleBurnSubtitles = useCallback(async () => {
    if (!activeBlob || !subtitles.length) return
    setErrorBanner(null)
    setIsProcessing(true)
    try {
      setStatus({
        phase: 'rendering',
        progress: 5,
        message: 'Quemando subtítulos con Roboto-Bold.ttf en FFmpeg.wasm...',
      })
      const isVertical = videoDims.height > videoDims.width
      const outBlob = await ffmpegService.burnSubtitles(
        activeBlob,
        { subtitles, style: subtitleStyle, isVertical },
        (pct) => {
          setStatus({
            phase: 'rendering',
            progress: pct,
            message: `Quemando subtítulos (${pct}%)...`,
          })
        }
      )
      commitProcessedOutput(outBlob, { resetSubtitlesBurned: true })
      setStatus({
        phase: 'idle',
        progress: 100,
        message: 'Subtítulos quemados en el MP4 final.',
      })
    } catch (err) {
      setErrorBanner(err?.message || 'Error al quemar subtítulos.')
      setStatus({ phase: 'error', progress: 0, message: err?.message || 'Error al quemar' })
    } finally {
      setIsProcessing(false)
    }
  }, [activeBlob, subtitles, subtitleStyle, videoDims, commitProcessedOutput])

  // Auto-Short Step 3 continuation (burn after manual subtitle review)
  const executeAutoShortBurn = useCallback(
    async (sourceBlob, subsToBurn, isVerticalOut, stepUpdater) => {
      stepUpdater(3, 'running', 'Quemando MP4...')
      setStatus({
        phase: 'rendering',
        progress: 5,
        message: 'Paso 3/3: Quemando subtítulos sincronizados con Roboto-Bold.ttf...',
      })

      const finalBlob = await ffmpegService.burnSubtitles(
        sourceBlob,
        {
          subtitles: subsToBurn,
          style: subtitleStyle,
          isVertical: isVerticalOut,
        },
        (pct) => {
          stepUpdater(3, 'running', `${pct}%`)
          setStatus({
            phase: 'rendering',
            progress: pct,
            message: `Paso 3/3: Renderizando video final (${pct}%)...`,
          })
        }
      )

      commitProcessedOutput(finalBlob, { resetSubtitlesBurned: true })
      stepUpdater(3, 'done', 'Completado')
      setStatus({
        phase: 'idle',
        progress: 100,
        message: 'Auto-Short completado. Tu MP4 final está listo para descargar.',
      })
    },
    [subtitleStyle, commitProcessedOutput]
  )

  // Auto-Short 1-Click Master Synchronized Pipeline
  const handleRunAutoShort = useCallback(async () => {
    if (!originalFile) return
    setErrorBanner(null)
    setIsPausedForReview(false)
    setIsProcessing(true)
    pendingAutoShortBlobRef.current = null

    const initSteps = {
      activeIndex: 1,
      items: [
        {
          id: 'step1',
          label:
            autoShortConfig.removeSilences && autoShortConfig.convertVertical
              ? 'Silencios + Vertical 9:16 (1 pasada)'
              : autoShortConfig.removeSilences
                ? 'Detectar y eliminar silencios'
                : 'Convertir a Vertical 9:16',
          state:
            autoShortConfig.removeSilences || autoShortConfig.convertVertical
              ? 'pending'
              : 'skipped',
          detail:
            autoShortConfig.removeSilences || autoShortConfig.convertVertical
              ? ''
              : 'Omitido',
        },
        {
          id: 'step2',
          label: 'Extraer audio y transcribir con Whisper IA',
          state: autoShortConfig.generateSubtitles ? 'pending' : 'skipped',
          detail: autoShortConfig.generateSubtitles ? '' : 'Omitido',
        },
        {
          id: 'step3',
          label: 'Quemar subtítulos y generar MP4 final',
          state: autoShortConfig.generateSubtitles ? 'pending' : 'skipped',
          detail: autoShortConfig.generateSubtitles ? '' : 'Omitido',
        },
      ],
    }

    setPipelineSteps(initSteps)

    const updateStep = (stepNumber, state, detail = '') => {
      setPipelineSteps((prev) => {
        if (!prev) return prev
        return {
          activeIndex: stepNumber,
          items: prev.items.map((item, idx) =>
            idx === stepNumber - 1 ? { ...item, state, detail } : item
          ),
        }
      })
    }

    try {
      // Always start cleanly from the original source file for maximum quality
      let workingBlob = originalFile
      const willBeVertical =
        autoShortConfig.convertVertical || videoDims.height > videoDims.width

      // === PASO 1: Detectar silencios + renderizar sin pausas (+ 9:16 en el mismo filtro) ===
      if (autoShortConfig.removeSilences || autoShortConfig.convertVertical) {
        updateStep(1, 'running', 'Analizando...')
        let segmentsToKeep = null

        if (autoShortConfig.removeSilences) {
          setStatus({
            phase: 'audio_analysis',
            progress: 15,
            message: 'Paso 1/3: Analizando silencios (Web Audio / WORKERFS)...',
          })
          const audioData = await decodeAudioForAnalysis(originalFile, (pct) => {
            updateStep(1, 'running', `Audio ${pct}%`)
            setStatus({
              phase: 'audio_analysis',
              progress: pct,
              message: `Paso 1/3: Extrayendo audio en streaming (${pct}%)...`,
            })
          })
          decodedAudioBufferRef.current = audioData
          const analysis = analyzeSilences(audioData, thresholdDb, minSilenceDuration)
          setSilenceAnalysis(analysis)

          if (analysis.segments.length === 0) {
            throw new Error(
              `Con el umbral actual (${thresholdDb} dB) no se detectó voz. Reduce el umbral en la pestaña Silencios.`
            )
          }
          segmentsToKeep = analysis.segments
        }

        const vMode = autoShortConfig.convertVertical ? verticalMode : 'none'
        updateStep(1, 'running', 'Renderizando 0%')
        setStatus({
          phase: 'rendering',
          progress: 10,
          message: 'Paso 1/3: Renderizando video sin pausas en FFmpeg.wasm...',
        })

        workingBlob = await ffmpegService.processJumpCutsAndFormat(
          originalFile,
          { segments: segmentsToKeep, verticalMode: vMode },
          (pct) => {
            updateStep(1, 'running', `${pct}%`)
            setStatus({
              phase: 'rendering',
              progress: pct,
              message: `Paso 1/3: Procesando cortes${autoShortConfig.convertVertical ? ' + 9:16' : ''} (${pct}%)...`,
            })
          }
        )

        commitProcessedOutput(workingBlob)
        updateStep(1, 'done', 'Completado')
      }

      // === PASO 2: Extraer audio DEL VIDEO YA RECORTADO y ejecutar Whisper en Web Worker ===
      if (autoShortConfig.generateSubtitles) {
        updateStep(2, 'running', 'Audio 16kHz...')
        setStatus({
          phase: 'audio_analysis',
          progress: 15,
          message: 'Paso 2/3: Extrayendo audio 16kHz del video ya recortado...',
        })

        const cutAudio16k = await extractAudio16kMono(workingBlob, (pct) => {
          updateStep(2, 'running', `Audio ${pct}%`)
          setStatus({
            phase: 'audio_analysis',
            progress: pct,
            message: `Paso 2/3: Extrayendo audio 16kHz (${pct}%)...`,
          })
        })
        const cutDuration = cutAudio16k.length / 16000

        updateStep(2, 'running', 'Whisper IA...')
        const result = await whisperService.transcribe(cutAudio16k, {
          model: whisperModel,
          language: whisperLanguage,
          wordTimestamps: true,
          onProgress: ({ stage, progress, message }) => {
            const pct = Math.round(progress ?? 50)
            updateStep(
              2,
              'running',
              stage === 'transcribing' ? `${pct}%` : `Descarga ${pct}%`
            )
            setStatus({
              phase: stage === 'transcribing' ? 'whisper_transcribe' : 'whisper_download',
              progress: pct,
              message: `Paso 2/3: ${message || 'Transcribiendo con Whisper IA...'}`,
            })
          },
        })

        const syncedSubtitles = chunksToSubtitles(result.chunks, cutDuration, {
          wordLevel: result.wordLevel,
        })
        setSubtitles(syncedSubtitles)
        setSubtitlesBurned(false)
        updateStep(2, 'done', `${syncedSubtitles.length} líneas`)

        if (syncedSubtitles.length === 0) {
          updateStep(3, 'skipped', 'Sin voz detectada')
          setStatus({
            phase: 'idle',
            progress: 100,
            message: 'Paso 1 y 2 completados, pero Whisper no detectó subtítulos para quemar.',
          })
          return
        }

        // === PASO 3: Pausa opcional para revisar/editar o quemar directamente ===
        if (autoShortConfig.pauseForReview) {
          pendingAutoShortBlobRef.current = workingBlob
          pendingAutoShortIsVerticalRef.current = willBeVertical
          updateStep(3, 'paused', 'Esperando revisión')
          setIsPausedForReview(true)
          setStatus({
            phase: 'paused_review',
            progress: 70,
            message: 'Edita los subtítulos y pulsa "Continuar y Quemar" para el MP4 final.',
          })
          return
        }

        await executeAutoShortBurn(workingBlob, syncedSubtitles, willBeVertical, updateStep)
      } else {
        setStatus({
          phase: 'idle',
          progress: 100,
          message: 'Auto-Short completado. Tu MP4 final está listo para descargar.',
        })
      }
    } catch (err) {
      setErrorBanner(err?.message || 'Ocurrió un error durante el pipeline Auto-Short.')
      setPipelineSteps((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.state === 'running' ? { ...item, state: 'error', detail: 'Error' } : item
          ),
        }
      })
      setStatus({
        phase: 'error',
        progress: 0,
        message: err?.message || 'Error en Auto-Short',
      })
    } finally {
      setIsProcessing(false)
    }
  }, [
    originalFile,
    autoShortConfig,
    thresholdDb,
    minSilenceDuration,
    verticalMode,
    whisperModel,
    whisperLanguage,
    videoDims,
    commitProcessedOutput,
    executeAutoShortBurn,
  ])

  const handleContinueAutoShortBurn = useCallback(async () => {
    const sourceBlob = pendingAutoShortBlobRef.current || activeBlob
    if (!sourceBlob || !subtitles.length) return

    setErrorBanner(null)
    setIsProcessing(true)

    const updateStep = (stepNumber, state, detail = '') => {
      setPipelineSteps((prev) => {
        if (!prev) return prev
        return {
          activeIndex: stepNumber,
          items: prev.items.map((item, idx) =>
            idx === stepNumber - 1 ? { ...item, state, detail } : item
          ),
        }
      })
    }

    try {
      await executeAutoShortBurn(
        sourceBlob,
        subtitles,
        pendingAutoShortIsVerticalRef.current,
        updateStep
      )
      setIsPausedForReview(false)
      pendingAutoShortBlobRef.current = null
    } catch (err) {
      updateStep(3, 'error', 'Error')
      setErrorBanner(err?.message || 'Error al quemar subtítulos en el paso final.')
      setStatus({ phase: 'error', progress: 0, message: err?.message || 'Error al quemar' })
    } finally {
      setIsProcessing(false)
    }
  }, [activeBlob, subtitles, executeAutoShortBurn])

  const handleCancelAutoShortReview = useCallback(() => {
    setIsPausedForReview(false)
    pendingAutoShortBlobRef.current = null
    setPipelineSteps((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        items: prev.items.map((item, idx) =>
          idx === 2 ? { ...item, state: 'skipped', detail: 'Cancelado' } : item
        ),
      }
    })
    setStatus({
      phase: 'idle',
      progress: 0,
      message: 'Revisión cancelada. Puedes quemar los subtítulos más tarde desde Subtítulos IA.',
    })
  }, [])

  // === Optional Module: Modo Guion JSON ===
  const handleToggleJsonMode = useCallback(() => {
    setJsonModeEnabled((prev) => {
      const next = !prev
      if (next) {
        setActiveTab('jsonscript')
      } else {
        setActiveTab((current) => (current === 'jsonscript' ? 'autoshort' : current))
      }
      return next
    })
  }, [])

  const handleLoadJsonText = useCallback((text) => {
    setErrorBanner(null)
    const res = parseAndValidateJsonScript(text)
    if (!res.ok) {
      setJsonValidationErrors(res.errors)
      return false
    }
    setJsonValidationErrors([])
    setParsedJsonScript(res.script)
    setJsonClips(res.clips)
    setJsonSubtitles(res.subtitles)
    setJsonSrt(res.srt)
    setJsonLocalizationStats(null)
    setStatus({
      phase: 'idle',
      progress: 0,
      message: `Guion JSON cargado: "${res.script.project.title}" (${res.clips.length} clips).`,
    })
    return true
  }, [])

  const handleUpdateJsonClip = useCallback((uid, patch) => {
    setJsonClips((prev) =>
      prev.map((clip) => {
        if (clip.uid !== uid) return clip
        const updated = { ...clip, ...patch }
        const valid =
          typeof updated.source_start === 'number' &&
          typeof updated.source_end === 'number' &&
          updated.source_end > updated.source_start
        return {
          ...updated,
          status: valid ? 'found' : 'missing',
          matchedText: valid ? updated.matchedText || 'Editado manualmente' : updated.matchedText,
        }
      })
    )
  }, [])

  const handleLocalizeJsonScenes = useCallback(async () => {
    if (!originalFile || !parsedJsonScript || jsonClips.length === 0) return
    setErrorBanner(null)
    setIsProcessing(true)
    try {
      setStatus({
        phase: 'audio_analysis',
        progress: 15,
        message: 'Extrayendo audio a 16kHz del video original para localizar escenas...',
      })
      const audio16k = await extractAudio16kMono(originalFile, (pct) => {
        setStatus({
          phase: 'audio_analysis',
          progress: pct,
          message: `Extrayendo audio 16kHz del video (${pct}%)...`,
        })
      })
      const audioDuration = audio16k.length / 16000

      setStatus({
        phase: 'whisper_download',
        progress: 25,
        message: `Ejecutando ${whisperModel} en Web Worker para localizar frases clave...`,
      })

      const result = await whisperService.transcribe(audio16k, {
        model: whisperModel,
        language: whisperLanguage,
        wordTimestamps: false,
        onProgress: ({ stage, progress, message }) => {
          setStatus({
            phase: stage === 'transcribing' ? 'whisper_transcribe' : 'whisper_download',
            progress: progress ?? 50,
            message: message || 'Transcribiendo con Whisper IA...',
          })
        },
      })

      const matched = resolveClipsWithTranscript(
        jsonClips,
        result.chunks,
        parsedJsonScript.project.ignore_commercial_keywords,
        duration || audioDuration
      )

      setJsonClips(matched.clips)
      setJsonLocalizationStats({
        foundCount: matched.foundCount,
        missingCount: matched.missingCount,
        ignoredCommercialCount: matched.ignoredCommercialCount,
        totalChunks: matched.totalChunks,
      })

      setStatus({
        phase: 'idle',
        progress: 100,
        message: `Localización completada: ${matched.foundCount} encontrados, ${matched.missingCount} pendientes.`,
      })
    } catch (err) {
      setErrorBanner(err?.message || 'Error al localizar escenas con Whisper IA.')
      setStatus({
        phase: 'error',
        progress: 0,
        message: err?.message || 'Error en localización IA',
      })
    } finally {
      setIsProcessing(false)
    }
  }, [originalFile, parsedJsonScript, jsonClips, whisperModel, whisperLanguage, duration])

  const handleDownloadJsonSrt = useCallback(() => {
    if (!jsonSrt) return
    const blob = new Blob([jsonSrt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const safeTitle = (parsedJsonScript?.project?.title || 'guion_json')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
    const a = document.createElement('a')
    a.href = url
    a.download = `${safeTitle}.srt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [jsonSrt, parsedJsonScript])

  const handleRenderFromJson = useCallback(async () => {
    if (!originalFile || !parsedJsonScript) return
    setErrorBanner(null)
    setIsProcessing(true)
    try {
      const { project } = parsedJsonScript
      setStatus({
        phase: 'rendering',
        progress: 5,
        message: 'Renderizando video completo desde Guion JSON en FFmpeg.wasm...',
      })

      const outBlob = await ffmpegService.renderFromJsonScript(
        originalFile,
        {
          clips: jsonClips,
          aspectRatio: project.aspect_ratio,
          verticalMode,
          originalVolume: project.audio_strategy.original_video_volume,
          voiceoverFile: jsonVoiceoverFile,
          voiceoverVolume: project.audio_strategy.voiceover_volume,
          subtitles: jsonSubtitles,
          srtContent: jsonSrt,
          subtitleStyle: {
            fontSize:
              project.subtitle_style.fontSize !== undefined
                ? project.subtitle_style.fontSize
                : subtitleStyle.fontSize,
            color: project.subtitle_style.color || subtitleStyle.color,
            borderWidth: project.subtitle_style.borderWidth ?? subtitleStyle.borderWidth,
            wordByWord: subtitleStyle.wordByWord,
          },
        },
        (pct) => {
          setStatus({
            phase: 'rendering',
            progress: pct,
            message: `Renderizando Guion JSON (${pct}%)...`,
          })
        }
      )

      commitProcessedOutput(outBlob, { resetSubtitlesBurned: true })
      setStatus({
        phase: 'idle',
        progress: 100,
        message: `Renderizado "${project.title}" completado. Listo para descargar MP4.`,
      })
    } catch (err) {
      setErrorBanner(err?.message || 'Error al renderizar video desde el Guion JSON.')
      setStatus({
        phase: 'error',
        progress: 0,
        message: err?.message || 'Error en render JSON',
      })
    } finally {
      setIsProcessing(false)
    }
  }, [
    originalFile,
    parsedJsonScript,
    jsonClips,
    verticalMode,
    jsonVoiceoverFile,
    jsonSubtitles,
    jsonSrt,
    subtitleStyle,
    commitProcessedOutput,
  ])

  const showLiveSubtitleOverlay = useMemo(() => {
    return subtitles.length > 0 && !subtitlesBurned
  }, [subtitles.length, subtitlesBurned])

  const toolsDisabled = !originalFile || ffmpegStatus.state !== 'ready'

  return (
    <div className="flex min-h-screen lg:h-screen flex-col overflow-x-auto overflow-y-auto bg-[#090B0E] text-[#F3F5F8]">
      {/* Top Studio Header */}
      <header className="flex h-14 min-w-0 shrink-0 items-center justify-between gap-3 overflow-x-auto border-b border-white/[0.08] bg-[#11141A] px-4 sm:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-[#090B0E] shadow-sm">
            <Film className="h-4.5 w-4.5 stroke-[2.25]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                AutoCut Web
              </h1>
              <span className="hidden rounded border border-white/10 bg-[#181D26] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA4B2] sm:inline">
                100% EN NAVEGADOR
              </span>
            </div>
          </div>
        </div>

        {/* File info, Optional JSON Mode Toggle & Actions */}
        <div className="flex shrink-0 items-center gap-2.5">
          {/* Visible ON/OFF Toggle for Modo Guion JSON */}
          <button
            id="toggle-json-mode"
            type="button"
            role="switch"
            aria-checked={jsonModeEnabled}
            onClick={handleToggleJsonMode}
            className={`inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              jsonModeEnabled
                ? 'border-amber-500/45 bg-amber-500/12 text-amber-200'
                : 'border-white/10 bg-[#181D26] text-[#C8D0DC] hover:border-white/25 hover:text-white'
            }`}
          >
            <FileJson className={`h-3.5 w-3.5 ${jsonModeEnabled ? 'text-amber-400' : 'text-[#8C96A6]'}`} />
            <span className="whitespace-nowrap">Modo Guion JSON</span>
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                jsonModeEnabled ? 'bg-amber-500' : 'bg-white/15'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-[#090B0E] transition-transform ${
                  jsonModeEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          {originalFile && (
            <>
              <div className="hidden items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0D1015] px-2.5 py-1 text-xs md:flex">
                <span className="max-w-[180px] truncate font-medium text-[#E2E8F0]">
                  {originalFile.name}
                </span>
                <span className="font-mono text-[11px] text-[#7D8797]">
                  {formatFileSize((processedBlob || originalFile).size)}
                </span>
              </div>

              <input
                ref={filePickerRef}
                type="file"
                accept=".mp4,.mov,video/mp4,video/quicktime"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) handleFileSelected(file)
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => filePickerRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#181D26] px-2.5 text-xs font-medium text-[#C8D0DC] transition-colors hover:border-white/25 hover:text-white disabled:opacity-40"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cambiar video</span>
              </button>
            </>
          )}

          <button
            id="btn-download-mp4"
            type="button"
            disabled={!processedBlob || isProcessing}
            onClick={handleDownloadMp4}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-[#06130D] transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#647084]"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar MP4
          </button>
        </div>
      </header>

      {/* Dismissible Error Banner */}
      {errorBanner && (
        <div
          role="alert"
          className="flex shrink-0 items-start justify-between gap-3 border-b border-rose-500/30 bg-rose-950/50 px-4 py-2 text-xs text-rose-200"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span className="break-words font-mono text-[11px] leading-relaxed">{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="rounded p-0.5 text-rose-300 hover:bg-rose-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Editor Workspace */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto lg:flex-row">
        {/* Left/Center Video Stage or DropZone */}
        <section className="flex min-h-[340px] min-w-0 flex-1 flex-col overflow-auto lg:min-h-0">
          {!originalFile ? (
            <DropZone onFileSelected={handleFileSelected} />
          ) : (
            <VideoPlayer
              videoRef={videoRef}
              videoUrl={activeUrl}
              isEdited={isEdited}
              onRevertToOriginal={handleRevertToOriginal}
              currentTime={currentTime}
              duration={duration}
              videoDims={videoDims}
              onTimeUpdate={setCurrentTime}
              onLoadedMetadata={handleLoadedMetadata}
              activeTab={activeTab}
              trimRange={trimRange}
              silenceAnalysis={silenceAnalysis}
              subtitles={subtitles}
              subtitleStyle={subtitleStyle}
              showLiveSubtitles={showLiveSubtitleOverlay}
              isProcessing={isProcessing}
            />
          )}
        </section>

        {/* Right Tool Inspector Panel (5 Tabs, or 6 with Modo Guion JSON enabled) */}
        <aside className="flex min-h-0 min-w-0 w-full shrink-0 flex-col border-t border-white/[0.08] bg-[#11141A] lg:w-[410px] lg:border-t-0 lg:border-l xl:w-[440px]">
          {/* Segmented Tool Navigation */}
          <nav
            aria-label="Herramientas de edición"
            className="shrink-0 overflow-x-auto border-b border-white/[0.08] bg-[#0D1015] p-1.5"
          >
            <div
              className={`grid gap-1 ${
                jsonModeEnabled ? 'min-w-[360px] grid-cols-6' : 'min-w-[300px] grid-cols-5'
              }`}
            >
              {visibleTabs.map((tab) => {
                const Icon = tab.icon
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    id={`tab-${tab.id}`}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center transition-colors ${
                      active
                        ? 'bg-[#1C222D] text-amber-400 shadow-sm'
                        : 'text-[#8C96A6] hover:bg-white/[0.04] hover:text-[#E2E8F0]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="w-full truncate text-[10px] font-medium leading-none">
                      {tab.label}
                    </span>
                  </button>
                )
              })}
            </div>
          </nav>

          {/* Active Panel Body */}
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-auto p-4 sm:p-5">
            {activeTab === 'autoshort' && (
              <AutoShortPanel
                config={autoShortConfig}
                onConfigChange={setAutoShortConfig}
                thresholdDb={thresholdDb}
                minSilenceDuration={minSilenceDuration}
                silenceAnalysis={silenceAnalysis}
                verticalMode={verticalMode}
                onVerticalModeChange={setVerticalMode}
                whisperModel={whisperModel}
                onWhisperModelChange={setWhisperModel}
                whisperLanguage={whisperLanguage}
                onWhisperLanguageChange={setWhisperLanguage}
                subtitleStyle={subtitleStyle}
                onSubtitleStyleChange={setSubtitleStyle}
                pipelineSteps={pipelineSteps}
                isPausedForReview={isPausedForReview}
                subtitles={subtitles}
                onSubtitlesChange={setSubtitles}
                currentTime={currentTime}
                onSeek={handleSeek}
                onRunPipeline={handleRunAutoShort}
                onContinueAndBurn={handleContinueAutoShortBurn}
                onCancelReview={handleCancelAutoShortReview}
                disabled={toolsDisabled}
                hasVideo={Boolean(originalFile)}
                ffmpegState={ffmpegStatus.state}
                isProcessing={isProcessing}
              />
            )}

            {activeTab === 'trim' && (
              <TrimPanel
                duration={duration}
                currentTime={currentTime}
                trimRange={trimRange}
                onTrimRangeChange={setTrimRange}
                fastCopy={trimFastCopy}
                onFastCopyChange={setTrimFastCopy}
                onSeek={handleSeek}
                onExportTrim={handleExportTrim}
                disabled={toolsDisabled}
                isProcessing={isProcessing}
              />
            )}

            {activeTab === 'silence' && (
              <SilencePanel
                thresholdDb={thresholdDb}
                minSilenceDuration={minSilenceDuration}
                onThresholdChange={setThresholdDb}
                onMinSilenceChange={setMinSilenceDuration}
                silenceAnalysis={silenceAnalysis}
                isAnalyzing={isAnalyzingAudio}
                onReanalyze={() =>
                  decodeAndAnalyzeBlob(activeBlob, thresholdDb, minSilenceDuration)
                }
                onApplyJumpCuts={handleApplyJumpCuts}
                disabled={toolsDisabled}
                isProcessing={isProcessing}
              />
            )}

            {activeTab === 'vertical' && (
              <VerticalPanel
                verticalMode={verticalMode}
                onVerticalModeChange={setVerticalMode}
                onApplyVertical={handleApplyVertical}
                disabled={toolsDisabled}
                isProcessing={isProcessing}
              />
            )}

            {activeTab === 'subtitles' && (
              <SubtitlesPanel
                model={whisperModel}
                onModelChange={setWhisperModel}
                language={whisperLanguage}
                onLanguageChange={setWhisperLanguage}
                subtitles={subtitles}
                onSubtitlesChange={setSubtitles}
                subtitleStyle={subtitleStyle}
                onSubtitleStyleChange={setSubtitleStyle}
                currentTime={currentTime}
                onSeek={handleSeek}
                onTranscribe={handleTranscribeWhisper}
                onDownloadSrt={handleDownloadSrt}
                onBurnSubtitles={handleBurnSubtitles}
                disabled={toolsDisabled}
                isProcessing={isProcessing}
              />
            )}

            {jsonModeEnabled && activeTab === 'jsonscript' && (
              <JsonScriptPanel
                rawJsonText={rawJsonText}
                onRawJsonTextChange={setRawJsonText}
                validationErrors={jsonValidationErrors}
                parsedScript={parsedJsonScript}
                clips={jsonClips}
                jsonSubtitles={jsonSubtitles}
                localizationStats={jsonLocalizationStats}
                onLoadJsonText={handleLoadJsonText}
                onUpdateClip={handleUpdateJsonClip}
                voiceoverFile={jsonVoiceoverFile}
                onVoiceoverFileChange={setJsonVoiceoverFile}
                verticalMode={verticalMode}
                onVerticalModeChange={setVerticalMode}
                whisperModel={whisperModel}
                onWhisperModelChange={setWhisperModel}
                whisperLanguage={whisperLanguage}
                onWhisperLanguageChange={setWhisperLanguage}
                onLocalizeWithWhisper={handleLocalizeJsonScenes}
                onDownloadJsonSrt={handleDownloadJsonSrt}
                onRenderFromJson={handleRenderFromJson}
                onSeek={handleSeek}
                disabled={toolsDisabled}
                isProcessing={isProcessing}
              />
            )}
          </div>
        </aside>
      </main>

      {/* Bottom Detailed Status Bar */}
      <StatusBar
        ffmpegStatus={ffmpegStatus}
        status={status}
        onRetryFfmpeg={handleRetryFfmpeg}
      />
    </div>
  )
}

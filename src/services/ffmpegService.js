import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile } from '@ffmpeg/util'
import { getSubtitleWords, wrapSubtitleLines } from '../utils/subtitles'

const FONT_MEMFS_NAME = 'Roboto-Bold.ttf'
const FONT_RELATIVE_PATH = './fonts/Roboto-Bold.ttf'
const WORKERFS_MOUNT_DIR = '/work'
const LOAD_TIMEOUT_MS = 20000
const MAX_PROGRESSIVE_WORD_EVENTS = 420

const fetchAsBlobURL = async (relativePath, mimeType) => {
  const res = await fetch(relativePath)
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} al cargar ${relativePath}`)
  }
  const buffer = await res.arrayBuffer()
  return URL.createObjectURL(new Blob([buffer], { type: mimeType }))
}

/**
 * Expands subtitle blocks into timed caption events.
 * When `wordByWord` is enabled (default), each word appears progressively at the exact moment spoken.
 * For ultra-long videos (>420 word steps), automatically falls back to tight synchronized phrase blocks
 * so the FFmpeg filtergraph stays fast and within browser WASM memory limits.
 */
function expandSubtitleEvents(validSubs, { wordByWord = true } = {}) {
  if (!wordByWord) {
    return validSubs.map((sub) => ({
      start: Math.max(0, Number(sub.start) || 0),
      end: Math.max((Number(sub.start) || 0) + 0.1, Number(sub.end) || (Number(sub.start) || 0) + 1),
      text: sub.text.trim(),
    }))
  }

  const expanded = []
  for (const sub of validSubs) {
    const words = getSubtitleWords(sub)
    if (words.length <= 1) {
      expanded.push({
        start: Math.max(0, Number(sub.start) || 0),
        end: Math.max((Number(sub.start) || 0) + 0.1, Number(sub.end) || (Number(sub.start) || 0) + 1),
        text: sub.text.trim(),
      })
      continue
    }

    const subEnd = Math.max(Number(sub.end) || words[words.length - 1].end, words[words.length - 1].end)
    for (let i = 0; i < words.length; i += 1) {
      const stepStart = Math.max(0, words[i].start)
      const nextStart = i + 1 < words.length ? words[i + 1].start : subEnd
      const stepEnd = Math.max(stepStart + 0.05, nextStart)
      expanded.push({
        start: stepStart,
        end: stepEnd,
        text: words
          .slice(0, i + 1)
          .map((w) => w.text)
          .join(' '),
      })
    }

    if (expanded.length > MAX_PROGRESSIVE_WORD_EVENTS) {
      // Long video safety valve: keep tight synchronized micro-phrases without overloading filtergraph
      return validSubs.map((s) => ({
        start: Math.max(0, Number(s.start) || 0),
        end: Math.max((Number(s.start) || 0) + 0.1, Number(s.end) || (Number(s.start) || 0) + 1),
        text: s.text.trim(),
      }))
    }
  }

  return expanded
}

function normalizeFontSize(rawValue, fallback = 36) {
  const num = Number(rawValue)
  if (!Number.isFinite(num)) return fallback
  return Math.max(0, Math.min(200, Math.round(num)))
}

class FFmpegService {
  constructor() {
    this.ffmpeg = null
    this.loadPromise = null
    this.loaded = false
    this.fontWritten = false
    this.activeProgressCallback = null
    this.activeLogCallback = null
  }

  getDiagnostics() {
    const isLoaded = Boolean(this.ffmpeg?.loaded && this.loaded)
    return {
      loaded: isLoaded,
      multithreaded: false,
      crossOriginIsolated: Boolean(globalThis.crossOriginIsolated),
      sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    }
  }

  reset() {
    if (this.ffmpeg) {
      try {
        this.ffmpeg.terminate()
      } catch {
        // Ignore termination errors
      }
    }
    this.ffmpeg = null
    this.loadPromise = null
    this.loaded = false
    this.fontWritten = false
  }

  async load(onStatus = null) {
    // Singleton guard: safe against React StrictMode double-mount
    if (this.loaded && this.ffmpeg?.loaded) {
      return this.getDiagnostics()
    }
    if (this.loadPromise) {
      return this.loadPromise
    }

    this.loadPromise = (async () => {
      const ffmpeg = new FFmpeg()
      const controller = new AbortController()
      let timeoutId = null

      ffmpeg.on('progress', ({ progress }) => {
        if (typeof this.activeProgressCallback === 'function') {
          const pct = Math.max(0, Math.min(100, Math.round((progress || 0) * 100)))
          this.activeProgressCallback(pct)
        }
      })

      ffmpeg.on('log', ({ type, message }) => {
        console.log(`[FFmpeg.wasm:${type || 'info'}]`, message)
        if (typeof this.activeLogCallback === 'function') {
          this.activeLogCallback(message)
        }
      })

      try {
        if (onStatus) {
          onStatus('Cargando archivos locales con fetch relativo...')
        }

        const classWorkerURL = await fetchAsBlobURL('./ffmpeg/worker.bundle.js', 'text/javascript')
        const coreURL = await fetchAsBlobURL('./ffmpeg/ffmpeg-core.js', 'text/javascript')
        const wasmURL = await fetchAsBlobURL('./ffmpeg/ffmpeg-core.wasm', 'application/wasm')

        console.log('Blob URLs generadas:', { classWorkerURL, coreURL, wasmURL })

        if (onStatus) {
          onStatus('Inicializando WebAssembly (timeout 20s)...')
        }

        const timeoutPromise = new Promise((_, reject) => {
          timeoutId = setTimeout(() => {
            controller.abort()
            reject(
              new Error(
                'Tiempo de espera agotado (20s) al inicializar FFmpeg.wasm. Revisa la consola y pulsa Reintentar.'
              )
            )
          }, LOAD_TIMEOUT_MS)
        })

        await Promise.race([
          ffmpeg.load(
            {
              classWorkerURL,
              coreURL,
              wasmURL,
            },
            { signal: controller.signal }
          ),
          timeoutPromise,
        ])

        clearTimeout(timeoutId)
        timeoutId = null

        if (!ffmpeg.loaded) {
          throw new Error('ffmpeg.load() finalizó pero ffmpeg.loaded sigue siendo false.')
        }

        this.ffmpeg = ffmpeg
        this.loaded = true

        if (typeof globalThis !== 'undefined') {
          globalThis.__autocutFFmpeg = ffmpeg
        }

        console.log(
          '[FFmpeg.wasm] ffmpeg.load() resuelto correctamente. ffmpeg.loaded =',
          ffmpeg.loaded
        )

        // Pre-load local Roboto-Bold.ttf into MEMFS (non-fatal during startup; retried before burning)
        try {
          await this.ensureFontLoaded()
        } catch (fontErr) {
          console.warn('[FFmpeg.wasm] Aviso al precargar Roboto-Bold.ttf:', fontErr)
        }

        return this.getDiagnostics()
      } catch (err) {
        if (timeoutId) clearTimeout(timeoutId)
        try {
          ffmpeg.terminate()
        } catch {
          // Ignore termination errors
        }
        this.ffmpeg = null
        this.loadPromise = null
        this.loaded = false
        console.error('[FFmpeg.wasm] Error al inicializar:', err)
        const detail = err instanceof Error ? err.message : String(err)
        throw new Error(detail || 'Error desconocido al inicializar FFmpeg.wasm')
      }
    })()

    return this.loadPromise
  }

  async ensureFontLoaded() {
    if (!this.ffmpeg || !this.loaded) {
      await this.load()
    }
    if (this.fontWritten) return

    const res = await fetch(FONT_RELATIVE_PATH)
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} al cargar ${FONT_RELATIVE_PATH}`)
    }
    const fontData = new Uint8Array(await res.arrayBuffer())
    await this.ffmpeg.writeFile(FONT_MEMFS_NAME, fontData)
    this.fontWritten = true

    // Register the already-loaded Roboto-Bold.ttf buffer for live caption previews (zero extra network fetch)
    if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && document.fonts) {
      try {
        const face = new FontFace('Roboto Subtitle', fontData.slice().buffer, {
          weight: '700',
          style: 'normal',
        })
        await face.load()
        document.fonts.add(face)
      } catch {
        // Non-fatal: fallback sans-serif font will be used for preview while FFmpeg still uses Roboto-Bold.ttf
      }
    }
  }

  async cleanupFiles(files) {
    if (!this.ffmpeg) return
    for (const file of files) {
      try {
        await this.ffmpeg.deleteFile(file)
      } catch {
        // Ignore missing temporary files
      }
    }
  }

  getInputFilename(blob) {
    const name = blob?.name?.toLowerCase() || ''
    if (name.endsWith('.mov')) return 'input.mov'
    if (name.endsWith('.webm')) return 'input.webm'
    return 'input.mp4'
  }

  /**
   * Mounts a File/Blob via WORKERFS (zero MEMFS RAM duplication — enables 25+ minute / 1GB+ videos)
   * with automatic fallback to MEMFS writeFile if WORKERFS is unavailable.
   */
  async mountInputBlob(inputBlob, inputName) {
    try {
      try {
        await this.ffmpeg.createDir(WORKERFS_MOUNT_DIR)
      } catch {
        // Directory may already exist
      }
      try {
        await this.ffmpeg.unmount(WORKERFS_MOUNT_DIR)
      } catch {
        // Not mounted yet
      }

      const mountOptions =
        typeof File !== 'undefined' && inputBlob instanceof File
          ? { files: [inputBlob] }
          : { blobs: [{ name: inputName, data: inputBlob }] }
      const mountedFileName =
        typeof File !== 'undefined' && inputBlob instanceof File ? inputBlob.name : inputName

      await this.ffmpeg.mount('WORKERFS', mountOptions, WORKERFS_MOUNT_DIR)
      return {
        inputPath: `${WORKERFS_MOUNT_DIR}/${mountedFileName}`,
        mounted: true,
      }
    } catch (mountErr) {
      console.warn('[FFmpeg.wasm] WORKERFS mount fallback a MEMFS:', mountErr)
      await this.ffmpeg.writeFile(inputName, await fetchFile(inputBlob))
      return {
        inputPath: inputName,
        mounted: false,
      }
    }
  }

  async unmountInput(mounted) {
    if (!mounted || !this.ffmpeg) return
    try {
      await this.ffmpeg.unmount(WORKERFS_MOUNT_DIR)
    } catch {
      // Ignore unmount errors
    }
  }

  /**
   * Executes an FFmpeg job using WORKERFS zero-copy input mounting, progress tracking, and strict cleanup.
   */
  async runJob({
    inputBlob,
    extraFiles = [],
    args,
    outputName = 'output.mp4',
    outputMime = 'video/mp4',
    returnUint8 = false,
    onProgress,
  }) {
    await this.load()

    const inputName = this.getInputFilename(inputBlob)
    const filesToClean = [outputName]
    const logs = []
    let mounted = false

    this.activeProgressCallback = onProgress || null
    this.activeLogCallback = (msg) => {
      logs.push(msg)
      if (logs.length > 40) logs.shift()
    }

    try {
      const mountResult = await this.mountInputBlob(inputBlob, inputName)
      mounted = mountResult.mounted
      if (!mounted) {
        filesToClean.push(inputName)
      }

      for (const item of extraFiles) {
        await this.ffmpeg.writeFile(item.name, item.data)
        filesToClean.push(item.name)
      }

      const resolvedArgs = args.map((arg) => (arg === '__INPUT__' ? mountResult.inputPath : arg))
      const exitCode = await this.ffmpeg.exec(resolvedArgs)

      if (exitCode !== 0) {
        const tail = logs.slice(-6).join(' | ')
        throw new Error(`FFmpeg falló (código ${exitCode}). ${tail}`)
      }

      const data = await this.ffmpeg.readFile(outputName)
      const uint8 = data instanceof Uint8Array ? data : new Uint8Array(data)
      if (returnUint8) {
        return uint8
      }
      return new Blob([uint8.buffer], { type: outputMime })
    } finally {
      this.activeProgressCallback = null
      this.activeLogCallback = null
      await this.cleanupFiles(filesToClean)
      await this.unmountInput(mounted)
    }
  }

  /**
   * Streams lightweight mono Float32 PCM audio directly out of long/large videos (25+ min)
   * using WORKERFS — avoids Web Audio decodeAudioData OOM crashes.
   */
  async extractMonoPcm(inputBlob, sampleRate = 16000, onProgress = null) {
    const uint8 = await this.runJob({
      inputBlob,
      outputName: 'audio.f32',
      returnUint8: true,
      onProgress,
      args: [
        '-i',
        '__INPUT__',
        '-vn',
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-f',
        'f32le',
        '-acodec',
        'pcm_f32le',
        'audio.f32',
      ],
    })

    // Ensure 4-byte alignment for Float32Array view
    const alignedByteLen = uint8.byteLength - (uint8.byteLength % 4)
    const copyBuf = uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + alignedByteLen)
    const samples = new Float32Array(copyBuf)
    return {
      samples,
      sampleRate,
      duration: samples.length / Math.max(1, sampleRate),
    }
  }

  /**
   * Tool 1: Segment trim.
   * Supports ultra-fast `-c copy` stream-copy mode (ideal for 25+ minute videos: finishes in seconds!)
   * as well as frame-accurate H.264 re-encoding.
   */
  async trimVideo(inputBlob, { start, end, fastCopy = false }, onProgress) {
    const safeStart = Math.max(0, Number(start) || 0)
    const safeDuration = Math.max(0.1, (Number(end) || safeStart + 1) - safeStart)

    if (fastCopy) {
      return this.runJob({
        inputBlob,
        onProgress,
        args: [
          '-ss',
          safeStart.toFixed(3),
          '-i',
          '__INPUT__',
          '-t',
          safeDuration.toFixed(3),
          '-c',
          'copy',
          '-avoid_negative_ts',
          'make_zero',
          '-movflags',
          '+faststart',
          'output.mp4',
        ],
      })
    }

    return this.runJob({
      inputBlob,
      onProgress,
      args: [
        '-ss',
        safeStart.toFixed(3),
        '-i',
        '__INPUT__',
        '-t',
        safeDuration.toFixed(3),
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        'output.mp4',
      ],
    })
  }

  /**
   * Builds vertical 9:16 filter chain from a source video pad label to [vout].
   * Targets 720x1280 for crisp HD Reels/Shorts/TikTok with fast browser WASM encoding.
   */
  buildVerticalFilter(inputPad, outputPad, mode) {
    if (mode === 'crop') {
      return `${inputPad}scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1${outputPad}`
    }
    if (mode === 'blur') {
      return [
        `${inputPad}split=2[vbg_in][vfg_in]`,
        `[vbg_in]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,boxblur=20:2,setsar=1[vbg_blur]`,
        `[vfg_in]scale=720:1280:force_original_aspect_ratio=decrease,setsar=1[vfg_fit]`,
        `[vbg_blur][vfg_fit]overlay=(W-w)/2:(H-h)/2,setsar=1${outputPad}`,
      ].join(';\n')
    }
    return `${inputPad}scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1${outputPad}`
  }

  /**
   * Tool 2 & Auto-Short Step 1:
   * Removes silent ranges using trim/atrim + concat AND optionally converts to vertical 9:16
   * in a SINGLE FFmpeg pass to avoid double compression.
   */
  async processJumpCutsAndFormat(inputBlob, { segments = null, verticalMode = 'none' }, onProgress) {
    const hasSegments = Array.isArray(segments) && segments.length > 0
    const filterParts = []
    let videoSourcePad = '[0:v]'
    let audioSourcePad = '0:a?'

    if (hasSegments) {
      const concatInputs = []
      segments.forEach((seg, idx) => {
        const s = Math.max(0, Number(seg.start)).toFixed(3)
        const e = Math.max(Number(seg.start) + 0.05, Number(seg.end)).toFixed(3)
        filterParts.push(`[0:v]trim=start=${s}:end=${e},setpts=PTS-STARTPTS[v${idx}]`)
        filterParts.push(`[0:a]atrim=start=${s}:end=${e},asetpts=PTS-STARTPTS[a${idx}]`)
        concatInputs.push(`[v${idx}][a${idx}]`)
      })

      if (segments.length === 1) {
        videoSourcePad = '[v0]'
        audioSourcePad = '[a0]'
      } else {
        filterParts.push(
          `${concatInputs.join('')}concat=n=${segments.length}:v=1:a=1[vcat][acat]`
        )
        videoSourcePad = '[vcat]'
        audioSourcePad = '[acat]'
      }
    }

    filterParts.push(this.buildVerticalFilter(videoSourcePad, '[vout]', verticalMode))
    const filterScript = filterParts.join(';\n')
    const encoder = new TextEncoder()

    return this.runJob({
      inputBlob,
      onProgress,
      extraFiles: [{ name: 'filter.txt', data: encoder.encode(filterScript) }],
      args: [
        '-i',
        '__INPUT__',
        '-filter_complex_script',
        'filter.txt',
        '-map',
        '[vout]',
        '-map',
        audioSourcePad,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        'output.mp4',
      ],
    })
  }

  /**
   * Tool 3: Convert video to vertical 9:16 ('crop' or 'blur').
   */
  async convertToVertical(inputBlob, { mode = 'crop' }, onProgress) {
    return this.processJumpCutsAndFormat(
      inputBlob,
      { segments: null, verticalMode: mode },
      onProgress
    )
  }

  /**
   * Tool 4 & Auto-Short Step 3:
   * Burns subtitles using local Roboto-Bold.ttf in MEMFS via drawtext + textfile.
   * Supports font sizes from 0 px upwards (0 px cleanly omits text) and progressive word-by-word sync.
   */
  async burnSubtitles(inputBlob, { subtitles, style, isVertical = false }, onProgress) {
    await this.ensureFontLoaded()

    const validSubs = (subtitles || []).filter((s) => s.text && s.text.trim().length > 0)
    if (validSubs.length === 0) {
      throw new Error('No hay subtítulos con texto para quemar en el video.')
    }

    const fontSize = normalizeFontSize(style?.fontSize, 36)

    // 0 px means invisible captions: return a clean stream copy without failing FFmpeg drawtext
    if (fontSize === 0) {
      return this.runJob({
        inputBlob,
        onProgress,
        args: ['-i', '__INPUT__', '-c', 'copy', '-movflags', '+faststart', 'output.mp4'],
      })
    }

    const rawHex = String(style?.color || '#FFFFFF').replace('#', '')
    const fontColor = `0x${/^[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex : 'FFFFFF'}`
    const borderWidth = Math.max(0, Math.min(10, Number(style?.borderWidth ?? 3)))
    const maxCharsPerLine = isVertical ? 22 : 36
    const lineHeight = Math.max(4, Math.round(fontSize * 1.28))
    const bottomMargin = isVertical ? 140 : 54

    const captionEvents = expandSubtitleEvents(validSubs, {
      wordByWord: style?.wordByWord !== false,
    })

    const encoder = new TextEncoder()
    const extraFiles = []
    const drawFilters = ['scale=trunc(iw/2)*2:trunc(ih/2)*2']

    captionEvents.forEach((ev, evIdx) => {
      const start = Math.max(0, Number(ev.start) || 0).toFixed(3)
      const end = Math.max(Number(ev.start) + 0.05, Number(ev.end) || Number(ev.start) + 0.5).toFixed(3)
      const lines = wrapSubtitleLines(ev.text, maxCharsPerLine)

      lines.forEach((line, lineIdx) => {
        const textFileName = `sub_${evIdx}_${lineIdx}.txt`
        extraFiles.push({
          name: textFileName,
          data: encoder.encode(line),
        })

        // Bottom-anchored stack so multi-line captions always grow upward cleanly
        const linesFromBottom = lines.length - 1 - lineIdx
        const yExpr = `h-${bottomMargin + linesFromBottom * lineHeight}-text_h`

        drawFilters.push(
          [
            `drawtext=fontfile=${FONT_MEMFS_NAME}`,
            `textfile=${textFileName}`,
            `fontsize=${fontSize}`,
            `fontcolor=${fontColor}`,
            `borderw=${borderWidth}`,
            `bordercolor=black`,
            `shadowcolor=black@0.55`,
            `shadowx=2`,
            `shadowy=2`,
            `x=(w-text_w)/2`,
            `y=${yExpr}`,
            `enable='between(t,${start},${end})'`,
          ].join(':')
        )
      })
    })

    const filterScript = `[0:v]${drawFilters.join(',')}[vsub]`
    extraFiles.push({
      name: 'filter.txt',
      data: encoder.encode(filterScript),
    })

    return this.runJob({
      inputBlob,
      extraFiles,
      onProgress,
      args: [
        '-i',
        '__INPUT__',
        '-filter_complex_script',
        'filter.txt',
        '-map',
        '[vsub]',
        '-map',
        '0:a?',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        'output.mp4',
      ],
    })
  }

  /**
   * Optional JSON Script Mode:
   * 1. Cuts & concatenates resolved clips from timeline[].video_cuts in order (via WORKERFS).
   * 2. Applies 9:16 vertical formatting automatically when project.aspect_ratio is "9:16".
   * 3. Ducks original video audio by original_video_volume and optionally mixes a voiceover track with voiceover_volume.
   * 4. Writes generated SRT to MEMFS and burns all subtitles with Roboto-Bold.ttf at bottom_center (supporting 0px+ & word sync).
   */
  async renderFromJsonScript(
    inputBlob,
    {
      clips = [],
      aspectRatio = '9:16',
      verticalMode = 'crop',
      originalVolume = 0.12,
      voiceoverFile = null,
      voiceoverVolume = 1.0,
      subtitles = [],
      srtContent = '',
      subtitleStyle = {},
    },
    onProgress
  ) {
    await this.ensureFontLoaded()

    const validClips = (clips || []).filter(
      (c) =>
        typeof c.source_start === 'number' &&
        typeof c.source_end === 'number' &&
        Number.isFinite(c.source_start) &&
        Number.isFinite(c.source_end) &&
        c.source_end > c.source_start
    )

    if (validClips.length === 0) {
      throw new Error(
        'No hay cortes resueltos con tiempos válidos (source_start < source_end) para renderizar.'
      )
    }

    const encoder = new TextEncoder()
    const extraFiles = []
    const filterParts = []

    // 1. Trim and concat video + audio cuts in timeline order
    const concatInputs = []
    validClips.forEach((clip, idx) => {
      const s = Math.max(0, Number(clip.source_start)).toFixed(3)
      const e = Math.max(Number(clip.source_start) + 0.1, Number(clip.source_end)).toFixed(3)
      filterParts.push(`[0:v]trim=start=${s}:end=${e},setpts=PTS-STARTPTS[v${idx}]`)
      filterParts.push(`[0:a]atrim=start=${s}:end=${e},asetpts=PTS-STARTPTS[a${idx}]`)
      concatInputs.push(`[v${idx}][a${idx}]`)
    })

    let vCatPad = '[v0]'
    let aCatPad = '[a0]'
    if (validClips.length > 1) {
      filterParts.push(
        `${concatInputs.join('')}concat=n=${validClips.length}:v=1:a=1[vcat][acat]`
      )
      vCatPad = '[vcat]'
      aCatPad = '[acat]'
    }

    // 2. Automatic 9:16 vertical formatting when requested by project.aspect_ratio
    const isVertical = String(aspectRatio || '').includes('9:16')
    filterParts.push(
      this.buildVerticalFilter(vCatPad, '[vfmt]', isVertical ? verticalMode : 'none')
    )

    // 3. Subtitles: save generated .srt in MEMFS & burn at bottom_center with Roboto-Bold.ttf
    if (srtContent && srtContent.trim().length > 0) {
      extraFiles.push({
        name: 'subtitles.srt',
        data: encoder.encode(srtContent),
      })
    }

    const validSubs = (subtitles || []).filter((s) => s.text && s.text.trim().length > 0)
    const fontSize = normalizeFontSize(subtitleStyle?.fontSize, 36)
    let finalVideoPad = '[vfmt]'

    if (validSubs.length > 0 && fontSize > 0) {
      const rawHex = String(subtitleStyle?.color || '#FFFFFF').replace('#', '')
      const fontColor = `0x${/^[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex : 'FFFFFF'}`
      const borderWidth = Math.max(0, Math.min(10, Number(subtitleStyle?.borderWidth ?? 3)))
      const maxCharsPerLine = isVertical ? 22 : 36
      const lineHeight = Math.max(4, Math.round(fontSize * 1.28))
      const bottomMargin = isVertical ? 140 : 54

      const captionEvents = expandSubtitleEvents(validSubs, {
        wordByWord: subtitleStyle?.wordByWord !== false,
      })

      const drawFilters = []
      captionEvents.forEach((ev, evIdx) => {
        const start = Math.max(0, Number(ev.start) || 0).toFixed(3)
        const end = Math.max(
          Number(ev.start) + 0.05,
          Number(ev.end) || Number(ev.start) + 0.5
        ).toFixed(3)
        const lines = wrapSubtitleLines(ev.text, maxCharsPerLine)

        lines.forEach((line, lineIdx) => {
          const textFileName = `jsub_${evIdx}_${lineIdx}.txt`
          extraFiles.push({
            name: textFileName,
            data: encoder.encode(line),
          })

          // bottom_center alignment
          const linesFromBottom = lines.length - 1 - lineIdx
          const yExpr = `h-${bottomMargin + linesFromBottom * lineHeight}-text_h`

          drawFilters.push(
            [
              `drawtext=fontfile=${FONT_MEMFS_NAME}`,
              `textfile=${textFileName}`,
              `fontsize=${fontSize}`,
              `fontcolor=${fontColor}`,
              `borderw=${borderWidth}`,
              `bordercolor=black`,
              `shadowcolor=black@0.55`,
              `shadowx=2`,
              `shadowy=2`,
              `x=(w-text_w)/2`,
              `y=${yExpr}`,
              `enable='between(t,${start},${end})'`,
            ].join(':')
          )
        })
      })

      if (drawFilters.length > 0) {
        filterParts.push(`[vfmt]${drawFilters.join(',')}[vout]`)
        finalVideoPad = '[vout]'
      }
    }

    // 4. Audio strategy: original_video_volume + optional voiceover mix with voiceover_volume
    const safeOrigVol = Number.isFinite(Number(originalVolume))
      ? Math.max(0, Math.min(2, Number(originalVolume)))
      : 1.0
    const safeVoVol = Number.isFinite(Number(voiceoverVolume))
      ? Math.max(0, Math.min(2, Number(voiceoverVolume)))
      : 1.0

    filterParts.push(`${aCatPad}volume=${safeOrigVol.toFixed(3)}[aorig]`)

    let finalAudioPad = '[aorig]'
    const inputArgs = ['-i', '__INPUT__']

    if (voiceoverFile) {
      const voExt = voiceoverFile.name?.toLowerCase().endsWith('.wav') ? 'wav' : 'mp3'
      const voMemName = `voiceover.${voExt}`
      extraFiles.push({
        name: voMemName,
        data: await fetchFile(voiceoverFile),
      })
      inputArgs.push('-i', voMemName)
      filterParts.push(`[1:a]volume=${safeVoVol.toFixed(3)}[avo]`)
      filterParts.push(
        `[aorig][avo]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`
      )
      finalAudioPad = '[aout]'
    }

    const filterScript = filterParts.join(';\n')
    extraFiles.push({
      name: 'filter.txt',
      data: encoder.encode(filterScript),
    })

    return this.runJob({
      inputBlob,
      extraFiles,
      onProgress,
      args: [
        ...inputArgs,
        '-filter_complex_script',
        'filter.txt',
        '-map',
        finalVideoPad,
        '-map',
        finalAudioPad,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        'output.mp4',
      ],
    })
  }
}

export const ffmpegService = new FFmpegService()

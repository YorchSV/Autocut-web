import { env, pipeline } from '@huggingface/transformers'

// Ensure browser fetches Xenova ONNX models from Hugging Face Hub instead of local /models/
env.allowLocalModels = false
env.useBrowserCache = true

const SAMPLE_RATE = 16000
// Transcribe long videos (e.g. 25+ minutes) in 90-second blocks so RAM stays low and UI gets live progress
const LONG_AUDIO_BLOCK_SEC = 90
const LONG_AUDIO_THRESHOLD_SEC = 120

let activeModelId = null
let transcriberPromise = null

async function getTranscriber(modelId, progressCallback) {
  if (transcriberPromise && activeModelId === modelId) {
    return transcriberPromise
  }

  // Dispose previous pipeline if switching between whisper-tiny and whisper-small
  if (transcriberPromise && activeModelId !== modelId) {
    try {
      const prev = await transcriberPromise
      if (prev && typeof prev.dispose === 'function') {
        await prev.dispose()
      }
    } catch {
      // Ignore disposal errors
    }
    transcriberPromise = null
  }

  activeModelId = modelId
  transcriberPromise = pipeline('automatic-speech-recognition', modelId, {
    progress_callback: progressCallback,
  }).catch((err) => {
    transcriberPromise = null
    activeModelId = null
    throw err
  })

  return transcriberPromise
}

/**
 * Runs Whisper on an audio slice, preferring word-level timestamps ('word') so captions
 * appear at the exact moment each word is spoken, with graceful fallback to segment timestamps.
 */
async function transcribeSlice(transcriber, audioSlice, language, preferWordTimestamps = true) {
  const baseOptions = {
    task: 'transcribe',
    chunk_length_s: 30,
    stride_length_s: 5,
  }

  if (language && language !== 'auto') {
    baseOptions.language = language
  }

  if (preferWordTimestamps) {
    try {
      const wordResult = await transcriber(audioSlice, {
        ...baseOptions,
        return_timestamps: 'word',
      })
      if (Array.isArray(wordResult?.chunks) && wordResult.chunks.length > 0) {
        return {
          text: wordResult.text || '',
          chunks: wordResult.chunks,
          wordLevel: true,
        }
      }
    } catch (wordErr) {
      console.warn('[Whisper Worker] Fallback a timestamps por segmento:', wordErr)
    }
  }

  const segResult = await transcriber(audioSlice, {
    ...baseOptions,
    return_timestamps: true,
  })
  return {
    text: segResult?.text || '',
    chunks: Array.isArray(segResult?.chunks) ? segResult.chunks : [],
    wordLevel: false,
  }
}

self.addEventListener('message', async (event) => {
  const { type, jobId, audio, model, language, wordTimestamps = true } = event.data || {}
  if (type !== 'transcribe') return

  try {
    const modelId = model || 'Xenova/whisper-tiny'

    self.postMessage({
      type: 'status',
      jobId,
      stage: 'loading_model',
      message: `Cargando modelo ${modelId}...`,
      progress: 5,
    })

    const fileProgressMap = new Map()

    const transcriber = await getTranscriber(modelId, (info) => {
      if (!info) return

      if (info.status === 'progress' && info.file) {
        const pct = Number.isFinite(info.progress) ? info.progress : 0
        fileProgressMap.set(info.file, pct)
        let sum = 0
        fileProgressMap.forEach((v) => {
          sum += v
        })
        const avg = Math.round(sum / Math.max(1, fileProgressMap.size))
        self.postMessage({
          type: 'progress',
          jobId,
          stage: 'downloading',
          file: info.file,
          progress: Math.min(99, avg),
          message: `Descargando ${info.file.split('/').pop()} (${Math.round(pct)}%)`,
        })
      } else if (info.status === 'initiate' && info.file) {
        fileProgressMap.set(info.file, 0)
        self.postMessage({
          type: 'status',
          jobId,
          stage: 'downloading',
          message: `Preparando ${info.file.split('/').pop()}...`,
        })
      } else if (info.status === 'ready') {
        self.postMessage({
          type: 'status',
          jobId,
          stage: 'model_ready',
          message: `Modelo ${modelId} listo en memoria.`,
          progress: 100,
        })
      }
    })

    const totalSec = audio.length / SAMPLE_RATE

    // Short / medium audio (<= 2 minutes): single pass
    if (totalSec <= LONG_AUDIO_THRESHOLD_SEC) {
      self.postMessage({
        type: 'status',
        jobId,
        stage: 'transcribing',
        message: wordTimestamps
          ? 'Transcribiendo con sincronización palabra por palabra...'
          : 'Transcribiendo audio con Whisper local...',
        progress: 50,
      })

      const res = await transcribeSlice(transcriber, audio, language, wordTimestamps)
      self.postMessage({
        type: 'complete',
        jobId,
        text: res.text,
        chunks: res.chunks,
        wordLevel: res.wordLevel,
      })
      return
    }

    // Long audio (> 2 minutes, e.g. 25-minute video): process in 90-second blocks with live progress
    const blockSamples = LONG_AUDIO_BLOCK_SEC * SAMPLE_RATE
    const totalBlocks = Math.ceil(audio.length / blockSamples)
    const allChunks = []
    const textParts = []
    let anyWordLevel = false

    for (let b = 0; b < totalBlocks; b += 1) {
      const startSample = b * blockSamples
      const endSample = Math.min(audio.length, startSample + blockSamples)
      const offsetSec = startSample / SAMPLE_RATE
      const blockAudio = audio.subarray(startSample, endSample)

      const pct = Math.min(98, Math.round(((b + 0.5) / totalBlocks) * 100))
      const mins = Math.floor(offsetSec / 60)
      const secs = Math.floor(offsetSec % 60)
      const timeLabel = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`

      self.postMessage({
        type: 'progress',
        jobId,
        stage: 'transcribing',
        progress: pct,
        message: `Transcribiendo bloque ${b + 1}/${totalBlocks} (${timeLabel})...`,
      })

      const res = await transcribeSlice(transcriber, blockAudio, language, wordTimestamps)
      if (res.wordLevel) anyWordLevel = true
      if (res.text) textParts.push(res.text.trim())

      for (const ch of res.chunks) {
        const rawStart = Array.isArray(ch?.timestamp) ? ch.timestamp[0] : 0
        const rawEnd = Array.isArray(ch?.timestamp) ? ch.timestamp[1] : null
        const absStart = Number.isFinite(rawStart) ? offsetSec + rawStart : offsetSec
        const absEnd = Number.isFinite(rawEnd) ? offsetSec + rawEnd : null
        allChunks.push({
          ...ch,
          timestamp: [Number(absStart.toFixed(3)), absEnd !== null ? Number(absEnd.toFixed(3)) : null],
        })
      }
    }

    self.postMessage({
      type: 'complete',
      jobId,
      text: textParts.join(' '),
      chunks: allChunks,
      wordLevel: anyWordLevel,
    })
  } catch (error) {
    self.postMessage({
      type: 'error',
      jobId,
      error: error?.message || 'Error desconocido al ejecutar Whisper en el Web Worker.',
    })
  }
})

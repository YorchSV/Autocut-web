import { env, pipeline } from '@huggingface/transformers'

// Ensure browser fetches Xenova ONNX models from Hugging Face Hub instead of local /models/
env.allowLocalModels = false
env.useBrowserCache = true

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

self.addEventListener('message', async (event) => {
  const { type, jobId, audio, model, language } = event.data || {}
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

    self.postMessage({
      type: 'status',
      jobId,
      stage: 'transcribing',
      message: 'Transcribiendo audio con Whisper local...',
      progress: 50,
    })

    const options = {
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    }

    if (language && language !== 'auto') {
      options.language = language
    }

    const result = await transcriber(audio, options)

    self.postMessage({
      type: 'complete',
      jobId,
      text: result?.text || '',
      chunks: Array.isArray(result?.chunks) ? result.chunks : [],
    })
  } catch (error) {
    self.postMessage({
      type: 'error',
      jobId,
      error: error?.message || 'Error desconocido al ejecutar Whisper en el Web Worker.',
    })
  }
})

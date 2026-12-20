/**
 * Manages the dedicated Whisper Web Worker lifecycle and async transcription requests.
 */

class WhisperService {
  constructor() {
    this.worker = null
    this.jobSeq = 0
  }

  ensureWorker() {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/whisper.worker.js', import.meta.url), {
        type: 'module',
      })
    }
    return this.worker
  }

  /**
   * Runs local Whisper transcription on a 16kHz mono Float32Array inside a Web Worker.
   */
  transcribe(audioFloat32, { model = 'Xenova/whisper-tiny', language = 'spanish', onProgress } = {}) {
    const worker = this.ensureWorker()
    const jobId = ++this.jobSeq

    return new Promise((resolve, reject) => {
      const handleMessage = (event) => {
        const data = event.data
        if (!data || data.jobId !== jobId) return

        if (data.type === 'status' || data.type === 'progress') {
          if (typeof onProgress === 'function') {
            onProgress({
              stage: data.stage,
              progress: data.progress,
              message: data.message,
              file: data.file,
            })
          }
        } else if (data.type === 'complete') {
          cleanup()
          resolve({
            text: data.text,
            chunks: data.chunks,
          })
        } else if (data.type === 'error') {
          cleanup()
          reject(new Error(data.error || 'Error en la transcripción de Whisper.'))
        }
      }

      const handleError = (err) => {
        cleanup()
        reject(new Error(err?.message || 'El Web Worker de Whisper se detuvo inesperadamente.'))
      }

      const cleanup = () => {
        worker.removeEventListener('message', handleMessage)
        worker.removeEventListener('error', handleError)
      }

      worker.addEventListener('message', handleMessage)
      worker.addEventListener('error', handleError)

      // Transfer buffer ownership to avoid duplicating memory
      const copy = new Float32Array(audioFloat32)
      worker.postMessage(
        {
          type: 'transcribe',
          jobId,
          audio: copy,
          model,
          language,
        },
        [copy.buffer]
      )
    })
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
  }
}

export const whisperService = new WhisperService()

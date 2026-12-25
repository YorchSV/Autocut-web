import { ffmpegService } from '../services/ffmpegService'

/**
 * Web Audio API + FFmpeg WORKERFS streaming utilities for silence detection (Jump Cuts)
 * and 16kHz mono extraction for Whisper — supporting both short clips and long 25+ min videos.
 */

const WINDOW_DURATION_SEC = 0.02 // 20ms RMS analysis windows
const SPEECH_PADDING_SEC = 0.08 // Preserve natural attack/release around speech

// Above 35 MB (e.g. 10-30+ minute videos), avoid loading the full file into AudioContext.decodeAudioData
// and instead stream-extract lightweight mono PCM directly via FFmpeg WORKERFS.
export const LARGE_VIDEO_BYTES = 35 * 1024 * 1024

/**
 * Decodes audio track from a video File or Blob using Web Audio API.
 * Always closes the AudioContext afterwards to prevent browser resource leaks.
 */
export async function decodeAudioFromBlob(blob) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) {
    throw new Error('Tu navegador no soporta Web Audio API.')
  }

  const arrayBuffer = await blob.arrayBuffer()
  const audioCtx = new AudioCtx()
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer)
    return audioBuffer
  } catch (err) {
    throw new Error(
      `No se pudo decodificar el audio del video. Verifica que el archivo tenga pista de audio válida. (${err?.message || 'Error desconocido'})`
    )
  } finally {
    await audioCtx.close().catch(() => {})
  }
}

/**
 * Mixes all channels of an AudioBuffer down to a single mono Float32Array.
 */
function mixToMono(audioBuffer) {
  const { numberOfChannels, length } = audioBuffer
  if (numberOfChannels === 1) {
    return audioBuffer.getChannelData(0)
  }

  const mono = new Float32Array(length)
  for (let ch = 0; ch < numberOfChannels; ch += 1) {
    const channelData = audioBuffer.getChannelData(ch)
    for (let i = 0; i < length; i += 1) {
      mono[i] += channelData[i] / numberOfChannels
    }
  }
  return mono
}

/**
 * Smart audio decoder for silence analysis:
 * - Short/small files (<= 35 MB): fast Web Audio API decoding with automatic FFmpeg WORKERFS fallback.
 * - Large/long files (> 35 MB, e.g. 25-min videos): streams 8kHz mono PCM directly via FFmpeg WORKERFS
 *   to keep RAM minimal and prevent browser OOM crashes.
 */
export async function decodeAudioForAnalysis(blob, onProgress = null) {
  if (!blob) throw new Error('No hay archivo de video para analizar.')

  if (blob.size <= LARGE_VIDEO_BYTES) {
    try {
      const audioBuffer = await decodeAudioFromBlob(blob)
      const mono = mixToMono(audioBuffer)
      return {
        samples: mono,
        sampleRate: audioBuffer.sampleRate,
        duration: audioBuffer.duration,
        source: 'webaudio',
      }
    } catch (webAudioErr) {
      console.warn('[AutoCut] Web Audio decode falló, usando FFmpeg WORKERFS:', webAudioErr)
    }
  }

  // Streaming low-RAM extraction via FFmpeg WORKERFS (8kHz mono is ~48 MB for 25 full minutes)
  const pcm = await ffmpegService.extractMonoPcm(blob, 8000, onProgress)
  return {
    samples: pcm.samples,
    sampleRate: pcm.sampleRate,
    duration: pcm.duration,
    source: 'ffmpeg-workerfs',
  }
}

/**
 * Analyzes an AudioBuffer OR a normalized mono PCM object ({ samples, sampleRate, duration })
 * to detect speech blocks vs silence ranges given a dBFS threshold and minimum silence duration.
 */
export function analyzeSilences(audioSource, thresholdDb = -30, minSilenceDuration = 0.5) {
  let mono
  let sampleRate
  let totalDuration

  if (audioSource && audioSource.samples instanceof Float32Array) {
    mono = audioSource.samples
    sampleRate = audioSource.sampleRate
    totalDuration = audioSource.duration || mono.length / Math.max(1, sampleRate)
  } else if (audioSource && typeof audioSource.getChannelData === 'function') {
    mono = mixToMono(audioSource)
    sampleRate = audioSource.sampleRate
    totalDuration = audioSource.duration
  } else {
    throw new Error('Fuente de audio inválida para el análisis de silencios.')
  }

  const windowSize = Math.max(1, Math.floor(sampleRate * WINDOW_DURATION_SEC))
  const totalWindows = Math.ceil(mono.length / windowSize)
  const windowDbs = new Float32Array(totalWindows)

  for (let w = 0; w < totalWindows; w += 1) {
    const startSample = w * windowSize
    const endSample = Math.min(mono.length, startSample + windowSize)
    let sumSq = 0
    for (let i = startSample; i < endSample; i += 1) {
      const s = mono[i]
      sumSq += s * s
    }
    const rms = Math.sqrt(sumSq / Math.max(1, endSample - startSample))
    windowDbs[w] = rms > 1e-8 ? 20 * Math.log10(rms) : -100
  }

  // Build downsampled waveform peaks (180 bars) for timeline preview
  const waveformBars = 180
  const waveform = []
  const windowsPerBar = Math.max(1, totalWindows / waveformBars)
  for (let b = 0; b < waveformBars; b += 1) {
    const wStart = Math.floor(b * windowsPerBar)
    const wEnd = Math.min(totalWindows, Math.ceil((b + 1) * windowsPerBar))
    let maxDb = -100
    for (let w = wStart; w < wEnd; w += 1) {
      if (windowDbs[w] > maxDb) maxDb = windowDbs[w]
    }
    // Map -60dB..0dB -> 0.04..1.0
    const normalized = Math.max(0.04, Math.min(1, (maxDb + 60) / 60))
    const timeSec = ((b + 0.5) / waveformBars) * totalDuration
    waveform.push({
      level: normalized,
      db: maxDb,
      time: timeSec,
      isSilent: maxDb < thresholdDb,
    })
  }

  // Identify contiguous silent ranges >= minSilenceDuration
  const silentRanges = []
  let silenceStartWindow = null

  for (let w = 0; w < totalWindows; w += 1) {
    const isSilent = windowDbs[w] < thresholdDb
    if (isSilent && silenceStartWindow === null) {
      silenceStartWindow = w
    } else if (!isSilent && silenceStartWindow !== null) {
      const startSec = silenceStartWindow * WINDOW_DURATION_SEC
      const endSec = Math.min(totalDuration, w * WINDOW_DURATION_SEC)
      if (endSec - startSec >= minSilenceDuration) {
        silentRanges.push({ start: startSec, end: endSec })
      }
      silenceStartWindow = null
    }
  }

  if (silenceStartWindow !== null) {
    const startSec = silenceStartWindow * WINDOW_DURATION_SEC
    if (totalDuration - startSec >= minSilenceDuration) {
      silentRanges.push({ start: startSec, end: totalDuration })
    }
  }

  // Convert silent ranges into speech segments with padding
  const rawSegments = []
  let cursor = 0

  for (const silence of silentRanges) {
    const segStart = Math.max(0, cursor - (cursor > 0 ? SPEECH_PADDING_SEC : 0))
    const segEnd = Math.min(totalDuration, silence.start + SPEECH_PADDING_SEC)
    if (segEnd - segStart > 0.05) {
      rawSegments.push({ start: segStart, end: segEnd })
    }
    cursor = silence.end
  }

  if (cursor < totalDuration) {
    const segStart = Math.max(0, cursor - (cursor > 0 ? SPEECH_PADDING_SEC : 0))
    if (totalDuration - segStart > 0.05) {
      rawSegments.push({ start: segStart, end: totalDuration })
    }
  }

  // Merge overlapping or nearly touching speech segments
  const segments = []
  for (const seg of rawSegments) {
    if (segments.length === 0) {
      segments.push({ ...seg })
    } else {
      const prev = segments[segments.length - 1]
      if (seg.start <= prev.end + 0.04) {
        prev.end = Math.max(prev.end, seg.end)
      } else {
        segments.push({ ...seg })
      }
    }
  }

  const speechDuration = segments.reduce((acc, s) => acc + (s.end - s.start), 0)
  const silenceRemoved = Math.max(0, totalDuration - speechDuration)

  return {
    segments,
    silentRanges,
    totalDuration,
    speechDuration,
    silenceRemoved,
    segmentCount: segments.length,
    waveform,
  }
}

/**
 * Extracts and resamples audio from a video File or Blob into a 16kHz mono Float32Array
 * suitable for local Whisper transcription via @huggingface/transformers.
 * Uses FFmpeg WORKERFS streaming automatically for large/long videos (> 35 MB) or if Web Audio fails.
 */
export async function extractAudio16kMono(blob, onProgress = null) {
  const TARGET_SAMPLE_RATE = 16000

  if (blob.size <= LARGE_VIDEO_BYTES) {
    try {
      const decoded = await decodeAudioFromBlob(blob)
      const targetLength = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE))
      const offlineCtx = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE)

      const source = offlineCtx.createBufferSource()
      source.buffer = decoded
      source.connect(offlineCtx.destination)
      source.start(0)

      const renderedBuffer = await offlineCtx.startRendering()
      const channelData = renderedBuffer.getChannelData(0)
      return new Float32Array(channelData)
    } catch (webAudioErr) {
      console.warn('[AutoCut] Web Audio 16kHz falló, usando FFmpeg WORKERFS:', webAudioErr)
    }
  }

  const pcm = await ffmpegService.extractMonoPcm(blob, TARGET_SAMPLE_RATE, onProgress)
  return pcm.samples
}

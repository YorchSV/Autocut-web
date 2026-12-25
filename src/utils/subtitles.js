import { formatSrtTimestamp } from './time.js'

/**
 * Estimates per-word timings proportionally across [start, end] when exact Whisper word timestamps
 * aren't available or after the user manually edits a subtitle's text.
 */
export function buildTimedWords(text, start, end) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return []

  const safeStart = Math.max(0, Number(start) || 0)
  const safeEnd = Math.max(safeStart + 0.15, Number(end) || safeStart + 1.5)
  const totalDur = safeEnd - safeStart

  // Weight each word's duration by its character count (with a minimum weight so short words stay readable)
  const weights = words.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]/g, '').length))
  const weightSum = weights.reduce((a, b) => a + b, 0)

  let cursor = safeStart
  return words.map((word, idx) => {
    const share = (weights[idx] / Math.max(1, weightSum)) * totalDur
    const wStart = Number(cursor.toFixed(3))
    cursor = idx === words.length - 1 ? safeEnd : cursor + share
    const wEnd = Number(Math.max(wStart + 0.05, cursor).toFixed(3))
    return { text: word, start: wStart, end: wEnd }
  })
}

/**
 * Resolves the active word list for a subtitle entry.
 * Uses exact Whisper word timestamps when text matches, or re-interpolates smoothly if edited.
 */
export function getSubtitleWords(sub) {
  const currentTokens = String(sub?.text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (currentTokens.length === 0) return []

  if (Array.isArray(sub?.words) && sub.words.length === currentTokens.length) {
    return sub.words.map((w, idx) => ({
      text: currentTokens[idx],
      start: Math.max(0, Number(w.start) || Number(sub.start) || 0),
      end: Math.max(Number(w.start || sub.start || 0) + 0.05, Number(w.end) || Number(sub.end) || 0.2),
    }))
  }

  return buildTimedWords(sub.text, sub.start, sub.end)
}

/**
 * Converts Whisper chunks into editable subtitle objects with per-word timestamps so captions
 * appear dynamically as each word is spoken in the voice.
 * Handles both word-level chunks (`return_timestamps: 'word'`) and sentence-level chunks.
 */
export function chunksToSubtitles(chunks, fallbackDuration = 0, { wordLevel = false, maxWordsPerGroup = 4 } = {}) {
  if (!Array.isArray(chunks) || chunks.length === 0) return []

  // Detect word-level output automatically if most chunks are single words
  const nonEmpty = chunks.filter((c) => String(c?.text || '').trim().length > 0)
  if (nonEmpty.length === 0) return []

  const avgWordCount =
    nonEmpty.reduce((acc, c) => acc + String(c.text).trim().split(/\s+/).length, 0) /
    nonEmpty.length
  const isWordLevel = wordLevel || (nonEmpty.length >= 3 && avgWordCount <= 1.35)

  if (isWordLevel) {
    // Normalize individual word timestamps
    const timedWords = []
    for (let i = 0; i < nonEmpty.length; i += 1) {
      const ch = nonEmpty[i]
      const text = String(ch.text).trim()
      const rawStart = Array.isArray(ch.timestamp) ? ch.timestamp[0] : 0
      let rawEnd = Array.isArray(ch.timestamp) ? ch.timestamp[1] : null

      const prevEnd = timedWords.length > 0 ? timedWords[timedWords.length - 1].end : 0
      const start = Number.isFinite(rawStart) ? Math.max(0, rawStart) : prevEnd

      if (!Number.isFinite(rawEnd) || rawEnd <= start) {
        const next = nonEmpty[i + 1]
        const nextStart =
          next && Array.isArray(next.timestamp) && Number.isFinite(next.timestamp[0])
            ? next.timestamp[0]
            : null
        rawEnd = nextStart && nextStart > start ? nextStart : Math.min(fallbackDuration || start + 0.45, start + 0.45)
      }

      const end = Math.max(start + 0.06, rawEnd)
      timedWords.push({
        text,
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
      })
    }

    // Group words into tight synchronized phrases (max 4 words, break on pause >= 0.45s or sentence punctuation)
    const results = []
    let currentGroup = []
    let idCounter = 1

    const flushGroup = () => {
      if (currentGroup.length === 0) return
      const start = currentGroup[0].start
      const end = currentGroup[currentGroup.length - 1].end
      results.push({
        id: `sub-${idCounter++}`,
        start: Number(start.toFixed(2)),
        end: Number(Math.max(start + 0.12, end).toFixed(2)),
        text: currentGroup.map((w) => w.text).join(' '),
        words: currentGroup,
      })
      currentGroup = []
    }

    for (let i = 0; i < timedWords.length; i += 1) {
      const w = timedWords[i]
      const prev = currentGroup[currentGroup.length - 1]
      const pauseGap = prev ? w.start - prev.end : 0
      const currentChars = currentGroup.reduce((acc, item) => acc + item.text.length + 1, 0)

      if (
        currentGroup.length > 0 &&
        (currentGroup.length >= maxWordsPerGroup ||
          pauseGap >= 0.45 ||
          currentChars + w.text.length > 26)
      ) {
        flushGroup()
      }

      currentGroup.push(w)

      if (/[.!?¡¿…]$/.test(w.text) && currentGroup.length >= 2) {
        flushGroup()
      }
    }
    flushGroup()

    return results
  }

  // Sentence-level fallback: split long chunks into tight synchronized 4-5 word phrases with estimated word timings
  const results = []
  let idCounter = 1

  for (let i = 0; i < nonEmpty.length; i += 1) {
    const chunk = nonEmpty[i]
    const text = String(chunk.text).trim()
    const rawStart = Array.isArray(chunk.timestamp) ? chunk.timestamp[0] : 0
    let rawEnd = Array.isArray(chunk.timestamp) ? chunk.timestamp[1] : null

    const start = Number.isFinite(rawStart) ? Math.max(0, rawStart) : 0
    if (!Number.isFinite(rawEnd) || rawEnd <= start) {
      const nextChunk = nonEmpty[i + 1]
      const nextStart =
        nextChunk && Array.isArray(nextChunk.timestamp) && Number.isFinite(nextChunk.timestamp[0])
          ? nextChunk.timestamp[0]
          : null
      rawEnd = nextStart && nextStart > start ? nextStart : Math.max(start + 1.5, fallbackDuration || start + 2)
    }

    const end = Math.max(start + 0.15, rawEnd)
    const allWords = buildTimedWords(text, start, end)

    // Group into tight 4-word synchronized micro-phrases
    for (let wIdx = 0; wIdx < allWords.length; wIdx += maxWordsPerGroup) {
      const slice = allWords.slice(wIdx, wIdx + maxWordsPerGroup)
      if (slice.length === 0) continue
      results.push({
        id: `sub-${idCounter++}`,
        start: Number(slice[0].start.toFixed(2)),
        end: Number(Math.max(slice[0].start + 0.12, slice[slice.length - 1].end).toFixed(2)),
        text: slice.map((w) => w.text).join(' '),
        words: slice,
      })
    }
  }

  return results
}

/**
 * Generates standard SubRip (.srt) text from editable subtitle entries.
 */
export function generateSrt(subtitles) {
  return subtitles
    .filter((sub) => sub.text && sub.text.trim().length > 0)
    .map((sub, index) => {
      const start = formatSrtTimestamp(sub.start)
      const end = formatSrtTimestamp(Math.max(sub.end, sub.start + 0.1))
      return `${index + 1}\n${start} --> ${end}\n${sub.text.trim()}\n`
    })
    .join('\n')
}

/**
 * Wraps a caption string into clean balanced lines at word boundaries.
 */
export function wrapSubtitleLines(text, maxCharsPerLine = 26) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return []

  const words = cleaned.split(' ')
  const lines = []
  let current = ''

  for (const word of words) {
    if (!current) {
      current = word
    } else if ((current + ' ' + word).length <= maxCharsPerLine) {
      current += ' ' + word
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)

  return lines.slice(0, 3) // Keep max 3 lines to avoid blocking the frame
}

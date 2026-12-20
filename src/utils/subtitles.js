import { formatSrtTimestamp } from './time.js'

/**
 * Converts Whisper chunks ({ text, timestamp: [start, end] }) into editable subtitle objects.
 * Splits overly long chunks into natural short phrases for crisp short-form captions.
 */
export function chunksToSubtitles(chunks, fallbackDuration = 0) {
  if (!Array.isArray(chunks) || chunks.length === 0) return []

  const results = []
  let idCounter = 1

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i]
    const text = String(chunk?.text || '').trim()
    if (!text) continue

    const rawStart = Array.isArray(chunk.timestamp) ? chunk.timestamp[0] : 0
    let rawEnd = Array.isArray(chunk.timestamp) ? chunk.timestamp[1] : null

    const start = Number.isFinite(rawStart) ? Math.max(0, rawStart) : 0
    if (!Number.isFinite(rawEnd) || rawEnd <= start) {
      const nextChunk = chunks[i + 1]
      const nextStart =
        nextChunk && Array.isArray(nextChunk.timestamp) && Number.isFinite(nextChunk.timestamp[0])
          ? nextChunk.timestamp[0]
          : null
      rawEnd = nextStart && nextStart > start ? nextStart : Math.max(start + 1.5, fallbackDuration || start + 2)
    }

    const end = Math.max(start + 0.15, rawEnd)

    // Split long segments (> 70 chars) into two balanced timed entries for readability
    if (text.length > 70 && end - start >= 2.2) {
      const words = text.split(/\s+/)
      const mid = Math.ceil(words.length / 2)
      const firstHalf = words.slice(0, mid).join(' ')
      const secondHalf = words.slice(mid).join(' ')
      const splitRatio = firstHalf.length / Math.max(1, text.length)
      const midTime = Number((start + (end - start) * splitRatio).toFixed(2))

      results.push({
        id: `sub-${idCounter++}`,
        start: Number(start.toFixed(2)),
        end: midTime,
        text: firstHalf,
      })
      results.push({
        id: `sub-${idCounter++}`,
        start: midTime,
        end: Number(end.toFixed(2)),
        text: secondHalf,
      })
    } else {
      results.push({
        id: `sub-${idCounter++}`,
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        text,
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

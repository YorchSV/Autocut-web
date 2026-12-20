/**
 * Formats seconds into MM:SS.d or HH:MM:SS.d for video editor UI.
 */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0'
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  const tenths = Math.floor((seconds % 1) * 10)

  const mm = String(mins).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}.${tenths}`
  }
  return `${mm}:${ss}.${tenths}`
}

/**
 * Formats seconds into MM:SS.ss for editable inputs.
 */
export function formatTimeInput(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.00'
  return seconds.toFixed(2)
}

/**
 * Parses seconds from either a decimal number ("12.5") or MM:SS(.ms) / HH:MM:SS(.ms).
 */
export function parseTimeInput(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, value) : 0
  const trimmed = String(value ?? '').trim()
  if (!trimmed) return 0

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => Number.parseFloat(p))
    if (parts.some((n) => Number.isNaN(n))) return 0
    if (parts.length === 2) {
      return Math.max(0, parts[0] * 60 + parts[1])
    }
    if (parts.length === 3) {
      return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2])
    }
  }

  const parsed = Number.parseFloat(trimmed)
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0
}

/**
 * Formats seconds into standard SRT timestamp: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(seconds) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const totalMs = Math.round(safe * 1000)
  const hrs = Math.floor(totalMs / 3600000)
  const mins = Math.floor((totalMs % 3600000) / 60000)
  const secs = Math.floor((totalMs % 60000) / 1000)
  const ms = totalMs % 1000

  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`
}

/**
 * Formats byte counts into human-readable MB / KB strings.
 */
export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let idx = 0
  let val = bytes
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx += 1
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

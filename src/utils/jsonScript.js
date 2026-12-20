import { generateSrt } from './subtitles.js'

/**
 * Sample JSON script matching the AutoCut Web JSON schema so users can inspect or test quickly.
 */
export const SAMPLE_JSON_SCRIPT = {
  project: {
    title: 'Resumen Viral 9:16',
    aspect_ratio: '9:16',
    target_duration_sec: 15,
    ignore_commercial_keywords: ['Paw Patrol', 'Bob Esponja', 'patrocinado'],
    audio_strategy: {
      original_video_volume: 0.12,
      voiceover_volume: 1.0,
    },
    subtitle_style: {
      uppercase: true,
      position: 'bottom_center',
      font_size: 38,
      color: '#FFFFFF',
      border_width: 4,
    },
  },
  timeline: [
    {
      id: 'hook',
      label: 'Gancho inicial',
      voiceover_text: 'Nadie esperaba lo que estaba a punto de ocurrir en esta escena.',
      video_cuts: [
        {
          id: 'cut-1',
          source_start: null,
          source_end: null,
          source_cue_phrase: 'nadie esperaba lo que paso',
          target_duration_sec: 5,
        },
      ],
      subtitles: [
        { start: 0, end: 2.5, text: 'Nadie esperaba lo que estaba por ocurrir' },
        { start: 2.5, end: 5.0, text: 'en esta escena increíble.' },
      ],
    },
    {
      id: 'climax',
      label: 'Momento clave',
      voiceover_text: 'Fíjate bien en el detalle justo antes del final.',
      video_cuts: [
        {
          id: 'cut-2',
          source_start: null,
          source_end: null,
          source_cue_phrase: 'fijate en este detalle',
          target_duration_sec: 5,
        },
        {
          id: 'cut-3',
          source_start: null,
          source_end: null,
          source_cue_phrase: 'el resultado final',
          target_duration_sec: 5,
        },
      ],
      subtitles: [
        { start: 5.0, end: 10.0, text: 'Fíjate bien en este detalle oculto' },
        { start: 10.0, end: 15.0, text: 'antes del resultado final.' },
      ],
    },
  ],
}

/**
 * Normalizes Spanish/multilingual text for flexible fuzzy matching:
 * lowercase, strips accents/diacritics, removes punctuation, collapses spaces.
 */
export function normalizeMatchText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenize(text) {
  const norm = normalizeMatchText(text)
  return norm ? norm.split(' ') : []
}

/**
 * Lightweight Levenshtein distance for tolerant Spanish word comparison
 * (handles minor Whisper spelling differences like s/z, b/v, missing h, plurals).
 */
function levenshtein(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  const prev = new Array(b.length + 1)
  const curr = new Array(b.length + 1)
  for (let j = 0; j <= b.length; j += 1) prev[j] = j

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j]
  }
  return prev[b.length]
}

function wordSimilarity(w1, w2) {
  if (w1 === w2) return 1
  const maxLen = Math.max(w1.length, w2.length)
  if (maxLen <= 2) return 0
  const dist = levenshtein(w1, w2)
  const sim = 1 - dist / maxLen
  return sim >= 0.72 ? sim : 0
}

/**
 * Computes flexible phrase match score (0..1) of `cuePhrase` inside `candidateText`,
 * plus approximate word index where the cue starts inside the candidate text.
 */
function scoreCueInCandidate(cuePhrase, candidateText) {
  const normCue = normalizeMatchText(cuePhrase)
  const normCand = normalizeMatchText(candidateText)
  if (!normCue || !normCand) return { score: 0, startRatio: 0 }

  // Direct substring hit = strongest match
  const directIdx = normCand.indexOf(normCue)
  if (directIdx !== -1) {
    return {
      score: 1.0,
      startRatio: directIdx / Math.max(1, normCand.length),
    }
  }

  const cueTokens = tokenize(normCue)
  const candTokens = tokenize(normCand)
  if (cueTokens.length === 0 || candTokens.length === 0) {
    return { score: 0, startRatio: 0 }
  }

  // Filter out ultra-short filler tokens only if cue has meaningful longer tokens
  const meaningfulCue = cueTokens.filter((t) => t.length >= 3)
  const targetTokens = meaningfulCue.length >= 2 ? meaningfulCue : cueTokens

  let totalWeight = 0
  let matchedWeight = 0
  let firstMatchIdx = -1
  let lastMatchIdx = -1
  let inOrderMatches = 0

  for (const qt of targetTokens) {
    const weight = qt.length >= 4 ? 1.3 : 1.0
    totalWeight += weight

    let bestWordScore = 0
    let bestWordIdx = -1
    for (let j = 0; j < candTokens.length; j += 1) {
      const sim = wordSimilarity(qt, candTokens[j])
      if (sim > bestWordScore) {
        bestWordScore = sim
        bestWordIdx = j
        if (sim === 1) break
      }
    }

    if (bestWordScore > 0) {
      matchedWeight += weight * bestWordScore
      if (firstMatchIdx === -1) {
        firstMatchIdx = bestWordIdx
      } else if (bestWordIdx >= lastMatchIdx) {
        inOrderMatches += 1
      }
      lastMatchIdx = bestWordIdx
    }
  }

  const coverage = matchedWeight / Math.max(0.001, totalWeight)
  const orderBonus =
    targetTokens.length > 1 ? (inOrderMatches / (targetTokens.length - 1)) * 0.12 : 0
  const score = Math.min(0.98, coverage * 0.88 + orderBonus)
  const startRatio = firstMatchIdx > 0 ? firstMatchIdx / Math.max(1, candTokens.length) : 0

  return { score, startRatio }
}

/**
 * Validates and normalizes the JSON script into a clean internal structure.
 * Returns { ok: true, script, clips, subtitles, srt } or { ok: false, errors: string[] }.
 */
export function parseAndValidateJsonScript(rawInput) {
  let parsed
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput)
    } catch (err) {
      return {
        ok: false,
        errors: [`JSON mal formado: ${err.message}`],
      }
    }
  } else if (rawInput && typeof rawInput === 'object') {
    parsed = rawInput
  } else {
    return {
      ok: false,
      errors: ['Proporciona un objeto o texto JSON válido.'],
    }
  }

  const errors = []
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errors: ['La raíz del JSON debe ser un objeto con "project" y "timeline".'] }
  }

  if (!parsed.project || typeof parsed.project !== 'object' || Array.isArray(parsed.project)) {
    errors.push('Falta el objeto obligatorio "project".')
  }

  if (!Array.isArray(parsed.timeline) || parsed.timeline.length === 0) {
    errors.push('Falta el arreglo obligatorio "timeline" con al menos un segmento.')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  const proj = parsed.project
  const audioStrat = proj.audio_strategy || {}
  const subStyle = proj.subtitle_style || proj.subtitles_style || proj.subtitles || {}

  const globalUppercase = Boolean(
    subStyle.uppercase ?? proj.uppercase ?? false
  )

  const ignoreKeywords = Array.isArray(proj.ignore_commercial_keywords)
    ? proj.ignore_commercial_keywords.map((k) => String(k || '').trim()).filter(Boolean)
    : []

  const normalizedTimeline = []
  const flattenedClips = []
  const flattenedSubtitles = []
  let cumulativeDurationCursor = 0
  let maxSubtitleEndSeen = 0

  parsed.timeline.forEach((seg, segIdx) => {
    if (!seg || typeof seg !== 'object') {
      errors.push(`timeline[${segIdx}] debe ser un objeto válido.`)
      return
    }

    const segId = seg.id || seg.segment_id || `seg-${segIdx + 1}`
    const segLabel = seg.label || seg.title || seg.section || `Segmento ${segIdx + 1}`
    const rawCuts = Array.isArray(seg.video_cuts) ? seg.video_cuts : []
    const rawSubs = Array.isArray(seg.subtitles) ? seg.subtitles : []
    const voiceoverText = typeof seg.voiceover_text === 'string' ? seg.voiceover_text : ''

    if (!Array.isArray(seg.video_cuts)) {
      errors.push(`timeline[${segIdx}] ("${segLabel}") debe incluir el arreglo "video_cuts".`)
    }

    let segDurationSum = 0
    rawCuts.forEach((cut, cutIdx) => {
      if (!cut || typeof cut !== 'object') {
        errors.push(`timeline[${segIdx}].video_cuts[${cutIdx}] debe ser un objeto.`)
        return
      }

      const hasStart = typeof cut.source_start === 'number' && Number.isFinite(cut.source_start)
      const hasEnd = typeof cut.source_end === 'number' && Number.isFinite(cut.source_end)
      const targetDur =
        typeof cut.target_duration_sec === 'number' && cut.target_duration_sec > 0
          ? cut.target_duration_sec
          : hasStart && hasEnd && cut.source_end > cut.source_start
            ? Number((cut.source_end - cut.source_start).toFixed(2))
            : 4

      const cuePhrase = typeof cut.source_cue_phrase === 'string' ? cut.source_cue_phrase.trim() : ''
      const resolved = hasStart && hasEnd && cut.source_end > cut.source_start

      segDurationSum += targetDur

      flattenedClips.push({
        uid: `${segId}-cut-${cutIdx + 1}`,
        segmentIndex: segIdx,
        segmentLabel: segLabel,
        cutIndex: cutIdx,
        source_cue_phrase: cuePhrase,
        target_duration_sec: targetDur,
        source_start: hasStart ? Number(cut.source_start.toFixed(2)) : null,
        source_end: hasEnd ? Number(cut.source_end.toFixed(2)) : null,
        status: resolved ? 'found' : 'missing',
        matchConfidence: resolved ? 100 : 0,
        matchedText: resolved ? 'Definido en JSON' : '',
      })
    })

    // Detect if subtitles in this segment are segment-relative (restarting near 0) vs global
    const firstSubStart =
      rawSubs.length > 0 && Number.isFinite(Number(rawSubs[0]?.start))
        ? Number(rawSubs[0].start)
        : 0
    const isSegmentRelative =
      segIdx > 0 &&
      maxSubtitleEndSeen >= 1.0 &&
      firstSubStart < maxSubtitleEndSeen - 0.5 &&
      firstSubStart < 1.0
    const offset = isSegmentRelative ? cumulativeDurationCursor : 0

    rawSubs.forEach((sub, subIdx) => {
      if (!sub || typeof sub !== 'object') return
      const start = Number(sub.start)
      const end = Number(sub.end)
      const rawText = String(sub.text || '').trim()
      if (!rawText || !Number.isFinite(start) || !Number.isFinite(end)) return

      const shouldUpper = Boolean(sub.uppercase ?? seg.uppercase ?? globalUppercase)
      const finalText = shouldUpper ? rawText.toUpperCase() : rawText
      const absStart = Number(Math.max(0, start + offset).toFixed(2))
      const absEnd = Number(Math.max(absStart + 0.1, end + offset).toFixed(2))

      if (absEnd > maxSubtitleEndSeen) maxSubtitleEndSeen = absEnd

      flattenedSubtitles.push({
        id: `json-sub-${segIdx + 1}-${subIdx + 1}`,
        start: absStart,
        end: absEnd,
        text: finalText,
        position: sub.position || subStyle.position || 'bottom_center',
      })
    })

    cumulativeDurationCursor += segDurationSum

    normalizedTimeline.push({
      id: segId,
      label: segLabel,
      voiceover_text: voiceoverText,
      cutCount: rawCuts.length,
      subtitleCount: rawSubs.length,
      durationEstimate: Number(segDurationSum.toFixed(2)),
    })
  })

  if (flattenedClips.length === 0) {
    errors.push('El guion JSON no contiene ningún corte en "timeline[].video_cuts".')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  const targetDuration =
    typeof proj.target_duration_sec === 'number' && proj.target_duration_sec > 0
      ? proj.target_duration_sec
      : typeof proj.target_duration === 'number' && proj.target_duration > 0
        ? proj.target_duration
        : Number(cumulativeDurationCursor.toFixed(1))

  const originalVolume = Number.isFinite(Number(audioStrat.original_video_volume))
    ? Math.max(0, Math.min(2, Number(audioStrat.original_video_volume)))
    : 1.0
  const voiceoverVolume = Number.isFinite(Number(audioStrat.voiceover_volume))
    ? Math.max(0, Math.min(2, Number(audioStrat.voiceover_volume)))
    : 1.0

  const script = {
    project: {
      title: String(proj.title || 'Proyecto Guion JSON').trim(),
      aspect_ratio: String(proj.aspect_ratio || '9:16').trim(),
      target_duration_sec: targetDuration,
      ignore_commercial_keywords: ignoreKeywords,
      audio_strategy: {
        original_video_volume: originalVolume,
        voiceover_volume: voiceoverVolume,
      },
      subtitle_style: {
        uppercase: globalUppercase,
        position: String(subStyle.position || 'bottom_center'),
        fontSize: Number(subStyle.font_size ?? subStyle.fontSize ?? 36),
        color: String(subStyle.color || '#FFFFFF'),
        borderWidth: Number(subStyle.border_width ?? subStyle.borderWidth ?? 3),
      },
    },
    timeline: normalizedTimeline,
  }

  const srt = generateSrt(flattenedSubtitles)

  return {
    ok: true,
    script,
    clips: flattenedClips,
    subtitles: flattenedSubtitles,
    srt,
  }
}

/**
 * Resolves clips with `source_cue_phrase` against Whisper transcript chunks,
 * ignoring any chunks matching `ignore_commercial_keywords`.
 */
export function resolveClipsWithTranscript(
  clips,
  whisperChunks,
  ignoreCommercialKeywords = [],
  videoDuration = 0
) {
  const normalizedKeywords = (ignoreCommercialKeywords || [])
    .map((k) => normalizeMatchText(k))
    .filter(Boolean)

  // Step 1: Filter out commercial / sponsor chunks
  const validChunks = []
  let ignoredCount = 0

  ;(whisperChunks || []).forEach((chunk, originalIdx) => {
    const text = String(chunk?.text || '').trim()
    if (!text) return
    const norm = normalizeMatchText(text)
    const isCommercial = normalizedKeywords.some((kw) => kw && norm.includes(kw))
    if (isCommercial) {
      ignoredCount += 1
      return
    }

    const start = Array.isArray(chunk.timestamp) && Number.isFinite(chunk.timestamp[0])
      ? Math.max(0, chunk.timestamp[0])
      : 0
    const end = Array.isArray(chunk.timestamp) && Number.isFinite(chunk.timestamp[1])
      ? Math.max(start + 0.2, chunk.timestamp[1])
      : start + 2.5

    validChunks.push({ originalIdx, start, end, text })
  })

  // Step 2: Build 1-chunk, 2-chunk, and 3-chunk contiguous windows (never bridging across ignored ads or long gaps)
  const MAX_MERGE_GAP_SEC = 2.5
  const windows = []
  for (let i = 0; i < validChunks.length; i += 1) {
    windows.push({
      start: validChunks[i].start,
      end: validChunks[i].end,
      text: validChunks[i].text,
      span: 1,
    })

    if (
      i + 1 < validChunks.length &&
      validChunks[i + 1].originalIdx === validChunks[i].originalIdx + 1 &&
      validChunks[i + 1].start - validChunks[i].end <= MAX_MERGE_GAP_SEC
    ) {
      windows.push({
        start: validChunks[i].start,
        end: validChunks[i + 1].end,
        text: `${validChunks[i].text} ${validChunks[i + 1].text}`,
        span: 2,
      })

      if (
        i + 2 < validChunks.length &&
        validChunks[i + 2].originalIdx === validChunks[i + 1].originalIdx + 1 &&
        validChunks[i + 2].start - validChunks[i + 1].end <= MAX_MERGE_GAP_SEC
      ) {
        windows.push({
          start: validChunks[i].start,
          end: validChunks[i + 2].end,
          text: `${validChunks[i].text} ${validChunks[i + 1].text} ${validChunks[i + 2].text}`,
          span: 3,
        })
      }
    }
  }

  const MATCH_THRESHOLD = 0.45
  let foundCount = 0
  let missingCount = 0

  const resolvedClips = clips.map((clip) => {
    // Keep already manually resolved cuts if they have no cue phrase
    if (!clip.source_cue_phrase) {
      const hasValidTimes =
        typeof clip.source_start === 'number' &&
        typeof clip.source_end === 'number' &&
        clip.source_end > clip.source_start
      if (hasValidTimes) {
        foundCount += 1
        return { ...clip, status: 'found' }
      }
      missingCount += 1
      return { ...clip, status: 'missing' }
    }

    let bestScore = 0
    let bestWindow = null
    let bestStartRatio = 0

    for (const win of windows) {
      const { score, startRatio } = scoreCueInCandidate(clip.source_cue_phrase, win.text)
      const isBetter =
        score > bestScore + 0.015 ||
        (Math.abs(score - bestScore) <= 0.015 && bestWindow && win.span < bestWindow.span)
      if (isBetter) {
        bestScore = score
        bestWindow = win
        bestStartRatio = startRatio
      }
    }

    if (bestWindow && bestScore >= MATCH_THRESHOLD) {
      const winDur = Math.max(0, bestWindow.end - bestWindow.start)
      const estimatedStart = bestWindow.start + winDur * bestStartRatio
      const clampedStart =
        videoDuration > 0
          ? Math.max(0, Math.min(Math.max(0, videoDuration - 0.5), estimatedStart))
          : Math.max(0, estimatedStart)
      const rawEnd = clampedStart + Math.max(0.2, clip.target_duration_sec || 4)
      const clampedEnd =
        videoDuration > 0 ? Math.min(videoDuration, rawEnd) : rawEnd

      foundCount += 1
      return {
        ...clip,
        source_start: Number(clampedStart.toFixed(2)),
        source_end: Number(Math.max(clampedStart + 0.2, clampedEnd).toFixed(2)),
        status: 'found',
        matchConfidence: Math.round(bestScore * 100),
        matchedText: bestWindow.text,
      }
    }

    missingCount += 1
    return {
      ...clip,
      status: 'missing',
      matchConfidence: Math.round(bestScore * 100),
      matchedText: bestWindow ? `Mejor aproximación: "${bestWindow.text}"` : 'Sin coincidencias',
    }
  })

  return {
    clips: resolvedClips,
    foundCount,
    missingCount,
    ignoredCommercialCount: ignoredCount,
    totalChunks: (whisperChunks || []).length,
  }
}

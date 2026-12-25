import { useEffect, useMemo, useState } from 'react'
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  SkipBack,
  SkipForward,
  Maximize2,
} from 'lucide-react'
import { formatTime } from '../utils/time'
import { getSubtitleWords } from '../utils/subtitles'

export function VideoPlayer({
  videoRef,
  videoUrl,
  isEdited,
  onRevertToOriginal,
  currentTime,
  duration,
  videoDims,
  onTimeUpdate,
  onLoadedMetadata,
  activeTab,
  trimRange,
  silenceAnalysis,
  subtitles,
  subtitleStyle,
  showLiveSubtitles,
  isProcessing,
}) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [smoothTime, setSmoothTime] = useState(currentTime)

  // 60fps playhead sync while playing so word-by-word subtitles appear with zero lag
  useEffect(() => {
    if (!isPlaying) return undefined
    let rafId = 0
    const tick = () => {
      const el = videoRef.current
      if (el) {
        setSmoothTime(el.currentTime)
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isPlaying, videoRef])

  const displayTime = isPlaying ? smoothTime : currentTime

  const activeCaption = useMemo(() => {
    if (!showLiveSubtitles || !subtitles?.length) return null
    const sub = subtitles.find(
      (s) => displayTime >= s.start && displayTime <= s.end && s.text && s.text.trim()
    )
    if (!sub) return null

    const wordByWord = subtitleStyle?.wordByWord !== false
    if (!wordByWord) {
      return { text: sub.text.trim(), words: null }
    }

    const words = getSubtitleWords(sub)
    if (words.length <= 1) {
      return { text: sub.text.trim(), words: null }
    }

    // Reveal each word at the exact moment it is spoken
    const spokenWords = words.filter((w) => displayTime >= w.start - 0.03)
    const visibleWords = spokenWords.length > 0 ? spokenWords : [words[0]]
    return {
      text: visibleWords.map((w) => w.text).join(' '),
      words: visibleWords,
    }
  }, [showLiveSubtitles, subtitles, displayTime, subtitleStyle?.wordByWord])

  const togglePlay = () => {
    const el = videoRef.current
    if (!el) return
    if (el.paused) {
      el.play().catch(() => {})
    } else {
      el.pause()
    }
  }

  const seekBy = (delta) => {
    const el = videoRef.current
    if (!el) return
    const next = Math.max(0, Math.min(duration || 0, el.currentTime + delta))
    el.currentTime = next
    setSmoothTime(next)
    onTimeUpdate(next)
  }

  const seekTo = (time) => {
    const el = videoRef.current
    if (!el) return
    const clamped = Math.max(0, Math.min(duration || 0, time))
    el.currentTime = clamped
    setSmoothTime(clamped)
    onTimeUpdate(clamped)
  }

  const toggleMute = () => {
    const el = videoRef.current
    if (!el) return
    const nextMuted = !isMuted
    el.muted = nextMuted
    setIsMuted(nextMuted)
  }

  const handleVolumeChange = (val) => {
    const el = videoRef.current
    if (!el) return
    el.volume = val
    el.muted = val === 0
    setVolume(val)
    setIsMuted(val === 0)
  }

  const progressPct = duration > 0 ? Math.min(100, (displayTime / duration) * 100) : 0
  const isPortrait = videoDims.height > videoDims.width

  // Scale preview font size cleanly from 0 px upwards without artificial minimum clamps
  const rawFontSize = Number.isFinite(Number(subtitleStyle?.fontSize))
    ? Math.max(0, Number(subtitleStyle.fontSize))
    : 36
  const previewFontPx =
    rawFontSize === 0
      ? 0
      : Math.max(1, Math.min(72, Math.round(rawFontSize * (isPortrait ? 0.56 : 0.62))))
  const previewBorder =
    rawFontSize === 0 ? 0 : Math.max(0, Number(((subtitleStyle?.borderWidth ?? 3) * 0.65).toFixed(1)))

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-[#090B0E]">
      {/* Viewport Stage */}
      <div className="relative flex min-h-[220px] min-w-0 flex-1 items-center justify-center overflow-auto bg-[#060709] p-4 sm:p-6">
        {/* Top subtle status badge inside stage */}
        <div className="pointer-events-none absolute top-3.5 left-4 z-10 flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium tracking-wide uppercase ${
              isEdited
                ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                : 'border-white/10 bg-[#11141A]/90 text-[#9AA4B2]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isEdited ? 'bg-emerald-400' : 'bg-[#647084]'
              }`}
            />
            {isEdited ? 'Resultado procesado' : 'Video original'}
          </span>

          {videoDims.width > 0 && (
            <span className="rounded-md border border-white/10 bg-[#11141A]/90 px-2 py-1 font-mono text-[11px] text-[#9AA4B2]">
              {videoDims.width}×{videoDims.height} {isPortrait ? '· 9:16' : ''}
            </span>
          )}
        </div>

        {/* Video frame container */}
        <div className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl">
          <video
            ref={videoRef}
            id="main-video-player"
            src={videoUrl}
            playsInline
            onClick={togglePlay}
            onLoadStart={() => setIsPlaying(false)}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime
              setSmoothTime(t)
              onTimeUpdate(t)
            }}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget
              onLoadedMetadata({
                duration: v.duration || 0,
                width: v.videoWidth || 0,
                height: v.videoHeight || 0,
              })
            }}
            className="max-h-[calc(100vh-250px)] w-auto max-w-full cursor-pointer object-contain"
          />

          {/* Live synchronized caption overlay preview (before burning) */}
          {activeCaption && previewFontPx > 0 && (
            <div className="pointer-events-none absolute inset-x-4 bottom-8 flex justify-center text-center">
              <span
                className="font-subtitle-preview max-w-[90%] leading-tight whitespace-pre-wrap"
                style={{
                  fontSize: `${previewFontPx}px`,
                  color: subtitleStyle?.color || '#FFFFFF',
                  WebkitTextStroke: `${previewBorder}px #000000`,
                  paintOrder: 'stroke fill',
                  textShadow: '0 2px 6px rgba(0,0,0,0.85)',
                }}
              >
                {activeCaption.text}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Transport & Timeline Bar */}
      <div className="min-w-0 shrink-0 overflow-x-auto border-t border-white/[0.08] bg-[#11141A] px-4 py-3 sm:px-5">
        {/* Interactive Timeline / Waveform Scrubber */}
        <div className="mb-3">
          <div
            role="slider"
            aria-label="Línea de tiempo del video"
            aria-valuemin={0}
            aria-valuemax={duration || 0}
            aria-valuenow={displayTime}
            tabIndex={0}
            onClick={(e) => {
              if (!duration) return
              const rect = e.currentTarget.getBoundingClientRect()
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
              seekTo(ratio * duration)
            }}
            className="group relative flex h-10 w-full cursor-pointer items-end overflow-hidden rounded-lg border border-white/[0.08] bg-[#0B0E13] px-1 py-1"
          >
            {/* Waveform bars when audio analysis exists */}
            {silenceAnalysis?.waveform?.length > 0 ? (
              <div className="flex h-full w-full items-end gap-[1.5px]">
                {silenceAnalysis.waveform.map((bar, idx) => {
                  const highlightSilence =
                    activeTab === 'silence' || activeTab === 'autoshort'
                  return (
                    <div
                      key={idx}
                      style={{ height: `${Math.max(10, Math.round(bar.level * 100))}%` }}
                      className={`flex-1 rounded-t-[1px] transition-colors ${
                        highlightSilence && bar.isSilent
                          ? 'bg-rose-500/45'
                          : 'bg-white/25 group-hover:bg-white/35'
                      }`}
                    />
                  )
                })}
              </div>
            ) : (
              <div className="my-auto h-1.5 w-full rounded-full bg-white/10" />
            )}

            {/* Trim Range Highlight */}
            {activeTab === 'trim' && duration > 0 && (
              <div
                className="pointer-events-none absolute inset-y-0 border-x-2 border-amber-400 bg-amber-500/15"
                style={{
                  left: `${(trimRange.start / duration) * 100}%`,
                  width: `${Math.max(0, ((trimRange.end - trimRange.start) / duration) * 100)}%`,
                }}
              />
            )}

            {/* Playhead */}
            <div
              className="pointer-events-none absolute inset-y-0 z-10 w-[2px] bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.7)]"
              style={{ left: `${progressPct}%` }}
            >
              <div className="absolute -top-0.5 -left-[4px] h-2.5 w-2.5 rounded-full bg-amber-400" />
            </div>
          </div>
        </div>

        {/* Playback Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              id="btn-play-pause"
              type="button"
              onClick={togglePlay}
              disabled={!videoUrl}
              title={isPlaying ? 'Pausar' : 'Reproducir'}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500 text-[#090B0E] transition-colors hover:bg-amber-400 disabled:opacity-40"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-5)}
              title="Retroceder 5s"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#181D26] text-[#C8D0DC] transition-colors hover:border-white/20 hover:text-white"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(5)}
              title="Avanzar 5s"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#181D26] text-[#C8D0DC] transition-colors hover:border-white/20 hover:text-white"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>

            <div className="ml-2 flex items-baseline gap-1 font-mono text-xs tabular-nums">
              <span className="font-semibold text-white">{formatTime(displayTime)}</span>
              <span className="text-[#647084]">/</span>
              <span className="text-[#9AA4B2]">{formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Volume control */}
            <div className="hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={toggleMute}
                title={isMuted ? 'Activar sonido' : 'Silenciar'}
                className="text-[#9AA4B2] transition-colors hover:text-white"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="studio-slider w-20"
                aria-label="Volumen"
              />
            </div>

            <button
              type="button"
              onClick={() => videoRef.current?.requestFullscreen?.()}
              title="Pantalla completa"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#181D26] text-[#9AA4B2] transition-colors hover:border-white/20 hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            {/* Revert to original button */}
            <button
              id="btn-revert-original"
              type="button"
              disabled={!isEdited || isProcessing}
              onClick={onRevertToOriginal}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/12 bg-[#181D26] px-3 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-amber-500/40 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Volver al original
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

import { Smartphone, Check } from 'lucide-react'

export function VerticalPanel({
  verticalMode,
  onVerticalModeChange,
  onApplyVertical,
  disabled,
  isProcessing,
}) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-white">Formato Vertical (9:16)</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#8C96A6]">
          Adapta tu video a resolución vertical HD <span className="font-mono text-[#C8D0DC]">720×1280</span>{' '}
          lista para Reels, TikTok y YouTube Shorts.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Centered Crop */}
        <button
          id="btn-vertical-crop"
          type="button"
          onClick={() => onVerticalModeChange('crop')}
          className={`relative flex flex-col items-center rounded-xl border p-4 text-left transition-all ${
            verticalMode === 'crop'
              ? 'border-amber-500 bg-amber-500/[0.08]'
              : 'border-white/[0.08] bg-[#0D1015] hover:border-white/20'
          }`}
        >
          {verticalMode === 'crop' && (
            <span className="absolute top-2.5 right-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[#090B0E]">
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}

          {/* Visual Aspect Diagram */}
          <div className="mb-3 flex h-24 w-14 items-center justify-center overflow-hidden rounded-lg border border-white/20 bg-[#181D26]">
            <div className="h-full w-full bg-gradient-to-br from-amber-500/35 to-amber-700/20 flex items-center justify-center">
              <span className="font-mono text-[10px] font-semibold text-amber-200">9:16</span>
            </div>
          </div>

          <p className="w-full text-xs font-semibold text-white">Recorte centrado</p>
          <p className="mt-1 w-full text-[11px] leading-snug text-[#8C96A6]">
            Recorta el centro del encuadre para llenar toda la pantalla.
          </p>
        </button>

        {/* Blurred Background */}
        <button
          id="btn-vertical-blur"
          type="button"
          onClick={() => onVerticalModeChange('blur')}
          className={`relative flex flex-col items-center rounded-xl border p-4 text-left transition-all ${
            verticalMode === 'blur'
              ? 'border-amber-500 bg-amber-500/[0.08]'
              : 'border-white/[0.08] bg-[#0D1015] hover:border-white/20'
          }`}
        >
          {verticalMode === 'blur' && (
            <span className="absolute top-2.5 right-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[#090B0E]">
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}

          {/* Visual Aspect Diagram */}
          <div className="mb-3 relative flex h-24 w-14 flex-col items-center justify-center overflow-hidden rounded-lg border border-white/20 bg-[#181D26]">
            <div className="absolute inset-0 bg-gradient-to-b from-slate-600/35 via-slate-800/30 to-slate-600/35 blur-[2px]" />
            <div className="relative z-10 flex h-8 w-full items-center justify-center border-y border-white/25 bg-amber-500/30">
              <span className="font-mono text-[9px] font-semibold text-white">16:9</span>
            </div>
          </div>

          <p className="w-full text-xs font-semibold text-white">Fondo desenfocado</p>
          <p className="mt-1 w-full text-[11px] leading-snug text-[#8C96A6]">
            Video original centrado sobre una copia ampliada con <span className="font-mono">boxblur</span>.
          </p>
        </button>
      </div>

      <button
        id="btn-apply-vertical"
        type="button"
        disabled={disabled || isProcessing}
        onClick={onApplyVertical}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Smartphone className="h-4 w-4" />
        Convertir a Vertical 9:16
      </button>
    </div>
  )
}

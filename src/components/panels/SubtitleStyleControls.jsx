const COLOR_PRESETS = [
  { label: 'Blanco', hex: '#FFFFFF' },
  { label: 'Amarillo', hex: '#FACC15' },
  { label: 'Ámbar', hex: '#F59E0B' },
  { label: 'Cian', hex: '#22D3EE' },
  { label: 'Verde', hex: '#4ADE80' },
]

export function SubtitleStyleControls({ style, onChange, compact = false }) {
  const update = (patch) => onChange({ ...style, ...patch })

  return (
    <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0D1015] p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#E2E8F0]">Estilo de subtítulos (Roboto Bold)</span>
        {!compact && (
          <span className="font-mono text-[10px] text-[#7D8797]">MEMFS · .ttf</span>
        )}
      </div>

      {/* Live mini caption preview */}
      {!compact && (
        <div className="flex h-16 items-center justify-center rounded-lg border border-white/[0.07] bg-gradient-to-b from-[#161B24] to-[#0B0E13] px-3 text-center">
          <span
            className="font-subtitle-preview leading-tight"
            style={{
              fontSize: `${Math.max(14, Math.min(28, Math.round(style.fontSize * 0.6)))}px`,
              color: style.color,
              WebkitTextStroke: `${Math.max(0.5, style.borderWidth * 0.65)}px #000000`,
              paintOrder: 'stroke fill',
              textShadow: '0 2px 6px rgba(0,0,0,0.85)',
            }}
          >
            Así se verán tus subtítulos
          </span>
        </div>
      )}

      {/* Font Size */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-[#9AA4B2]">Tamaño de fuente</span>
          <span className="font-mono text-[#E2E8F0]">{style.fontSize} px</span>
        </div>
        <input
          type="range"
          min={20}
          max={64}
          step={2}
          value={style.fontSize}
          onChange={(e) => update({ fontSize: Number(e.target.value) })}
          className="studio-slider w-full"
        />
      </div>

      {/* Black Border Width */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-[#9AA4B2]">Borde negro</span>
          <span className="font-mono text-[#E2E8F0]">{style.borderWidth} px</span>
        </div>
        <input
          type="range"
          min={0}
          max={8}
          step={1}
          value={style.borderWidth}
          onChange={(e) => update({ borderWidth: Number(e.target.value) })}
          className="studio-slider w-full"
        />
      </div>

      {/* Text Color */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-[#9AA4B2]">Color del texto</span>
          <span className="font-mono text-[11px] uppercase text-[#C8D0DC]">{style.color}</span>
        </div>
        <div className="flex items-center gap-2">
          {COLOR_PRESETS.map((preset) => {
            const active = style.color.toUpperCase() === preset.hex
            return (
              <button
                key={preset.hex}
                type="button"
                title={preset.label}
                onClick={() => update({ color: preset.hex })}
                className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
                  active ? 'border-amber-400 scale-110' : 'border-white/20'
                }`}
                style={{ backgroundColor: preset.hex }}
              />
            )
          })}
          <label
            title="Elegir color personalizado"
            className="ml-auto flex cursor-pointer items-center gap-1.5 rounded-md border border-white/12 bg-[#161B24] px-2 py-1 text-[11px] text-[#C8D0DC] hover:border-white/25"
          >
            <input
              type="color"
              value={style.color}
              onChange={(e) => update({ color: e.target.value.toUpperCase() })}
              className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            />
            Personalizar
          </label>
        </div>
      </div>
    </div>
  )
}

import { Plus, Trash2, Clock } from 'lucide-react'
import { formatTimeInput, parseTimeInput } from '../../utils/time'

export function SubtitleEditorList({
  subtitles,
  onChange,
  onSeek,
  currentTime = 0,
  maxHeightClass = 'max-h-72',
}) {
  const updateItem = (id, patch) => {
    onChange(subtitles.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  const removeItem = (id) => {
    onChange(subtitles.filter((s) => s.id !== id))
  }

  const addItem = () => {
    const last = subtitles[subtitles.length - 1]
    const start = last ? Number((last.end + 0.1).toFixed(2)) : Number(currentTime.toFixed(2))
    const end = Number((start + 2.0).toFixed(2))
    onChange([
      ...subtitles,
      {
        id: `sub-${Date.now()}`,
        start,
        end,
        text: 'Nuevo subtítulo',
      },
    ])
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#E2E8F0]">
          Subtítulos ({subtitles.length})
        </span>
        <button
          type="button"
          onClick={addItem}
          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#181D26] px-2 py-1 text-[11px] font-medium text-[#C8D0DC] transition-colors hover:border-amber-500/40 hover:text-amber-300"
        >
          <Plus className="h-3 w-3" />
          Añadir
        </button>
      </div>

      {subtitles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#0D1015] px-4 py-6 text-center text-xs text-[#7D8797]">
          Aún no hay subtítulos generados. Ejecuta Whisper IA o añade uno manualmente.
        </div>
      ) : (
        <div className={`min-h-0 min-w-0 space-y-2 overflow-y-auto overflow-x-auto pr-1 ${maxHeightClass}`}>
          {subtitles.map((sub, idx) => {
            const isActive = currentTime >= sub.start && currentTime <= sub.end
            return (
              <div
                key={sub.id}
                className={`rounded-lg border p-2.5 transition-colors ${
                  isActive
                    ? 'border-amber-500/45 bg-amber-500/[0.06]'
                    : 'border-white/[0.08] bg-[#0D1015] hover:border-white/15'
                }`}
              >
                <div className="mb-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSeek?.(sub.start)}
                    title="Saltar a este momento"
                    className="inline-flex items-center gap-1 rounded bg-[#181D26] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA4B2] hover:text-amber-300"
                  >
                    <Clock className="h-2.5 w-2.5" />#{idx + 1}
                  </button>

                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={formatTimeInput(sub.start)}
                    onChange={(e) =>
                      updateItem(sub.id, { start: parseTimeInput(e.target.value) })
                    }
                    aria-label={`Inicio subtítulo ${idx + 1}`}
                    className="w-16 rounded border border-white/10 bg-[#141820] px-1.5 py-0.5 font-mono text-[11px] text-[#E2E8F0] focus:border-amber-500 focus:outline-none"
                  />
                  <span className="text-[10px] text-[#647084]">→</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={formatTimeInput(sub.end)}
                    onChange={(e) =>
                      updateItem(sub.id, { end: parseTimeInput(e.target.value) })
                    }
                    aria-label={`Fin subtítulo ${idx + 1}`}
                    className="w-16 rounded border border-white/10 bg-[#141820] px-1.5 py-0.5 font-mono text-[11px] text-[#E2E8F0] focus:border-amber-500 focus:outline-none"
                  />

                  <button
                    type="button"
                    onClick={() => removeItem(sub.id)}
                    title="Eliminar subtítulo"
                    className="ml-auto rounded p-1 text-[#647084] transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <textarea
                  rows={2}
                  value={sub.text}
                  onChange={(e) => updateItem(sub.id, { text: e.target.value })}
                  className="w-full resize-none rounded-md border border-white/[0.08] bg-[#141820] px-2.5 py-1.5 text-xs text-white placeholder-[#647084] focus:border-amber-500 focus:outline-none"
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

import { useRef, useState } from 'react'
import { Film, Upload, ShieldCheck, AudioLines, Smartphone, Captions } from 'lucide-react'

export function DropZone({ onFileSelected }) {
  const inputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [error, setError] = useState(null)

  const validateAndSelect = (file) => {
    if (!file) return
    const name = file.name.toLowerCase()
    const validExt = name.endsWith('.mp4') || name.endsWith('.mov')
    const validMime = file.type === 'video/mp4' || file.type === 'video/quicktime'
    if (!validExt && !validMime) {
      setError('Formato no soportado. Carga un archivo de video .mp4 o .mov.')
      return
    }
    setError(null)
    onFileSelected(file)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer?.files?.[0]
    validateAndSelect(file)
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 items-start justify-center overflow-auto p-5 sm:items-center sm:p-6 lg:p-10">
      <div className="my-auto w-full max-w-2xl min-w-0">
        <div
          id="video-dropzone"
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              inputRef.current?.click()
            }
          }}
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={(e) => {
            e.preventDefault()
            setIsDragging(false)
          }}
          onDrop={handleDrop}
          className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-14 text-center transition-all duration-200 cursor-pointer ${
            isDragging
              ? 'border-amber-400 bg-amber-500/[0.06] scale-[1.005]'
              : 'border-white/12 bg-[#11141A] hover:border-white/25 hover:bg-[#141820]'
          }`}
        >
          <input
            ref={inputRef}
            id="video-file-input"
            type="file"
            accept=".mp4,.mov,video/mp4,video/quicktime"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              validateAndSelect(file)
              e.target.value = ''
            }}
          />

          <div
            className={`mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border transition-colors ${
              isDragging
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                : 'border-white/10 bg-[#181D26] text-amber-400 group-hover:border-amber-500/30'
            }`}
          >
            {isDragging ? <Film className="h-8 w-8" /> : <Upload className="h-7 w-7" />}
          </div>

          <h2 className="text-xl font-semibold tracking-tight text-white">
            Arrastra tu video aquí o haz clic para seleccionarlo
          </h2>
          <p className="mt-2 max-w-md text-sm text-[#9AA4B2]">
            Compatible con <span className="font-mono text-[#E2E8F0]">.MP4</span> y{' '}
            <span className="font-mono text-[#E2E8F0]">.MOV</span>. Todo el procesamiento ocurre
            en tu navegador con WebAssembly e IA local.
          </p>

          <button
            type="button"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-amber-400"
          >
            <Upload className="h-4 w-4" />
            Seleccionar archivo de video
          </button>

          {error && (
            <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#11141A] p-3.5">
            <AudioLines className="mb-2 h-4 w-4 text-amber-400" />
            <p className="text-xs font-medium text-white">Jump Cuts</p>
            <p className="mt-0.5 text-[11px] text-[#7D8797]">Detección de silencios vía Web Audio</p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#11141A] p-3.5">
            <Smartphone className="mb-2 h-4 w-4 text-amber-400" />
            <p className="text-xs font-medium text-white">Vertical 9:16</p>
            <p className="mt-0.5 text-[11px] text-[#7D8797]">Recorte centrado o fondo blur</p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#11141A] p-3.5">
            <Captions className="mb-2 h-4 w-4 text-amber-400" />
            <p className="text-xs font-medium text-white">Whisper IA Local</p>
            <p className="mt-0.5 text-[11px] text-[#7D8797]">Subtítulos editables y quemados</p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#11141A] p-3.5">
            <ShieldCheck className="mb-2 h-4 w-4 text-emerald-400" />
            <p className="text-xs font-medium text-white">100% Privado</p>
            <p className="mt-0.5 text-[11px] text-[#7D8797]">Cero subidas, sin servidores</p>
          </div>
        </div>
      </div>
    </div>
  )
}

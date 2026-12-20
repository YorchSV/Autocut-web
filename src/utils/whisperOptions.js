export const WHISPER_MODELS = [
  {
    id: 'Xenova/whisper-tiny',
    label: 'Rápido',
    sublabel: 'Xenova/whisper-tiny (~40 MB)',
  },
  {
    id: 'Xenova/whisper-small',
    label: 'Más preciso',
    sublabel: 'Xenova/whisper-small (~150 MB)',
  },
]

export const WHISPER_LANGUAGES = [
  { value: 'spanish', label: 'Español (por defecto)' },
  { value: 'english', label: 'Inglés' },
  { value: 'portuguese', label: 'Portugués' },
  { value: 'french', label: 'Francés' },
  { value: 'italian', label: 'Italiano' },
  { value: 'german', label: 'Alemán' },
  { value: 'auto', label: 'Detectar automáticamente' },
]

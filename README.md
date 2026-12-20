# AutoCut Web

Editor de video **100% en el navegador (sin backend)** construido con **React + Vite + Tailwind CSS + Lucide React**, **FFmpeg.wasm (single-thread local)** y **Whisper IA local (`@huggingface/transformers`)**.

## Funcionalidades
- **Auto-Short (1 Clic):** elimina silencios, convierte a 9:16 en una sola pasada, transcribe el corte exacto con Whisper y quema subtítulos sincronizados (con pausa opcional de revisión).
- **Recorte rápido (Trim):** inicio/fin sincronizados con el reproductor.
- **Eliminar silencios (Jump Cuts):** detección vía Web Audio API (`dB` y duración mínima) + `trim`/`atrim` + `concat`.
- **Vertical 9:16:** *Recorte centrado* o *Fondo desenfocado* (`boxblur`).
- **Subtítulos IA (Whisper local):** modelos `Xenova/whisper-tiny` (Rápido) y `Xenova/whisper-small` (Más preciso) en Web Worker, editor en vivo, descarga `.srt` y quemado con `Roboto-Bold.ttf`.
- **Modo Guion JSON (opcional ON/OFF):** carga/validación de guion JSON, localización de escenas con Whisper ignorando anuncios (`ignore_commercial_keywords`), mezcla opcional de voz en off y renderizado completo.

## Desarrollo local
```bash
npm install
npm run dev
```
> `predev` y `prebuild` ejecutan automáticamente `npm run copy:ffmpeg`, que copia `ffmpeg-core.js`, `ffmpeg-core.wasm` y genera `worker.bundle.js` dentro de `public/ffmpeg/`.

## Despliegue rápido para usar desde iPad (Vercel o Netlify)
Este proyecto ya incluye `vercel.json` y `netlify.toml` con cabeceras de caché inmutable para WebAssembly (`31 MB`), tipos MIME y compatibilidad con Safari en iPadOS.

> **Nota:** Usa **Vercel** o **Netlify** (evita Cloudflare Pages por su límite de 25 MB por archivo, ya que `ffmpeg-core.wasm` pesa 31 MB).

### Opción A — Vercel (Recomendada)
1. Sube este proyecto a un repositorio en GitHub.
2. Ve a [vercel.com/new](https://vercel.com/new), importa el repositorio y pulsa **Deploy** (Vercel detecta automáticamente `vercel.json` y ejecuta `npm run build`).
3. Abre la URL HTTPS en **Safari desde tu iPad** y pulsa **Compartir → Agregar a pantalla de inicio** para usarla a pantalla completa.

### Opción B — Netlify
1. Sube este proyecto a GitHub o arrastra la carpeta `dist/` (tras correr `npm run build`) en [app.netlify.com/drop](https://app.netlify.com/drop).
2. `netlify.toml` ya configura el comando de compilación (`npm run build`), carpeta `dist` y cabeceras WASM/fuentes.

### Consejos para iPad
- Usa el modelo **Rápido (`whisper-tiny`)** para evitar límites de memoria en Safari.
- Ideal para clips cortos (15–60 s en 720p/1080p).

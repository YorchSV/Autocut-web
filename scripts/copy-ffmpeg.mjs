import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const outDir = path.join(rootDir, 'public', 'ffmpeg')
const coreEsmDir = path.join(rootDir, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm')
const workerEntry = path.join(
  rootDir,
  'node_modules',
  '@ffmpeg',
  'ffmpeg',
  'dist',
  'esm',
  'worker.js'
)
const workerBundleOut = path.join(outDir, 'worker.bundle.js')

fs.mkdirSync(outDir, { recursive: true })

// 1. Copy single-thread @ffmpeg/core ESM files into public/ffmpeg/
for (const file of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  const src = path.join(coreEsmDir, file)
  if (!fs.existsSync(src)) {
    throw new Error(`No se encontró ${src}. Instala @ffmpeg/core primero.`)
  }
  fs.copyFileSync(src, path.join(outDir, file))
}

// 2. Bundle @ffmpeg/ffmpeg worker.js into a single self-contained ESM file using local esbuild
await build({
  entryPoints: [workerEntry],
  bundle: true,
  format: 'esm',
  outfile: workerBundleOut,
  logLevel: 'silent',
})

// Sanitize fallback unpkg CORE_URL inside worker.bundle.js so zero external URLs remain
const bundled = fs
  .readFileSync(workerBundleOut, 'utf8')
  .replace(
    /(?:var|const)\s+CORE_URL\s*=\s*`https:\/\/unpkg\.com\/@ffmpeg\/core@\$\{CORE_VERSION\}\/dist\/umd\/ffmpeg-core\.js`;?/g,
    'var CORE_URL = "./ffmpeg/ffmpeg-core.js";'
  )
fs.writeFileSync(workerBundleOut, bundled, 'utf8')

console.log(
  '[copy-ffmpeg] worker.bundle.js, ffmpeg-core.js y ffmpeg-core.wasm (ESM) listos en public/ffmpeg/'
)

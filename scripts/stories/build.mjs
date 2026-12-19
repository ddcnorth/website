import { build } from 'esbuild'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'

await build({
  entryPoints: ['reader.jsx'],
  outfile: '../../assets/stories.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  alias: { react: 'preact/compat' },
  banner: { js: '/*! DDC North stories · GeoToolkit and Preact · see licenses/stories.txt */' },
})

// Import the module on demand. MapLibre looks up its worker beside the module.
const runtime = '../../assets/story-map/'
await mkdir(runtime, { recursive: true })
for (const file of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css']) {
  await copyFile('node_modules/maplibre-gl/dist/' + file, runtime + file)
}

const license = file => readFile(file, 'utf8')
await writeFile('../../licenses/stories.txt', [
  'GeoToolkit scene controller, MapSwipe, map framing and scale · https://github.com/ahzs645/geo-toolkit/tree/424cf72ef48aa883a7c3a4d720edacf096e10fa8',
  'Survey rendering adapted from https://github.com/ddcnorth/tech-demo/tree/554a592363e42bb01baa0246ec8e015f8919f60e/src/showcase',
  await license('vendor/LICENSE'),
  'SmartImposter-WebGPU · https://github.com/ahzs645/SmartImposter-WebGPU/tree/9014477077f718a89a961a17ee501f1cdf60db65',
  await license('vendor/SmartImposter-LICENSE'),
  'MapLibre GL JS 6.18.0 · https://github.com/maplibre/maplibre-gl-js',
  await license('node_modules/maplibre-gl/LICENSE.txt'),
  'Preact 10.29.8 · https://github.com/preactjs/preact',
  await license('node_modules/preact/LICENSE'),
  'Contains information licensed under the Open Government Licence – British Columbia.',
  'https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc',
  'LidarBC · 093B096 · May 2024 · Quesnel survey',
  '',
].join('\n'))

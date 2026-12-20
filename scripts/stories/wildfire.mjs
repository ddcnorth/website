// Keep the full four-hectare context separate from the selected gap.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import proj4 from 'proj4'
import { isolatedReturns } from './isolated-returns.mjs'
import { heightColor, readScan, size, gap, landscapeScan } from './fire-scan.mjs'

const input = process.argv[2] || '../../../PGMaps/public/data/lidar/plumas'
const folder = '../../assets/stories/forest-inventory/'
const save = (name, bytes) => writeFileSync(folder + name, bytes)
const { scans, site, z } = JSON.parse(gunzipSync(readFileSync(`${input}/forest.json.gz`)))
assert.equal(z, 1837)
const canopy = scans.map((scan) => Buffer.from(scan.canopy, 'base64'))
const n = 200
const { east: west, north: south } = gap

// Regional 500 m MODIS dates provide context only. Do not assign a fire
// date or cause to any individual laser return in the close-up.
const { fire } = JSON.parse(gunzipSync(readFileSync(`${input}/landscape.json.gz`)))
const [left, bottom, right, top] = fire.bounds
const origin = proj4('EPSG:3857', site)
function project(east, north) {
  const scale = Math.cos((site[1] * Math.PI) / 180)
  return proj4('EPSG:3857', 'EPSG:4326', [origin[0] + east / scale, origin[1] + north / scale]).map(
    (v) => +v.toFixed(8),
  )
}

const centre = project(west + size / 2, south + size / 2)
const column = Math.floor((fire.width * (centre[0] - left)) / (right - left))
const row = Math.floor((fire.height * (top - centre[1])) / (top - bottom))
const fireDay = Buffer.from(fire.days, 'base64').readUInt16LE(2 * (row * fire.width + column))
assert(fireDay >= 182 && fireDay <= 212, 'Expected a regional July 2021 burn date')

// The fallback is a height-coloured plan drawn from the same returns.
// Place high observations last so a low return cannot cover a higher one.
const pixels = 800
const composite = createCanvas(pixels, pixels)
const ctx = composite.getContext('2d')
const detail = {}
const hidden = {}
for (const [i, scan] of scans.entries()) {
  const year = i ? 2021 : 2018
  assert(scan.days.every((day) => day.startsWith(String(year))))
  const { maxima, points } = readScan(readFileSync(folder + `fire-scan-${year}.bin`))
  detail[year] = { returns: points.length, tall: maxima.filter((cm) => cm >= 1000).length }
  const area = landscapeScan(readFileSync(folder + `fire-landscape-${year}.bin`))
  // Save sparse indices so the reader never runs a neighbourhood search.
  const landscape = isolatedReturns(area.each)
  const plot = isolatedReturns((visit) => {
    for (const { x, y, z, height } of points) visit(x, y, z, height)
  })
  hidden[year] = { landscape, plot }
  const omit = new Set(landscape)
  const plan = createCanvas(pixels, pixels)
  const brush = plan.getContext('2d')
  brush.scale(pixels / n, pixels / n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = 3 * (y * (n + 1) + x)
      brush.fillStyle = `rgb(${area.rgb.subarray(k, k + 3).join(',')})`
      brush.fillRect(x, n - 1 - y, 1, 1)
    }
  const bands = Array.from({ length: 301 }, () => [])
  let index = 0
  area.each((x, y, z, h) => {
    if (!omit.has(index++)) bands[Math.min(300, Math.round(h * 10))].push(x, n - y)
  })
  bands.forEach((points, j) => {
    brush.fillStyle = `rgb(${heightColor(j / 10, true).join(',')})`
    for (let i = 0; i < points.length; i += 2)
      brush.fillRect(points[i] - 0.33, points[i + 1] - 0.33, 0.66, 0.66)
  })
  for (const [color, width] of [
    ['#12334c', 1.8],
    ['#fff', 0.9],
  ]) {
    brush.strokeStyle = color
    brush.lineWidth = width
    brush.strokeRect(n / 2 + west, n / 2 - south - size, size, size)
  }
  save(`fire-landscape-${year}.webp`, plan.toBuffer('image/webp', 91))
  const image = createCanvas(pixels, pixels)
  const map = image.getContext('2d')
  map.scale(pixels / size, pixels / size)
  // The colour beneath the visible dots follows the same mask. Project
  // polygons and reported areas still use every measured maximum.
  const hide = new Set(plot)
  const visible = points.filter((_, i) => !hide.has(i))
  const displayHeight = new Float32Array(size * size)
  for (const { x, y, height } of visible) {
    const cell = Math.floor(y) * size + Math.floor(x)
    displayHeight[cell] = Math.max(displayHeight[cell], height)
  }
  const features = Array.from(maxima, (cm, k) => {
    const x = k % size,
      y = Math.floor(k / size)
    const world = (n / 2 + south + y) * n + n / 2 + west + x
    assert.equal(cm, canopy[i].readInt16LE(2 * world))
    map.fillStyle = `rgb(${heightColor(displayHeight[k]).join(',')})`
    map.fillRect(x, size - 1 - y, 1, 1)
    const ring = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ].map(([a, b]) => project(west + x + a, south + y + b))
    const label = `${year} · ${(cm / 100).toFixed(1)} m`
    const band = ['0 – <10 m', '10 – <20 m', '20 – <30 m', '≥ 30 m'][Math.min(3, Math.floor(cm / 1000))]
    return {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: { id: 'S' + k, cm, band, label, labelFr: label.replace('.', ',') },
    }
  })
  save(`fire-heights-${year}.geojson`, JSON.stringify({ type: 'FeatureCollection', features }))
  for (const { x, y, height } of visible.sort((a, b) => a.height - b.height)) {
    map.fillStyle = `rgb(${heightColor(height).join(',')})`
    map.beginPath()
    map.arc(x, size - y, 0.13, 0, Math.PI * 2)
    map.fill()
  }
  save(`fire-heights-${year}.webp`, image.toBuffer('image/webp', 95))
  const x = (i * pixels) / 2
  ctx.drawImage(plan, x, 0, pixels / 2, pixels, x, 0, pixels / 2, pixels)
}
ctx.fillStyle = '#fff'
ctx.fillRect(pixels / 2 - 1, 0, 2, pixels)
save('fire-landscape.webp', composite.toBuffer('image/webp', 95))

// Summary polygons use cells measured in both surveys only.
const features = []
for (let y = 0; y < n; y += 20)
  for (let x = 0; x < n; x += 20) {
    let before = 0,
      after = 0,
      paired = 0
    for (let j = y; j < y + 20; j++)
      for (let i = x; i < x + 20; i++) {
        const [a, b] = canopy.map((buffer) => buffer.readInt16LE((j * n + i) * 2))
        if (a < 0 || b < 0) continue
        paired++
        if (a >= 1000) before++
        if (b >= 1000) after++
      }
    assert(paired > 0)
    const percent = (count) => ((100 * count) / paired).toFixed(1)
    const label = `2018 · ${percent(before)}% → 2021 · ${percent(after)}%`
    const delta = ((after - before) * 100) / paired
    const change =
      delta < -10
        ? 'Δ < −10'
        : delta < -2
          ? '−10 ≤ Δ < −2'
          : delta < 2
            ? '−2 ≤ Δ < 2'
            : delta < 10
              ? '2 ≤ Δ < 10'
              : 'Δ ≥ 10'
    const ring = [
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
      [0, 0],
    ].map(([i, j]) => project(x - 100 + i, y - 100 + j))
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: {
        id: 'W' + features.length,
        before,
        after,
        paired,
        change,
        label,
        labelFr: label.replaceAll('.', ',').replaceAll('%', ' %'),
      },
    })
  }
save('wildfire.geojson', JSON.stringify({ type: 'FeatureCollection', features }))
const summary = Object.fromEntries(
  ['before', 'after', 'paired'].map((key) => [key, features.reduce((sum, f) => sum + f.properties[key], 0)]),
)
summary.detail = detail
summary.drop = 0
for (let k = 0; k < n * n; k++) {
  const a = canopy[0].readInt16LE(k * 2),
    b = canopy[1].readInt16LE(k * 2)
  if (a >= 1000 && b >= 0 && b < 200) summary.drop++
}
writeFileSync('wildfire-display.json', JSON.stringify(hidden) + '\n')
writeFileSync('wildfire-summary.json', JSON.stringify(summary, null, 2) + '\n')
console.log(centre, summary)

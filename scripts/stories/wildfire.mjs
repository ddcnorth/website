// Rebuild the separate four-hectare comparison from the public USGS/USDA
// crops. No fire measurements enter the inventory or its carbon estimate.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import proj4 from 'proj4'

// Use the change viewer's existing reconstruction offline. The website only
// needs the compact placements, never the model or a running data service.
const checkout = resolve(process.argv[3] || '../../../PGMaps')
const input = process.argv[2] || resolve(checkout, 'public/data/lidar/plumas')
const { require: loadTS } = createRequire(resolve(checkout, 'package.json'))('tsx/cjs/api')
const forestry = (name) => loadTS(resolve(checkout, 'src/lib/forestry', name + '.ts'), import.meta.url)
const { surveyCrowns } = forestry('crowns')
const { crownEvidence } = forestry('crownEvidence')
const read = (name) => JSON.parse(gunzipSync(readFileSync(`${input}/${name}.json.gz`)))
const save = (name, bytes) => writeFileSync('../../assets/stories/forest-inventory/' + name, bytes)
const { scans, site, z } = read('forest')
const { photo, site: photoSite } = read('landscape').tiles.forest
assert.deepEqual(site, photoSite)
assert.equal(z, 1837)
const n = 200
// Reuse Ground's SmartImposter silhouettes. Choose an illustrative palette
// from the local aerial colour, independently of the flight year.
const atlas = await loadImage('../../assets/stories/forest-inventory/trees.webp')
const { width, height } = atlas
const variants = (width * 2) / height
const sheet = createCanvas(width * 3, height)
const brush = sheet.getContext('2d')
brush.drawImage(atlas, 0, 0)
for (const [index, tint] of [
  [1, [1.08, 1, 0.63]],
  [2, [1.38, 0.92, 0.57]],
]) {
  const pixels = brush.getImageData(0, 0, width, height)
  const rgba = pixels.data
  for (let k = 0; k < rgba.length; k += 4) {
    const light = 0.24 * rgba[k] + 0.65 * rgba[k + 1] + 0.11 * rgba[k + 2]
    for (let j = 0; j < 3; j++) rgba[k + j] = light * tint[j]
  }
  brush.putImageData(pixels, width * index, 0)
}
save('wildfire-trees.webp', sheet.toBuffer('image/webp', 95))

const crowns = {}
function estimate(scan, rgb) {
  const grid = { trees: scan.trees }
  for (const key of ['ground', 'canopy', 'points']) {
    const bytes = Buffer.from(scan[key], 'base64')
    grid[key] = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
  }
  const trees = surveyCrowns(grid).asymmetric.trees.filter((tree) => tree[3] >= 10)
  const { unsupported } = crownEvidence(trees, grid.points, n)
  assert.equal(unsupported, 0, 'A fitted crown has no sampled laser returns in its footprint')
  return trees.map(([east, north, base, h, diameter]) => {
    const x = Math.floor(east + n / 2),
      y = Math.floor(north + n / 2)
    const pixel = 3 * (y * n + x)
    const green = rgb[pixel + 1] - rgb[pixel]
    const tone = green > 6 ? 0 : green < -6 ? 2 : 1
    const variant = ((x * 3 + y * 5) % variants) + tone * variants
    return [east, north, base, h, +diameter.toFixed(2), variant]
  })
}

// Mark each estimate on the overhead photos for readers without WebGL.
const scale = 4
const size = n * scale
const composite = createCanvas(size, size)
const ctx = composite.getContext('2d')
const canopy = scans.map((s, i) => {
  const year = i ? 2021 : 2018
  assert(s.days.every((day) => day.startsWith(String(year))))
  const ground = Buffer.from(s.ground, 'base64')
  const points = Buffer.from(s.points, 'base64')
  const rgb = Buffer.from(photo[i ? 2022 : 2018], 'base64')
  assert.equal(ground.length, 201 * 201 * 2)
  assert.equal(points.length, 150000 * 8)
  assert.equal(rgb.length, n * n * 3)
  for (let k = 0; k < ground.length; k += 2) assert.notEqual(ground.readInt16LE(k), -32768)
  // Local rows increase northwards in these sources. Keep the native signed
  // centimetre arrays for 3D and flip only for the overhead fallback photos.
  save(`wildfire-${year}.bin`, Buffer.concat([ground, rgb, points]))
  const image = createCanvas(n, n)
  const c = image.getContext('2d')
  const pixels = c.createImageData(n, n)
  for (let k = 0; k < n * n; k++) {
    const out = (n - 1 - Math.floor(k / n)) * n + (k % n)
    pixels.data.set(rgb.subarray(3 * k, 3 * k + 3), 4 * out)
    pixels.data[4 * out + 3] = 255
  }
  c.putImageData(pixels, 0, 0)
  crowns[year] = estimate(s, rgb)
  const plan = createCanvas(size, size)
  const map = plan.getContext('2d')
  map.scale(scale, scale)
  map.drawImage(image, 0, 0)
  for (const [east, north, , , diameter] of crowns[year]) {
    map.beginPath()
    map.arc(n / 2 + east, n / 2 - north, diameter / 2, 0, Math.PI * 2)
    map.lineWidth = 0.8
    map.strokeStyle = '#081f36a0'
    map.stroke()
    map.lineWidth = 0.38
    map.strokeStyle = '#ffffffea'
    map.stroke()
  }
  save(`wildfire-${year}.webp`, plan.toBuffer('image/webp', 92))
  const x = (i * size) / 2
  ctx.drawImage(plan, x, 0, size / 2, size, x, 0, size / 2, size)
  return Buffer.from(s.canopy, 'base64')
})
ctx.fillStyle = '#fff'
ctx.fillRect(size / 2 - 1, 0, 2, size)
save('wildfire-crowns.json', JSON.stringify(crowns))
save('wildfire.webp', composite.toBuffer('image/webp', 96))

// The project reader gets georeferenced 20 m summaries of the same paired
// one-metre observations. Keep unobserved pixels out of both denominators.
const origin = proj4('EPSG:3857', site)
function project(east, north) {
  const scale = Math.cos((site[1] * Math.PI) / 180)
  return proj4('EPSG:3857', 'EPSG:4326', [origin[0] + east / scale, origin[1] + north / scale]).map(
    (v) => +v.toFixed(8),
  )
}
// A project reader can switch between dates using the same estimates. Use
// flight-specific IDs because crown matching across dates is not assumed.
for (const [year, trees] of Object.entries(crowns)) {
  const features = trees.map(([east, north, , height, width], index) => {
    const label = `${year} · ${height.toFixed(2)} m`
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: project(east, north) },
      properties: { id: `T${year}-${index}`, height, width, label, labelFr: label.replace('.', ',') },
    }
  })
  save(`wildfire-crowns-${year}.geojson`, JSON.stringify({ type: 'FeatureCollection', features }))
}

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
summary.trees = Object.fromEntries(Object.entries(crowns).map(([year, rows]) => [year, rows.length]))
writeFileSync('wildfire-summary.json', JSON.stringify(summary, null, 2) + '\n')
console.log(site, summary)

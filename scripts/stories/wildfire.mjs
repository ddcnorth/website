// Rebuild the separate four-hectare comparison from the public USGS/USDA
// crops. No fire measurements enter the inventory or its carbon estimate.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import proj4 from 'proj4'

const input = process.argv[2] || '../../../PGMaps/public/data/lidar/plumas'
const read = (name) => JSON.parse(gunzipSync(readFileSync(`${input}/${name}.json.gz`)))
const save = (name, bytes) => writeFileSync('../../assets/stories/forest-inventory/' + name, bytes)
const { scans, site, z } = read('forest')
const { photo, site: photoSite } = read('landscape').tiles.forest
assert.deepEqual(site, photoSite)
assert.equal(z, 1837)
const n = 200
const composite = createCanvas(n, n)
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
  save(`wildfire-${year}.webp`, image.toBuffer('image/webp', 96))
  const x = (i * n) / 2
  ctx.drawImage(image, x, 0, n / 2, n, x, 0, n / 2, n)
  return Buffer.from(s.canopy, 'base64')
})
ctx.fillStyle = '#fff'
ctx.fillRect(n / 2 - 0.5, 0, 1, n)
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
writeFileSync('wildfire-summary.json', JSON.stringify(summary, null, 2) + '\n')
console.log(site, summary)

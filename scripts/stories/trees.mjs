// Optional offline asset step. Bake static silhouettes and the live directional atlas.
// Use the same CPU baker, meshes and spray texture as the SmartImposter road view.
import { bakeCrowns } from './crown-views.mjs'
import { createCanvas } from '@napi-rs/canvas'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const cwd = resolve(process.argv[2] ?? '../../../tech-demo')
const engine = join(cwd, 'vendor/smartimposter-webgpu')
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], {cwd: engine, encoding: 'utf8'}).trim(),
  '9014477077f718a89a961a17ee501f1cdf60db65')
const { shape, views } = await import(pathToFileURL(join(engine, 'overlay/pgmaps/bake.mjs')))
const { models, spray } = JSON.parse(execFileSync(process.execPath, [
  '--import', 'tsx', 'scripts/forestry/smartimposter-models.ts',
], { cwd, maxBuffer: 128 * 1024 * 1024 }))
const ids = ['pine', 'spruce', 'fir', 'douglasFir', 'pine_v1', 'spruce_v1', 'fir_v1', 'douglasFir_v1']
const size = 128
const sheet = createCanvas(size * ids.length, size)
const ctx = sheet.getContext('2d')

for (const [index,id] of ids.entries()) {
  const mesh = shape(models.find(m => m.id === id))
  mesh.resolution = size
  const atlas = views(mesh, spray)
  assert.equal(atlas.size, 12 * size)
  const image = ctx.createImageData(size, size)
  // Cell (9,4) of the hemispherical atlas looks down at approximately 36°.
  // Bake light from the left using the stored surface normals and occlusion.
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const p = (size * 5 - 1 - row) * atlas.size + 9 * size + col
      if (!atlas.cov[p]) continue
      const dst = (row * size + col) * 4
      const [x,y,z] = atlas.nrm.subarray(p * 3, p * 3 + 3)
      const sun = Math.max(0, (-.66 * x + .74 * y + .11 * z) / 127)
      const sky = atlas.visRB[2*p] / 255
      const ao = atlas.aoLeaf[2*p] / 255
      const crownLight = Math.max(0, 1.22 - row / 85 - (col - size / 2) / 44)
      const exposure = (.75 + 1.05 * sun + .45 * sky) * (.68 + .32 * ao) * (.8 + 1.34 * crownLight)
      for (let k = 0; k < 3; k++) image.data[dst+k] = atlas.rgb[p*3+k] * exposure * [1.14, 1.04, .88][k]
      image.data[dst+3] = atlas.cov[p]
    }
  }
  ctx.putImageData(image, index * size, 0)
}
writeFileSync('crowns.png', sheet.toBuffer('image/png'))

bakeCrowns(ids, id => shape(models.find(m => m.id === id)), views, spray)

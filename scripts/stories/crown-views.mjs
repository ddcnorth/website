import { createCanvas } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'

// Each tile shows a tree scaled to unit height and diameter. Runtime applies
// the measured dimensions and transforms the eye direction into that space.
import { layout } from './crown-layout.mjs'
const pixels = 160
const { headings, elevations, columns, span } = layout

// The CPU baker uses a 12 by 12 hemispherical octahedral grid.
function nearest(yaw, pitch) {
  let best = -Infinity,
    frame
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 12; i++) {
      const x = i + j - 11,
        z = i - j,
        y = 11 - Math.abs(x) - Math.abs(z)
      const dot =
        ((x * Math.sin(yaw) + z * Math.cos(yaw)) * Math.cos(pitch) + y * Math.sin(pitch)) /
        Math.hypot(x, y, z)
      if (dot > best) {
        best = dot
        frame = [i, j]
      }
    }
  return frame
}

function normalized(mesh, overhead) {
  const radius = Math.max(...mesh.px.map((x, i) => Math.hypot(x, mesh.pz[i])))
  const y = mesh.py.map((y) => (y - mesh.lo[1]) / (mesh.hi[1] - mesh.lo[1]) - 0.5)
  const x = mesh.px.map((x) => x / (2 * radius)),
    z = mesh.pz.map((z) => z / (2 * radius))
  // The even grid has no sample at its pole. Turn the mesh so the +Z
  // sample is an exact plan view, including its normal and coverage maps.
  return {
    ...mesh,
    resolution: pixels,
    frame: span / 2,
    radius: 1,
    centre: [0, 0, 0],
    lo: [-0.5, -0.5, -0.5],
    hi: [0.5, 0.5, 0.5],
    px: x,
    py: overhead ? z.map((v) => -v) : y,
    pz: overhead ? y : z,
    ny: overhead ? mesh.nz.map((v) => -v) : mesh.ny,
    nz: overhead ? mesh.ny : mesh.nz,
  }
}

export function bakeCrowns(ids, getMesh, views, spray) {
  const sheet = createCanvas(
    pixels * headings * columns,
    pixels * elevations * Math.ceil(ids.length / columns),
  )
  const ctx = sheet.getContext('2d')
  const tile = createCanvas(pixels, pixels),
    brush = tile.getContext('2d')
  for (const [variant, id] of ids.entries()) {
    const mesh = getMesh(id)
    for (const overhead of [false, true]) {
      const atlas = views(normalized(mesh, overhead), spray)
      for (let row = 0; row < elevations; row++) {
        if ((row === elevations - 1) !== overhead) continue
        const pitch = (row * Math.PI) / (2 * (elevations - 1))
        for (let col = 0; col < headings; col++) {
          const yaw = (2 * Math.PI * col) / headings
          const [i, j] = overhead ? [11, 0] : nearest(yaw, pitch)
          const image = brush.createImageData(pixels, pixels)
          for (let v = 0; v < pixels; v++)
            for (let u = 0; u < pixels; u++) {
              const p = ((j + 1) * pixels - 1 - v) * atlas.size + i * pixels + u
              if (!atlas.cov[p]) continue
              const dst = (v * pixels + u) * 4
              const nx = atlas.nrm[p * 3],
                ny = overhead ? atlas.nrm[p * 3 + 2] : atlas.nrm[p * 3 + 1],
                nz = overhead ? -atlas.nrm[p * 3 + 1] : atlas.nrm[p * 3 + 2]
              const sun = Math.max(0, (-0.66 * nx + 0.74 * ny + 0.11 * nz) / 127)
              const sky = atlas.visRB[2 * p] / 255,
                ao = atlas.aoLeaf[2 * p] / 255
              const crown = Math.max(0, 0.5 + (0.5 - v / pixels) * Math.cos(pitch) + 0.25 * Math.sin(pitch))
              const exposure = (0.74 + 1.15 * sun + 0.38 * sky) * (0.72 + 0.28 * ao) * (0.69 + 1.37 * crown)
              for (let k = 0; k < 3; k++)
                image.data[dst + k] = atlas.rgb[3 * p + k] * exposure * [1.14, 1.04, 0.88][k]
              image.data[dst + 3] = atlas.cov[p]
            }
          brush.putImageData(image, 0, 0)
          ctx.save()
          ctx.translate(
            ((variant % columns) * headings + col + 0.5) * pixels,
            (Math.floor(variant / columns) * elevations + row + 0.5) * pixels,
          )
          if (overhead) ctx.rotate(yaw)
          ctx.drawImage(tile, -pixels / 2, -pixels / 2)
          ctx.restore()
        }
      }
    }
  }
  writeFileSync('../../assets/stories/forest-inventory/crown-views.webp', sheet.toBuffer('image/webp', 94))
}

import { BufferGeometry, Vector3 } from 'three'
import { createLocalMesh } from '@pgmaps/geo-toolkit/local-scene'
import { createVegetationLayer } from '@pgmaps/geo-toolkit/vegetationLayer'
import { pairViewport } from './pair-viewport'

// Sample the existing one-metre forest raster on concentric rings. The
// outermost samples follow the exact surveyed footprint, including its edges.
function groundPatch(plot, size, terrain, rgb, datum) {
  const positions = [],
    colors = [],
    indices = []
  const corners = plot.ring.slice(1)
  const steps = 12
  for (let r = 0; r <= steps; r++) {
    const edge = steps * corners.length
    for (let i = 0; i < edge; i++) {
      const k = Math.floor(i / steps)
      const a = corners[k],
        b = corners[(k + 1) % corners.length]
      const along = (axis) => a[axis] + ((b[axis] - a[axis]) * (i % steps)) / steps
      const x = ((along(0) - plot.x) * r) / steps
      const z = ((along(1) - plot.z) * r) / steps
      const sample = Math.floor(plot.z + z) * size + Math.floor(plot.x + x)
      positions.push(x, terrain[sample * 3 + 1] - datum, z)
      colors.push(...rgb.subarray(3 * sample, 3 * sample + 3))
      if (r) {
        const u = r * edge + i,
          v = r * edge + ((i + 1) % edge)
        indices.push(u, v, u - edge)
        if (r > 1) indices.push(u - edge, v, v - edge)
      }
    }
  }
  return createLocalMesh({
    positions: new Float32Array(positions),
    colors: new Uint8Array(colors),
    indices: new Uint16Array(indices),
  })
}

export function comparePlots(host, label, lost, signal, onMoved, data, terrain, colors, texture, variants) {
  const guides = host.querySelectorAll('.mean-line')
  const extent = []
  const stands = data.plots.map((plot) => {
    const peaks = plot.peaks.map((i) => terrain.points[i])
    const datum = peaks.reduce((sum, p) => sum + p.y, 0) / peaks.length
    const trees = peaks.map((p) => ({ ...p, x: p.x - plot.x, y: p.y - datum, z: p.z - plot.z }))
    for (const p of trees) {
      extent.push(
        new Vector3(p.x - p.width / 2, p.y, p.z),
        new Vector3(p.x + p.width / 2, p.y + p.height, p.z),
      )
    }
    const patch = groundPatch(plot, data.size, terrain.positions, colors, datum)
    const vertices = patch.object.geometry.attributes.position
    for (let i = 0; i < vertices.count; i++) extent.push(new Vector3().fromBufferAttribute(vertices, i))
    return [patch, createVegetationLayer(trees, texture, variants)]
  })
  // Fit to the union of both plots. Each half uses the same projection,
  // rotation and scale, with only a horizontal shift of the view centre.
  const bounds = new BufferGeometry().setFromPoints(extent)
  let mounted = false
  return pairViewport(host, label, lost, signal, onMoved, {
    framing: (w, h) => ({
      geometry: bounds,
      width: w / 2,
      height: h,
      offset: new Vector3(230, 370, 900),
      scale: 0.86,
    }),
    render(view) {
      if (!mounted) {
        for (const layer of stands.flat()) view.scene.add(layer.object)
        mounted = true
      }
      const w = host.clientWidth,
        h = host.clientHeight
      view.renderComparison(50, (side) => {
        const left = side === 'left'
        view.camera.setViewOffset(w, h, left ? w / 4 : -w / 4, 0, w, h)
        // The local zero is the mean ground elevation under these peaks.
        const i = left ? 0 : 1
        const [, y] = view.project([0, data.plots[i].height, 0])
        guides[i].style.top = y + 'px'
        guides[i].style.width = Math.min(w * 0.42, view.camera.zoom * 24) + 'px'
        stands.forEach((stand, i) => {
          for (const layer of stand) layer.object.visible = left === (i === 0)
        })
      })
      view.camera.clearViewOffset()
    },
    dispose() {
      for (const layer of stands.flat()) layer.dispose()
      texture.dispose()
      bounds.dispose()
    },
  })
}

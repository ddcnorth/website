import { BufferGeometry, Vector3, Mesh, PlaneGeometry, MeshBasicMaterial, SRGBColorSpace } from 'three'
import { createLocalMesh } from '@pgmaps/geo-toolkit/local-scene'
import { createVegetationLayer } from '@pgmaps/geo-toolkit/vegetationLayer'
import { pairViewport } from './pair-viewport'
import { layout, variants } from './crown-layout.mjs'
import { ease } from './ground-scroll.mjs'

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

export function comparePlots(host, label, lost, signal, onMoved, data, terrain, colors, texture, plan) {
  // Tall, narrow crowns need fine vertical texture detail at close range.
  texture.anisotropy = 8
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
    return [patch, createVegetationLayer(trees, texture, variants, layout)]
  })
  // Fit to the union of both plots. Each half uses the same projection,
  // rotation and scale, with only a horizontal shift of the view centre.
  const bounds = new BufferGeometry().setFromPoints(extent)

  const [a, b] = data.plots
  const centreX = (a.x + b.x) / 2,
    centreZ = (a.z + b.z) / 2
  const offsets = data.plots.map((plot) => new Vector3(plot.x - centreX, 0, plot.z - centreZ))
  const n = data.size
  plan.colorSpace = SRGBColorSpace
  const map = new Mesh(
    new PlaneGeometry(n, n),
    new MeshBasicMaterial({ map: plan, transparent: true, depthWrite: false }),
  )
  map.rotation.x = -Math.PI / 2
  map.position.set(n / 2 - centreX, 80, n / 2 - centreZ)
  const outlines = host.querySelectorAll('.timber-outline')
  const labels = host.querySelectorAll('.timber-label')
  const split = 0.58
  const zero = new Vector3()
  let mounted = false
  return pairViewport(host, label, lost, signal, onMoved, {
    framing: (w, h) => ({
      geometry: bounds,
      width: w / 2,
      height: h,
      offset: new Vector3(230, 370, 900),
      scale: 0.86,
    }),
    // First frame the whole survey, then the union of the two footprints.
    // At the split both projected centres still match their map positions.
    pose(progress, home, w, h) {
      const pair = Math.min(w / 100, h / 106)
      if (progress < split) {
        const t = ease(progress / 0.49)
        const start = (0.91 * Math.min(w, h)) / n
        // Interpolate in screen space so the western plot stays in frame.
        const zoom = start * (pair / start) ** t
        const target = new Vector3(map.position.x, 0, map.position.z).multiplyScalar(((1 - t) * start) / zoom)
        return { target, tilt: 0, azimuth: 0, zoom }
      }
      const t = ease((progress - split) / (1 - split))
      return {
        target: zero.clone().lerp(home.target, t),
        tilt: home.tilt * t,
        azimuth: home.azimuth * t,
        zoom: pair * (home.zoom / pair) ** t,
      }
    },
    render(view, ratio, progress) {
      if (!mounted) {
        view.scene.add(map)
        for (const layer of stands.flat()) view.scene.add(layer.object)
        mounted = true
      }
      const w = host.clientWidth,
        h = host.clientHeight
      const zoom = view.camera.zoom
      map.visible = progress < split
      if (map.visible) {
        map.material.opacity = 1 - ease((progress - 0.41) / (split - 0.41))
        stands.forEach((stand, i) => {
          for (const layer of stand) {
            layer.object.position.copy(offsets[i])
            layer.object.visible = map.material.opacity < 1
          }
        })
        view.render()
        data.plots.forEach((plot, i) => {
          const at = (x, z) => view.project([x - centreX, 0, z - centreZ])
          outlines[i].setAttribute('points', plot.ring.map(([x, z]) => at(x, z).join(',')).join(' '))
          const [x, y] = at(plot.x, plot.z)
          labels[i].style.left = Math.min(w - 32, Math.max(32, x)) + 'px'
          labels[i].style.top = Math.max(28, y - 12 * zoom - 8) + 'px'
          labels[i].hidden = x < 0 || y < 0 || x > w || y > h
        })
        return
      }
      const t = ease((progress - split) / (1 - split))
      view.camera.updateMatrixWorld()
      view.renderComparison(50, (side) => {
        const i = side === 'left' ? 0 : 1
        const dx = offsets[i].x * zoom * (1 - t) + (((i ? 1 : -1) * w) / 4) * t
        const dy = offsets[i].z * zoom * (1 - t)
        view.camera.setViewOffset(w, h, -dx, -dy, w, h)
        // The local zero is the mean ground elevation under these peaks.
        const [, y] = view.project([0, data.plots[i].height, 0])
        guides[i].style.top = y + 'px'
        guides[i].style.width = Math.min(w * 0.42, zoom * 24) + 'px'
        stands.forEach((stand, j) => {
          for (const layer of stand) {
            layer.object.position.copy(zero)
            layer.object.visible = i === j
          }
        })
      })
      view.camera.clearViewOffset()
    },
    dispose() {
      for (const layer of stands.flat()) layer.dispose()
      map.geometry.dispose()
      map.material.dispose()
      plan.dispose()
      texture.dispose()
      bounds.dispose()
    },
  })
}

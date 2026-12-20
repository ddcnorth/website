import { MOUSE, TOUCH, Vector3 } from 'three'
import { createLocalScene, createLocalSurface } from '@pgmaps/geo-toolkit/local-scene'
import { terrainGrid, contourMaterial } from './terrain-grid'

// The route and surface share metre coordinates, with south pointing along +Z.
// Collapse the canopy into the very same grid before drawing ground contours.
export async function createAccess(host, root, label, fail, signal, setMoved, data) {
  const response = await fetch(root + 'terrain.bin', { signal })
  if (!response.ok) throw new Error('Missing terrain')
  const source = new DataView(await response.arrayBuffer())
  signal.throwIfAborted()
  const n = data.extent / 2
  if (source.byteLength !== n * n * 7) throw new Error('Incomplete terrain')
  const ground = (i) => source.getUint16(7 * i, true) / 100
  const { positions, indices } = terrainGrid(n, ground)
  const colors = new Uint8Array(positions.length)
  const tops = new Float32Array(n * n)
  for (let i = 0; i < tops.length; i++) {
    positions[i * 3] *= 2
    positions[i * 3 + 2] *= 2
    tops[i] = ground(i) + source.getUint16(7 * i + 2, true) / 100
    for (let c = 0; c < 3; c++) colors[i * 3 + c] = source.getUint8(7 * i + 4 + c)
  }
  let frame,
    poses,
    stage = 0,
    expanded = false
  const view = createLocalScene({ label, onChange: queue, maxTilt: 1.3 })
  const { canvas, controls, camera } = view
  const surface = createLocalSurface({ positions, indices, colors }, tops)
  const material = contourMaterial(host, signal, queue, 700, 5, 25)
  surface.object.material = material
  view.scene.add(surface.object)
  host.append(canvas)
  const route = host.querySelector('svg')
  const ends = route.querySelectorAll('circle')
  const tags = host.querySelectorAll('.road-label')
  const endpoints = [data.stations[0], data.stations.at(-1)].map((s) => {
    const index = Math.floor(s.y / 2) * n + Math.floor(s.x / 2)
    return { s, crown: tops[index] - ground(index) }
  })
  const lines = route.querySelectorAll('path')
  function queue() {
    if (frame || signal.aborted) return
    frame = requestAnimationFrame(() => {
      frame = 0
      view.render()
      // Keep each endpoint pinned to its patch of canopy as it settles.
      endpoints.forEach(({ s, crown }, i) => {
        const [x, y] = view.project([s.x, s.design - 700 + crown * Math.max(0, 1 - stage / 0.6), s.y])
        ends[i].setAttribute('cx', x)
        ends[i].setAttribute('cy', y)
        tags[i].style.left = x + 'px'
        tags[i].style.top = y + 'px'
      })
      const reveal = Math.min(1, Math.max(0, (stage - 0.6) / 0.4))
      if (reveal > 0) {
        const points = data.stations.map((s) => view.project([s.x, s.design - 700, s.y]))
        for (const line of lines) line.setAttribute('d', 'M' + points.join('L'))
      }
      for (const line of lines) line.style.strokeDasharray = reveal + ' 2'
    })
  }
  controls.mouseButtons.LEFT = MOUSE.ROTATE
  controls.mouseButtons.RIGHT = MOUSE.PAN
  controls.touches.ONE = TOUCH.ROTATE
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!expanded && !e.ctrlKey && !e.metaKey) e.stopImmediatePropagation()
    },
    { signal, capture: true, passive: true },
  )
  canvas.addEventListener('webglcontextlost', fail, { signal })
  controls.addEventListener('start', () => setMoved(true))
  function seek(t) {
    stage = t
    if (!poses) return
    surface.seek(Math.max(0, 1 - t / 0.6), colors, 0)
    material.uniforms.amount.value = Math.min(1, Math.max(0, (t - 0.42) / 0.26))
    view.seek(poses, t)
    setMoved(false)
    queue()
  }
  function size() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    material.uniforms.ratio.value = Math.min(devicePixelRatio, 2)
    view.resize(w, h, material.uniforms.ratio.value)
    camera.position.copy(controls.target).add(new Vector3(0, 1000, 700))
    const zoom = (0.89 * Math.min(w, h)) / data.extent
    const centre = { cx: w / 2, cy: h / 2 }
    poses = [
      { ...centre, target: new Vector3(n, 87, n), tilt: 0.89, azimuth: 0.5, zoom: zoom / 1.36 },
      { ...centre, target: new Vector3(n, 75, n), tilt: 0.16, azimuth: 0, zoom },
    ]
    controls.minZoom = zoom * 0.35
    controls.maxZoom = zoom * 8
    seek(stage)
  }
  const resize = new ResizeObserver(size)
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      surface.dispose()
      view.dispose()
    },
    { once: true },
  )
  resize.observe(host)
  size()
  return {
    seek,
    update(full) {
      expanded = full
      canvas.style.touchAction = full ? 'none' : 'pan-y'
    },
    zoom(dir) {
      view.focus(controls.target.clone(), camera.zoom * 1.4 ** dir)
      setMoved(true)
    },
    reset: () => seek(stage),
  }
}

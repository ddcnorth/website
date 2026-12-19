import { MOUSE, TOUCH, TextureLoader, Vector3 } from 'three'
import { createLocalMesh, createLocalScene } from '@pgmaps/geo-toolkit/local-scene'
import {
  surfaces,
  sampleAt,
  stackAngle,
  stackTilt,
  stackSpacing,
  stackWidth,
  surfaceGrid,
} from './surface-grid.mjs'
import { createVegetationLayer } from '@pgmaps/geo-toolkit/vegetationLayer'

// Read the fixed-width survey export from survey.mjs. The site supplies local
// metres, colours and sprites. The toolkit owns the camera, meshes and layers.
function unpack(buffer, n, variants) {
  const cells = n * n
  const raw = new DataView(buffer)
  const xyz = new Float32Array(cells * 3)
  const triangles = new Uint32Array(6 * (n - 1) ** 2)
  const elevation = (i) => raw.getUint16(i * 2, true) / 100
  let offset = 0
  for (let i = 0; i < cells; i++) {
    const col = i % n,
      row = Math.floor(i / n)
    xyz.set([col + 0.5, elevation(i), row + 0.5], i * 3)
    if (col + 1 < n && row + 1 < n) {
      triangles.set([i, i + n, i + 1, i + 1, i + n, i + n + 1], offset)
      offset += 6
    }
  }
  const points = []
  if (!variants) return { positions: xyz, indices: triangles }
  for (let i = cells * 2; i < buffer.byteLength; i += 10) {
    const at = (j) => raw.getUint16(i + j, true)
    const x = at(0) / 100,
      z = at(2) / 100
    const cell = Math.min(n - 1, Math.floor(z)) * n + Math.min(n - 1, Math.floor(x))
    points.push({
      x,
      z,
      y: elevation(cell),
      height: at(4) / 100,
      width: at(6) / 100,
      shaded: at(8) >= variants,
      variant: at(8) % variants,
    })
  }
  return { positions: xyz, indices: triangles, points }
}

async function load(root, name, signal) {
  const response = await fetch(root + name, { signal })
  if (!response.ok) throw new Error(name)
  return response.arrayBuffer()
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Begin from the visible survey grid, including a reader's pan and zoom.
function lift(view, final, plan, width, height, size) {
  if (reduced()) return view.move(final, 0)
  const { controls } = view
  const centre = plan?.centre ?? [size / 2, size / 2]
  view.move(
    {
      target: new Vector3(centre[0], final.target.y, centre[1]),
      tilt: 0,
      azimuth: plan?.angle ?? 0,
      // Leave space for the diagonal of a fitted map as the camera turns.
      zoom: plan?.moved ? plan.zoom : Math.min(width / (size * 1.38), height / (size * 1.31)),
    },
    0,
  )
  // Let a gesture interrupt the toolkit's move without leaving rotation locked.
  controls.enableRotate = true
  controls.maxPolarAngle = Math.PI / 2
  view.move(final, 1450)
}

export async function createForest(host, data, label, lost, signal, plan) {
  const root = data.root
  const binary = (name) => load(root, name, signal)
  const loader = new TextureLoader()
  const [terrain, bareColors, forestColors, trees, cover] = await Promise.all([
    binary('terrain.bin'),
    binary('bare.rgb'),
    binary('forest.rgb'),
    loader.loadAsync(root + 'trees.webp'),
    loader.loadAsync(root + 'cover.webp'),
  ])
  signal.throwIfAborted()
  const variants = (trees.image.width * 2) / trees.image.height
  const { positions, indices, points } = unpack(terrain, data.size, variants)
  const parts = []
  let frame = 0,
    split = 50,
    peaksOnly = false,
    fit = 0,
    lastWidth = 0,
    lastHeight = 0
  const view = createLocalScene({ label, onChange: queue, minTilt: 0.33, maxTilt: 1.33 })
  const { canvas, controls } = view
  const resize = new ResizeObserver(size)
  function destroy() {
    resize.disconnect()
    cancelAnimationFrame(frame)
    canvas.removeEventListener('webglcontextlost', lost)
    for (const layer of parts) layer.dispose()
    trees.dispose()
    cover.dispose()
    view.dispose()
  }
  signal.addEventListener('abort', destroy, { once: true })
  canvas.addEventListener('webglcontextlost', lost)
  controls.mouseButtons.LEFT = MOUSE.ROTATE
  controls.mouseButtons.RIGHT = MOUSE.PAN
  controls.touches.ONE = TOUCH.ROTATE
  controls.touches.TWO = TOUCH.DOLLY_PAN
  controls.enableZoom = false
  controls.addEventListener('start', () => {
    controls.minPolarAngle = 0.33
  })
  function add(part) {
    parts.push(part)
    view.scene.add(part.object)
    return part.object
  }
  const bare = add(createLocalMesh({ positions, indices, colors: new Uint8Array(bareColors) }))
  const ground = add(createLocalMesh({ positions, indices, colors: new Uint8Array(forestColors) }))
  const crowns = add(createVegetationLayer(points.slice(0, data.trees.length), trees, variants))
  const lower = add(createVegetationLayer(points.slice(data.trees.length), cover, variants))
  function draw() {
    frame = 0
    if (!fit) return
    data.reading.pose = {
      target: controls.target.toArray(),
      scale: view.camera.zoom / fit,
      tilt: controls.getPolarAngle(),
      azimuth: controls.getAzimuthalAngle(),
    }
    view.renderComparison(split, (side) => {
      const left = side === 'left'
      bare.visible = !(left || peaksOnly)
      ground.visible = crowns.visible = !bare.visible
      lower.visible = left
    })
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function reset(animate = false) {
    const width = host.clientWidth,
      height = host.clientHeight
    if (!width || !height) return
    view.setPlan(false)
    fit = view.frame(bare.geometry, { width, height, offset: new Vector3(410, 575, 710) }) * 0.87
    controls.minZoom = fit * 0.55
    controls.maxZoom = fit * 12
    const home = {
      target: controls.target.clone().add(new Vector3(0, 10, 0)),
      zoom: fit,
      tilt: controls.getPolarAngle(),
      azimuth: controls.getAzimuthalAngle(),
    }
    if (animate) lift(view, home, plan, width, height, data.size)
    else view.move(home, 0)
    queue()
  }
  function size() {
    const width = host.clientWidth,
      height = host.clientHeight
    if (!width || !height) return
    if (width === lastWidth && height === lastHeight) return
    const first = !lastWidth
    lastWidth = width
    lastHeight = height
    const pose = data.reading.pose
    view.resize(width, height, Math.min(window.devicePixelRatio, 2))
    const animate = first && (!!plan || !pose)
    reset(animate)
    if (pose && !animate)
      view.move({ ...pose, target: new Vector3().fromArray(pose.target), zoom: pose.scale * fit }, 0)
  }
  host.append(canvas)
  resize.observe(host)
  size()
  return {
    reset: () => reset(),
    replay: () => reset(true),
    zoom: (factor) => view.focus(controls.target.clone(), view.camera.zoom * factor),
    compare(percent, peaks, expanded) {
      controls.enableZoom = expanded
      if (split === percent && peaksOnly === peaks) return
      split = percent
      peaksOnly = peaks
      queue()
    },
  }
}

// The same toolkit camera, indexed terrain and metre grid as the forest.
// Only the gaps between surfaces are artificial. Each elevation stays at 1:1.
export async function createSurfaces(host, data, label, lost, signal, plan, select) {
  const n = data.size
  const [terrain, heights, bare] = await Promise.all(
    ['terrain.bin', 'height.bin', 'bare.rgb'].map((name) => load(data.root, name, signal)),
  )
  signal.throwIfAborted()
  const { positions, indices } = unpack(terrain, n)
  const groundData = new DataView(terrain)
  const heightData = new DataView(heights)
  const ground = Uint32Array.from({ length: n * n }, (_, i) => groundData.getUint16(i * 2, true) + 90000)
  const canopy = Uint16Array.from({ length: n * n }, (_, i) => heightData.getUint16(i * 2, true))
  let frame = 0,
    width = 0,
    height = 0,
    selected
  const layers = surfaces.map((name) => {
    const { y, colors } = surfaceGrid(name, ground, canopy, n, new Uint8Array(bare))
    const xyz = positions.slice()
    for (let i = 0; i < y.length; i++) xyz[i * 3 + 1] = y[i]
    return createLocalMesh({ positions: xyz, colors, indices })
  })
  const view = createLocalScene({ label, onChange: queue })
  const { canvas, controls } = view
  controls.enabled = false
  canvas.style.touchAction = 'pan-y'
  for (const layer of layers) view.scene.add(layer.object)
  const markers = [...host.querySelectorAll(':scope > .sample-marker')]
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw() {
    frame = 0
    if (!width || !height) return
    const t = Math.min(1, controls.getPolarAngle() / stackTilt)
    const spread = Math.max(0, (t - 0.45) / 0.55)
    layers.forEach(({ object }, i) => {
      object.visible = i === 0 || spread > 0
      object.position.y = ((1 - i) * stackSpacing * spread) / Math.sin(stackTilt)
    })
    view.render()
    markers.forEach((dot, i) => {
      dot.hidden = t < 0.98 || !selected
      if (dot.hidden) return
      const [x, z] = selected
      const { object } = layers[i]
      const y = object.geometry.attributes.position.getY(z * n + x)
      const [u, v] = view.project([x + 0.5, y + object.position.y, z + 0.5])
      dot.style.left = u + 'px'
      dot.style.top = v + 'px'
    })
  }
  function mark(point) {
    selected = point
    queue()
    return sampleAt(ground, canopy, point[1] * n + point[0])
  }
  function pick(event) {
    const x = event.offsetX,
      y = event.offsetY
    for (const { object } of layers) {
      if (!object.visible) continue
      const hit = view.pick(object, x, y)
      if (!hit) continue
      select([Math.floor(hit.x), Math.floor(hit.z)])
      break
    }
  }
  function pose() {
    return {
      target: new Vector3(n / 2, 0, n / 2),
      tilt: stackTilt,
      azimuth: stackAngle,
      zoom: Math.min(width / stackWidth, height / (3 * stackSpacing)),
    }
  }
  function replay() {
    lift(view, pose(), plan, width, height, n)
  }
  function size() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h || (w === width && h === height)) return
    const first = !width
    width = w
    height = h
    view.resize(w, h, Math.min(2, devicePixelRatio))
    if (first) {
      // Establish the camera's orbit distance once before moving to plan.
      view.frame(layers[0].object.geometry, { width, height, offset: new Vector3(0, 700, 700) })
      replay()
    } else view.move(pose(), 0)
  }
  const observer = new ResizeObserver(size)
  host.append(canvas)
  canvas.addEventListener('click', pick)
  canvas.addEventListener('webglcontextlost', lost)
  signal.addEventListener(
    'abort',
    () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      canvas.removeEventListener('click', pick)
      canvas.removeEventListener('webglcontextlost', lost)
      for (const layer of layers) layer.dispose()
      view.dispose()
    },
    { once: true },
  )
  size()
  observer.observe(host)
  return { mark, replay }
}

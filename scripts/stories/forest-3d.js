import { MOUSE, TOUCH, TextureLoader, Vector3 } from 'three'
import { createLocalMesh, createLocalScene } from '@pgmaps/geo-toolkit/local-scene'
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

export async function createForest(host, data, label, lost, signal) {
  const root = data.root
  const binary = async (name) => {
    const response = await fetch(root + name, { signal })
    if (!response.ok) throw new Error(name)
    return response.arrayBuffer()
  }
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
  function reset() {
    const width = host.clientWidth,
      height = host.clientHeight
    if (!width || !height) return
    fit = view.frame(bare.geometry, { width, height, offset: new Vector3(410, 575, 710) }) * 0.87
    controls.minZoom = fit * 0.55
    controls.maxZoom = fit * 12
    view.focus(controls.target.clone().add(new Vector3(0, 10, 0)), fit)
    queue()
  }
  function size() {
    const width = host.clientWidth,
      height = host.clientHeight
    if (!width || !height) return
    if (width === lastWidth && height === lastHeight) return
    lastWidth = width
    lastHeight = height
    const pose = data.reading.pose
    view.resize(width, height, Math.min(window.devicePixelRatio, 2))
    reset()
    if (pose) view.move({ ...pose, target: new Vector3().fromArray(pose.target), zoom: pose.scale * fit }, 0)
  }
  host.append(canvas)
  resize.observe(host)
  size()
  return {
    reset,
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

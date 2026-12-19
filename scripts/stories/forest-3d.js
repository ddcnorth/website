import { ease, liftStart, mapEnd } from './ground-scroll.mjs'
import { MOUSE, TOUCH, TextureLoader, Vector3 } from 'three'
import { createLocalMesh, createLocalScene } from '@pgmaps/geo-toolkit/local-scene'
import {
  surfaces,
  level,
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

// One toolkit scene stays mounted while the reader moves between the map,
// the forest comparison and the three survey surfaces. Each pose is a pure
// function of the scroll position and the reader's two editable cameras.
export async function createForest(host, data, label, lost, signal, flatPose, select) {
  const root = data.root
  const binary = (name) => load(root, name, signal)
  const loader = new TextureLoader()
  const [terrain, heights, bareColors, forestColors, trees, cover] = await Promise.all([
    binary('terrain.bin'),
    binary('height.bin'),
    binary('bare.rgb'),
    binary('forest.rgb'),
    loader.loadAsync(root + 'trees.webp'),
    loader.loadAsync(root + 'cover.webp'),
  ])
  signal.throwIfAborted()
  const n = data.size
  const variants = (trees.image.width * 2) / trees.image.height
  const { positions, indices, points } = unpack(terrain, n, variants)
  const groundData = new DataView(terrain)
  const heightData = new DataView(heights)
  const ground = Uint32Array.from({ length: n * n }, (_, i) => groundData.getUint16(i * 2, true) + 90000)
  const canopy = Uint16Array.from({ length: n * n }, (_, i) => heightData.getUint16(i * 2, true))
  const relief = host.parentElement
  const comparison = relief.querySelector('.reveal')
  const stage = relief.querySelector('.surface-canvas')
  const markers = [...stage.querySelectorAll(':scope > .sample-marker')]
  // Labels and sampling become available once the layers clear their text column.
  const sampleStart = 1.72
  const view = createLocalScene({ label, onChange: queue, minTilt: 0.33, maxTilt: stackTilt })
  const { canvas, controls, camera } = view
  const parts = []
  function add(part) {
    parts.push(part)
    view.scene.add(part.object)
    return part.object
  }
  const bareRGB = new Uint8Array(bareColors)
  const bare = add(createLocalMesh({ positions, indices, colors: bareRGB }))
  const floor = add(createLocalMesh({ positions, indices, colors: new Uint8Array(forestColors) }))
  const crowns = add(createVegetationLayer(points.slice(0, data.trees.length), trees, variants))
  const lower = add(createVegetationLayer(points.slice(data.trees.length), cover, variants))
  // All three meshes start on the same measured ground. Interpolate only
  // the visual positions. Readouts always use the unmodified survey arrays.
  const levels = surfaces.map((name) => {
    const { y, colors } = surfaceGrid(name, ground, canopy, n, bareRGB)
    const mesh = add(createLocalMesh({ positions: positions.slice(), indices, colors: colors.slice() }))
    mesh.frustumCulled = false
    return { mesh, y, colors }
  })
  // Terrain vertices use the same 900 m datum as terrain.bin.
  const base = -level('ground', 900)
  let spread = -1
  function separate(amount) {
    if (spread === amount) return
    const tint = ease(amount * 4)
    for (const [i, { mesh, y, colors }] of levels.entries()) {
      const { position, color } = mesh.geometry.attributes
      mesh.position.y = ((1 - i) * stackSpacing * amount) / Math.sin(stackTilt)
      if (i < 2) {
        for (let j = 0; j < y.length; j++) {
          const k = 3 * j + 1
          position.array[k] = positions[k] + (y[j] + base - positions[k]) * amount
        }
        position.needsUpdate = true
      }
      if (i === 0 && (tint < 1 || spread < 0.25)) {
        for (let j = 0; j < colors.length; j++) color.array[j] = bareRGB[j] + (colors[j] - bareRGB[j]) * tint
        color.needsUpdate = true
      }
      // Raycasting uses the mesh bounds at the selected stage.
      mesh.geometry.boundingBox = null
      mesh.geometry.boundingSphere = null
    }
    spread = amount
  }
  let frame = 0,
    width = 0,
    height = 0,
    selected,
    progress = -1
  let home,
    forest,
    stack,
    split = 50,
    peaksOnly = false
  const resize = new ResizeObserver(size)
  controls.mouseButtons.LEFT = MOUSE.ROTATE
  controls.mouseButtons.RIGHT = MOUSE.PAN
  controls.touches.ONE = TOUCH.ROTATE
  controls.touches.TWO = TOUCH.DOLLY_PAN
  controls.enableZoom = false
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw() {
    frame = 0
    if (!width || progress <= 0) return
    const stacked = progress > liftStart
    if (progress === 1) {
      forest = {
        ...forest,
        target: controls.target.clone(),
        tilt: controls.getPolarAngle(),
        azimuth: controls.getAzimuthalAngle(),
        zoom: camera.zoom,
      }
      data.reading.pose = {
        target: forest.target.toArray(),
        tilt: forest.tilt,
        azimuth: forest.azimuth,
        scale: forest.zoom / home.zoom,
      }
    }
    for (const { mesh } of levels) mesh.visible = stacked
    if (stacked) {
      bare.visible = floor.visible = crowns.visible = lower.visible = false
      separate(ease((progress - liftStart) / (2 - liftStart)))
      view.render()
    } else {
      // Sweep to bare ground before lifting the height grid from the terrain.
      const reveal = ease((progress - mapEnd) / (0.5 - mapEnd))
      const sweep = ease((progress - 1.06) / (liftStart - 1.06))
      // When comparing tall crowns, clear the right side before switching its material.
      const right = peaksOnly && sweep < 0.4
      let percent = 100 + (split - 100) * reveal
      if (peaksOnly) percent += (100 - percent) * ease(sweep / 0.4)
      percent *= 1 - (peaksOnly ? ease((sweep - 0.4) / 0.6) : sweep)
      view.renderComparison(percent, (side) => {
        const left = side === 'left'
        bare.visible = !(left || right)
        floor.visible = crowns.visible = !bare.visible
        lower.visible = left
      })
    }
    markers.forEach((dot, i) => {
      dot.hidden = progress < sampleStart || !selected
      if (dot.hidden) return
      const [x, z] = selected
      const { mesh } = levels[i]
      const y = mesh.geometry.attributes.position.getY(z * n + x)
      const [u, v] = view.project([x + 0.5, y + mesh.position.y, z + 0.5])
      dot.style.left = u - stack.left + 'px'
      dot.style.top = v - stack.top + 'px'
    })
  }

  function seek(value, force = false) {
    if (progress === value && !force) return
    progress = value
    if (!width || value < 0) return
    relief.style.setProperty('--plan-alpha', 1 - ease(value / mapEnd))
    relief.style.setProperty('--scene-alpha', ease(value / mapEnd))
    controls.enabled = value > 0.5 && value < 1.06
    relief.toggleAttribute('data-comparing', controls.enabled)
    relief.toggleAttribute('data-sampling', value >= sampleStart)
    canvas.style.touchAction = controls.enabled ? 'none' : 'pan-y'
    if (!value) return
    const plan = flatPose.current
    const [x, z] = plan?.centre ?? [n / 2, n / 2]
    const overhead = {
      target: new Vector3(x, base, z),
      tilt: 0,
      azimuth: plan?.angle ?? 0,
      zoom: plan?.zoom ?? Math.min(width, height) / n,
      cx: width / 2,
      cy: height / 2,
    }
    const a = value <= 1 ? overhead : forest
    const b = value <= 1 ? forest : stack
    const t = value <= 1 ? value : value - 1
    const lerp = (from, to) => from + (to - from) * t
    const turn = b.azimuth - a.azimuth
    controls.minZoom = value === 1 ? home.zoom * 0.55 : 0
    controls.maxZoom = value === 1 ? home.zoom * 12 : Infinity
    camera.setViewOffset(
      width,
      height,
      width / 2 - lerp(a.cx, b.cx),
      height / 2 - lerp(a.cy, b.cy),
      width,
      height,
    )
    view.move(
      {
        target: a.target.clone().lerp(b.target, t),
        zoom: a.zoom * (b.zoom / a.zoom) ** t,
        tilt: lerp(a.tilt, b.tilt),
        azimuth: a.azimuth + Math.atan2(Math.sin(turn), Math.cos(turn)) * t,
      },
      0,
    )
  }
  function size() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    width = w
    height = h
    view.resize(w, h, Math.min(devicePixelRatio, 2))
    view.setPlan(false)
    const fit =
      view.frame(bare.geometry, {
        width: comparison.clientWidth,
        height: comparison.clientHeight,
        offset: new Vector3(410, 575, 710),
      }) * 0.87
    home = {
      target: controls.target.clone().add(new Vector3(0, 10, 0)),
      tilt: controls.getPolarAngle(),
      azimuth: controls.getAzimuthalAngle(),
      zoom: fit,
      cx: w / 2,
      cy: comparison.clientHeight / 2,
    }
    const pose = data.reading.pose
    forest = pose
      ? { ...home, ...pose, target: new Vector3().fromArray(pose.target), zoom: pose.scale * fit }
      : home
    const box = host.getBoundingClientRect(),
      rect = stage.getBoundingClientRect()
    const left = rect.left - box.left,
      top = rect.top - box.top
    stack = {
      left,
      top,
      target: new Vector3(n / 2, base, n / 2),
      tilt: stackTilt,
      azimuth: stackAngle,
      zoom: Math.min(rect.width / stackWidth, rect.height / (3 * stackSpacing)),
      cx: left + rect.width / 2,
      cy: top + rect.height / 2,
    }
    seek(progress, true)
  }
  function pick(event) {
    if (progress < sampleStart) return
    for (const { mesh } of levels) {
      const hit = view.pick(mesh, event.offsetX, event.offsetY)
      if (!hit) continue
      select([Math.floor(hit.x), Math.floor(hit.z)])
      break
    }
  }
  host.append(canvas)
  canvas.addEventListener('click', pick)
  canvas.addEventListener('webglcontextlost', lost)
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect()
      for (const dot of markers) dot.hidden = true
      cancelAnimationFrame(frame)
      canvas.removeEventListener('click', pick)
      canvas.removeEventListener('webglcontextlost', lost)
      for (const part of parts) part.dispose()
      trees.dispose()
      cover.dispose()
      view.dispose()
    },
    { once: true },
  )
  for (const node of [host, comparison, stage]) resize.observe(node)
  size()
  return {
    seek,
    reset() {
      forest = home
      seek(progress, true)
    },
    zoom: (factor) => view.focus(controls.target.clone(), camera.zoom * factor),
    mark(point) {
      selected = point
      queue()
      return sampleAt(ground, canopy, point[1] * n + point[0])
    },
    compare(percent, peaks, expanded) {
      controls.enableZoom = expanded
      if (split === percent && peaksOnly === peaks) return
      split = percent
      peaksOnly = peaks
      queue()
    },
  }
}

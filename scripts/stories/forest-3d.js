export { createAccess } from './access-scene'
import { layout, variants } from './crown-layout.mjs'
import { comparePlots } from './timber-scene'
import { terrainGrid, contourMaterial } from './terrain-grid'
export { createWildfire } from './wildfire-scene'
import { ease, layerTransition, mapEnd } from './ground-scroll.mjs'
import {
  ConstantAlphaFactor,
  CustomBlending,
  MOUSE,
  NoBlending,
  OneMinusConstantAlphaFactor,
  TOUCH,
  TextureLoader,
  Vector3,
} from 'three'
import { createLocalScene, createLocalSurface } from '@pgmaps/geo-toolkit/local-scene'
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

// Both toolkit shaders output opaque fragments. Blend just the visible
// fragments in depth order, retaining the atlas cutouts and depth testing.
function fade(mesh, amount) {
  mesh.visible = amount > 0
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  material.blending = amount === 1 ? NoBlending : CustomBlending
  material.blendSrc = ConstantAlphaFactor
  material.blendDst = OneMinusConstantAlphaFactor
  material.blendAlpha = amount
}

// Read the fixed-width survey export from survey.mjs. The site supplies local
// metres, colours and sprites. The toolkit owns the camera, meshes and layers.
function unpack(buffer, n, variants) {
  const cells = n * n
  const raw = new DataView(buffer)
  const elevation = (i) => raw.getUint16(i * 2, true) / 100
  const grid = terrainGrid(n, elevation)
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
  return { ...grid, points }
}

async function load(root, name, signal) {
  const response = await fetch(root + name, { signal })
  if (!response.ok) throw new Error(name)
  return response.arrayBuffer()
}

export async function createTimber(host, root, label, lost, signal, onMoved, data) {
  const [terrain, rgb, texture, plan] = await Promise.all([
    load(root, 'terrain.bin', signal),
    load(root, 'forest.rgb', signal),
    new TextureLoader().loadAsync(root + 'crown-views.webp'),
    new TextureLoader().loadAsync(data.plan),
  ])
  signal.throwIfAborted()
  const grid = unpack(terrain, data.size, variants)
  return comparePlots(host, label, lost, signal, onMoved, data, grid, new Uint8Array(rgb), texture, plan)
}

// One toolkit scene stays mounted while the reader moves between the map,
// the forest comparison and the three survey surfaces. Each pose is a pure
// function of the scroll position and the reader's two editable cameras.
export async function createForest(host, data, label, lost, signal, { select, inspect, onScale, onMoved }) {
  const root = data.root
  const binary = (name) => load(root, name, signal)
  const loader = new TextureLoader()
  const [terrain, heights, bareColors, forestColors, planColors, trees] = await Promise.all([
    binary('terrain.bin'),
    binary('height.bin'),
    binary('bare.rgb'),
    binary('forest.rgb'),
    binary('plan.rgb'),
    loader.loadAsync(root + 'crown-views.webp'),
  ])
  signal.throwIfAborted()
  const n = data.size
  const { positions, indices, points } = unpack(terrain, n, variants)
  const groundData = new DataView(terrain)
  const heightData = new DataView(heights)
  const ground = Uint32Array.from({ length: n * n }, (_, i) => groundData.getUint16(i * 2, true) + 90000)
  const canopy = Uint16Array.from({ length: n * n }, (_, i) => heightData.getUint16(i * 2, true))
  const relief = host.parentElement
  const comparison = relief.querySelector('.reveal')
  const stage = relief.querySelector('.surface-canvas')
  const markers = [...stage.querySelectorAll(':scope > .sample-marker')]
  const view = createLocalScene({ label, onChange: queue, minTilt: 0.33, maxTilt: stackTilt })
  const { canvas, controls, camera } = view
  const parts = []
  function add(part) {
    parts.push(part)
    view.scene.add(part.object)
    return part.object
  }
  const bareRGB = new Uint8Array(bareColors)
  const planRGB = new Uint8Array(planColors)
  const terrainLayer = createLocalSurface({ positions, indices, colors: new Uint8Array(forestColors) })
  const floor = add(terrainLayer)
  const contours = contourMaterial(host, signal, queue, 900, 1, 5)
  const imagery = floor.material
  // Keep the contour side at full strength while the forest side changes.
  const planContours = contours.clone()
  planContours.uniforms = { ...contours.uniforms, amount: { value: 1 } }
  signal.addEventListener('abort', () => planContours.dispose(), { once: true })
  let palette = planRGB
  const crowns = add(createVegetationLayer(points.slice(0, data.trees.length), trees, variants, layout))
  // Keep the lower foliage rooted below the surface. Only the upper 70%
  // of a crown reaches above ground, to the measured sample height.
  const foliage = points.slice(data.trees.length).map((p) => {
    const height = p.height / 0.7
    return { ...p, height, y: p.y + p.height - height }
  })
  const lower = add(createVegetationLayer(foliage, trees, variants, layout))
  lower.renderOrder = crowns.renderOrder = 1
  // The two upper grids start at the same measured treetops. Only as
  // they separate do they move to their individually centred display
  // heights. Applying those offsets too early cuts through clearings.
  const base = -level('ground', 900)
  const treetops = positions.slice()
  for (let i = 0; i < canopy.length; i++) treetops[3 * i + 1] += canopy[i] / 100
  const levels = surfaces.map((name, i) => {
    const { y, colors } = surfaceGrid(name, ground, canopy, n, bareRGB)
    if (name === 'ground') return { mesh: floor, colors }
    const layer = createLocalSurface({ positions: treetops, indices, colors }, y.map((v) => v + base))
    const mesh = add(layer)
    mesh.renderOrder = 3 - i
    // Delay recomputing bounds until a point is picked.
    mesh.frustumCulled = false
    return { mesh, colors, seek: layer.seek }
  })
  let frame = 0,
    width = 0,
    selected,
    lift = layerTransition(0),
    progress = -1
  let overhead,
    plan,
    expanded = false,
    home,
    forest,
    stack,
    split = 50,
    peaksOnly = false
  const resize = new ResizeObserver(size)
  controls.mouseButtons.RIGHT = MOUSE.PAN
  controls.touches.TWO = TOUCH.DOLLY_PAN
  function interactions() {
    const flat = progress === 0
    const comparing = progress > 0.5 && lift.comparison > 0
    controls.enabled = flat || comparing
    controls.mouseButtons.LEFT = flat ? MOUSE.PAN : MOUSE.ROTATE
    controls.touches.ONE = expanded ? (flat ? TOUCH.PAN : TOUCH.ROTATE) : -1
    controls.enableRotate = comparing
    canvas.style.touchAction = controls.enabled && expanded ? 'none' : 'pan-y'
    canvas.tabIndex = flat ? 0 : -1
    relief.toggleAttribute('data-comparing', comparing)
    relief.toggleAttribute('data-sampling', lift.labels > 0)
    relief.style.setProperty('--comparison-opacity', lift.comparison)
    relief.style.setProperty('--reading-opacity', lift.labels)
    relief.toggleAttribute('data-plan', flat)
  }
  // Let ordinary wheel and touch movement keep driving the story.
  function wheel(event) {
    if (!expanded && !event.ctrlKey && !event.metaKey) event.stopImmediatePropagation()
  }
  function key(event) {
    if (progress !== 0) return
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const step = steps[event.key]
    if (!step) return
    event.preventDefault()
    view.focus(
      controls.target.clone().add(new Vector3(step[0], 0, step[1]).multiplyScalar(36 / camera.zoom)),
      camera.zoom,
    )
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw() {
    frame = 0
    if (!width || progress < 0) return
    if (progress === 0) {
      plan = { ...overhead, target: controls.target.clone(), zoom: camera.zoom }
      data.reading.plan = { centre: plan.target.toArray(), scale: plan.zoom / overhead.zoom }
      onScale(camera.zoom)
    }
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
    const initial = progress === 0 ? overhead : progress === 1 ? home : null
    onMoved(
      !!initial &&
        (Math.abs(camera.zoom - initial.zoom) > 1e-5 ||
          controls.target.distanceTo(initial.target) > 1e-4 ||
          Math.abs(controls.getPolarAngle() - initial.tilt) > 1e-5 ||
          Math.abs(controls.getAzimuthalAngle() - initial.azimuth) > 1e-5),
    )
    // Both halves share one ground mesh throughout. As the crowns give
    // way to the measured surface, the forest floor takes on the contours
    // already visible on the other side. Keep the reader's split in place.
    const gap = (stackSpacing * lift.separation) / Math.sin(stackTilt)
    const [surface, height, terrain] = levels
    floor.position.y = crowns.position.y = lower.position.y = -gap
    surface.mesh.position.y = gap
    surface.seek(lift.separation)
    height.seek(lift.separation)
    fade(surface.mesh, lift.canopy)
    fade(height.mesh, lift.height)
    const foliageOpacity = progress > 0 ? lift.comparison : 0
    fade(crowns, foliageOpacity)
    fade(lower, foliageOpacity)
    const tint = 1 - ease(progress / 0.48)
    terrainLayer.seek(0, palette, tint)
    const lines = palette === terrain.colors ? Math.max(tint, lift.canopy) : lift.canopy
    planContours.uniforms.amount.value = lines
    const reveal = ease((progress - mapEnd) / (0.5 - mapEnd))
    const percent = lift.canopy === 1 ? 100 : 100 + (split - 100) * reveal
    view.renderComparison(percent, (side) => {
      const left = side === 'left'
      const forestSide = left || peaksOnly
      floor.material = !forestSide || lines === 1 ? contours : lines ? planContours : imagery
      crowns.visible = forestSide && foliageOpacity > 0
      lower.visible = left && foliageOpacity > 0
    })
    markers.forEach((dot, i) => {
      dot.hidden = !lift.labels || !selected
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
    lift = layerTransition(value)
    if (!width || value < 0) return
    interactions()
    const fit = value === 0 ? overhead.zoom : value === 1 ? home.zoom : null
    controls.minZoom = fit ? fit * 0.55 : 0
    controls.maxZoom = fit ? fit * 12 : Infinity
    view.seek([plan, forest, stack], value)
  }
  function size() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    width = w
    contours.uniforms.ratio.value = Math.min(devicePixelRatio, 2)
    view.resize(w, h, contours.uniforms.ratio.value)
    view.setPlan(false)
    const fit =
      view.frame(floor.geometry, {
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
    overhead = {
      target: new Vector3(n / 2, base, n / 2),
      tilt: 0,
      azimuth: 0,
      zoom: Math.min(w * 0.88, Math.max(h - 120, h * 0.7)) / n,
      cx: w / 2,
      cy: h / 2,
    }
    const saved = data.reading.plan
    plan = saved
      ? { ...overhead, target: new Vector3().fromArray(saved.centre), zoom: saved.scale * overhead.zoom }
      : overhead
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
  let down
  function start(event) {
    down = event.isPrimary ? [event.clientX, event.clientY] : null
  }
  function pick(event) {
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return
    if (progress === 0) {
      const hit = view.pick(floor, event.offsetX, event.offsetY)
      if (hit) inspect([Math.floor(hit.x), Math.floor(hit.z)])
      return
    }
    if (!lift.labels) return
    for (const { mesh } of levels) {
      const hit = view.pick(mesh, event.offsetX, event.offsetY)
      if (!hit) continue
      select([Math.floor(hit.x), Math.floor(hit.z)])
      break
    }
  }
  host.append(canvas)
  canvas.addEventListener('pointerdown', start)
  canvas.addEventListener('wheel', wheel, { capture: true })
  canvas.addEventListener('keydown', key)
  canvas.addEventListener('click', pick)
  canvas.addEventListener('webglcontextlost', lost)
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect()
      for (const dot of markers) dot.hidden = true
      cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', start)
      canvas.removeEventListener('wheel', wheel, true)
      canvas.removeEventListener('keydown', key)
      canvas.removeEventListener('click', pick)
      canvas.removeEventListener('webglcontextlost', lost)
      for (const part of parts) part.dispose()
      trees.dispose()
      view.dispose()
    },
    { once: true },
  )
  for (const node of [host, comparison, stage]) resize.observe(node)
  size()
  return {
    seek,
    setMap(name, description) {
      canvas.setAttribute('aria-label', description)
      palette = levels[surfaces.indexOf(name)]?.colors ?? planRGB
      queue()
    },
    reset() {
      if (progress === 0) plan = overhead
      else forest = home
      seek(progress, true)
    },
    zoom: (factor) =>
      view.focus(
        controls.target.clone(),
        Math.min(controls.maxZoom, Math.max(controls.minZoom, camera.zoom * factor)),
      ),
    mark(point) {
      selected = point
      queue()
      return sampleAt(ground, canopy, point[1] * n + point[0])
    },
    compare(percent, peaks, full) {
      expanded = full
      interactions()
      if (split === percent && peaksOnly === peaks) return
      split = percent
      peaksOnly = peaks
      queue()
    },
  }
}

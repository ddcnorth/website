import { BufferAttribute, BufferGeometry, MOUSE, Points, ShaderMaterial, TOUCH, Vector3 } from 'three'
import { createLocalMesh, createLocalScene } from '@pgmaps/geo-toolkit/local-scene'
import { contourMaterial, terrainGrid } from './terrain-grid'
import { size as n, readScan, heightColor } from './fire-scan.mjs'

// Use the highest observed return in each half-metre cell for the relief.
// Leave gaps open across empty cells and abrupt drops. Nothing is extended
// down to the ground from a treetop.
function upperSurface(points, positions, colors) {
  const width = n * 2
  const top = new Int32Array(width * width).fill(-1)
  points.forEach(({ x, y, height }, i) => {
    if (height < 0.5) return
    const k = Math.floor(y * 2) * width + Math.floor(x * 2)
    if (top[k] === -1 || points[top[k]].height < height) top[k] = i
  })
  const faces = []
  function join(a, b, c) {
    if (a < 0 || b < 0 || c < 0) return
    const heights = [points[a].z, points[b].z, points[c].z]
    if (Math.max(...heights) - Math.min(...heights) <= 2.5) faces.push(a, b, c)
  }
  for (let y = 0; y < width - 1; y++)
    for (let x = 0; x < width - 1; x++) {
      const k = y * width + x
      const a = top[k],
        b = top[k + 1],
        c = top[k + width],
        d = top[k + width + 1]
      if (a < 0 || d < 0) {
        join(a, b, c)
        join(b, c, d)
      } else {
        join(a, b, d)
        join(a, c, d)
      }
    }
  return createLocalMesh({ positions, colors, indices: new Uint32Array(faces) })
}

function flight(buffer, terrainMaterial) {
  const { ground, points } = readScan(new Uint8Array(buffer))
  const side = n + 1
  const grid = terrainGrid(side, (i) => ground[(n - Math.floor(i / side)) * side + (i % side)])
  const colors = new Uint8Array(side * side * 3)
  for (let i = 0; i < side * side; i++) {
    const slope = i >= side ? grid.positions[i * 3 + 1] - grid.positions[(i - side) * 3 + 1] : 0
    colors.set(
      heightColor(0).map((v) => v * Math.max(0.55, Math.min(1.25, 1 + slope * 0.55))),
      3 * i,
    )
  }
  const terrain = createLocalMesh({ ...grid, colors })
  const plain = terrain.object.material
  const xyz = new Float32Array(points.length * 3),
    rgb = new Uint8Array(points.length * 3)
  points.forEach(({ x, y, z, height }, i) => {
    xyz.set([x + 0.5, z, n + 0.5 - y], 3 * i)
    rgb.set(heightColor(height), 3 * i)
  })
  const canopy = upperSurface(points, xyz, rgb)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(xyz, 3))
  geometry.setAttribute('color', new BufferAttribute(rgb, 3, true))
  geometry.setAttribute(
    'height',
    new BufferAttribute(
      Float32Array.from(points, (p) => p.height),
      1,
    ),
  )
  const material = new ShaderMaterial({
    vertexColors: true,
    uniforms: { diameter: { value: 1 }, contours: { value: false } },
    vertexShader: `attribute float height; uniform bool contours; uniform float diameter; varying vec3 rgb;
      void main(){ rgb=color; gl_PointSize=diameter;
        gl_Position=contours && height<0.5 ? vec4(2.,2.,2.,1.) : projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 rgb;
      void main(){
        vec2 xy=2.*gl_PointCoord-1.;
        if(dot(xy,xy)>1.) discard;
        gl_FragColor=vec4(rgb*(1.-.18*(xy.x+xy.y)),1.);
      }`,
  })
  const cloud = new Points(geometry, material)
  return {
    terrain: terrain.object,
    canopy: canopy.object,
    cloud,
    show(visible, layers, diameter) {
      terrain.object.visible = visible
      terrain.object.material = layers.contours ? terrainMaterial : plain
      canopy.object.visible = visible && !layers.raw
      cloud.visible = visible
      material.uniforms.contours.value = layers.contours
      material.uniforms.diameter.value = diameter
    },
    dispose() {
      canopy.dispose()
      geometry.dispose()
      material.dispose()
      terrain.dispose()
    },
  }
}

export async function createWildfire(host, root, label, lost, signal, onMoved) {
  const buffers = await Promise.all(
    [2018, 2021].map(async (year) => {
      const res = await fetch(root + 'fire-scan-' + year + '.bin', { signal })
      if (!res.ok) throw new Error('Missing flight')
      return res.arrayBuffer()
    }),
  )
  signal.throwIfAborted()
  const view = createLocalScene({ label, onChange: queue, maxTilt: 1.34 })
  const { canvas, camera, controls } = view
  const material = contourMaterial(host, signal, queue, 1837, 5, 20)
  const pair = buffers.map((bytes) => flight(bytes, material))
  for (const f of pair) view.scene.add(f.terrain, f.canopy, f.cloud)
  let frame = 0,
    split = 50,
    layers = { raw: false, contours: false },
    expanded = false,
    home,
    ratio = 1
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw() {
    frame = 0
    if (!home) return
    onMoved(
      Math.abs(home.zoom - camera.zoom) > 0.001 ||
        controls.target.distanceTo(home.target) > 0.01 ||
        Math.abs(controls.getPolarAngle() - home.tilt) > 0.001 ||
        Math.abs(controls.getAzimuthalAngle() - home.azimuth) > 0.001,
    )
    const diameter = ratio * Math.max(1.5, Math.min(15, camera.zoom * (layers.raw ? 0.12 : 0.25)))
    view.renderComparison(split, (side) => {
      pair[0].show(side === 'left', layers, diameter)
      pair[1].show(side === 'right', layers, diameter)
    })
  }
  function size() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    ratio = Math.min(2, devicePixelRatio || 1)
    material.uniforms.ratio.value = ratio
    view.resize(w, h, ratio)
    const saved = home && {
      target: controls.target.clone(),
      azimuth: controls.getAzimuthalAngle(),
      tilt: controls.getPolarAngle(),
      scale: camera.zoom / home.zoom,
    }
    const fit =
      view.frame(pair[0].cloud.geometry, { width: w, height: h - 90, offset: new Vector3(420, 730, 840) }) *
      0.87
    home = {
      target: controls.target.clone(),
      zoom: fit,
      tilt: controls.getPolarAngle(),
      azimuth: controls.getAzimuthalAngle(),
    }
    controls.minZoom = fit * 0.65
    controls.maxZoom = fit * 6
    view.move(saved ? { ...saved, zoom: saved.scale * fit } : home, 0)
  }
  controls.mouseButtons.LEFT = MOUSE.ROTATE
  controls.mouseButtons.RIGHT = MOUSE.PAN
  controls.touches.TWO = TOUCH.DOLLY_PAN
  function gesture() {
    controls.touches.ONE = expanded ? TOUCH.ROTATE : -1
    canvas.style.touchAction = expanded ? 'none' : 'pan-y'
  }
  function wheel(e) {
    if (!expanded && !e.ctrlKey && !e.metaKey) e.stopImmediatePropagation()
  }
  canvas.addEventListener('wheel', wheel, { capture: true, signal })
  canvas.addEventListener('webglcontextlost', lost, { signal })
  const resize = new ResizeObserver(size)
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      pair.forEach((f) => f.dispose())
      view.dispose()
    },
    { once: true },
  )
  host.append(canvas)
  resize.observe(host)
  gesture()
  size()
  return {
    zoom: (delta) =>
      view.focus(
        controls.target.clone(),
        Math.min(controls.maxZoom, Math.max(controls.minZoom, camera.zoom * 1.4 ** delta)),
      ),
    reset: () => view.move(home, 0),
    compare(percent, options, full) {
      split = percent
      layers = options
      expanded = full
      gesture()
      queue()
    },
  }
}

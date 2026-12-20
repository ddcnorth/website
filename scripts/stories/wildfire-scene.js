import {
  BufferAttribute,
  BufferGeometry,
  MOUSE,
  Points,
  ShaderMaterial,
  TextureLoader,
  TOUCH,
  Vector3,
} from 'three'
import { createLocalMesh, createLocalScene } from '@pgmaps/geo-toolkit/local-scene'
import { createVegetationLayer } from '@pgmaps/geo-toolkit/vegetationLayer'
import { contourMaterial, terrainGrid } from './terrain-grid'

// One-metre grid from the paired public data export. North is negative Z.
// The colours illustrate the returns, never the health of an individual tree.
function flight(buffer, terrainMaterial, crowns, atlas) {
  const n = 200
  const side = n + 1
  const groundBytes = side * side * 2
  const rgbBytes = n * n * 3
  if (buffer.byteLength !== groundBytes + rgbBytes + 150000 * 8) throw new Error('Incomplete flight')
  const raw = new DataView(buffer)
  const cm = (i) => raw.getInt16(i * 2, true) / 100
  const photo = new Uint8Array(buffer, groundBytes, rgbBytes)
  const samples = new DataView(buffer, groundBytes + rgbBytes)
  const pixel = (x, y) => 3 * (Math.min(n - 1, Math.floor(y)) * n + Math.min(n - 1, Math.floor(x)))
  const colors = new Uint8Array(side * side * 3)
  const grid = terrainGrid(side, (i) => {
    const x = i % side,
      y = n - Math.floor(i / side)
    const p = pixel(x, y)
    for (let j = 0; j < 3; j++) colors[3 * i + j] = photo[p + j]
    return cm(y * side + x)
  })
  const terrain = createLocalMesh({ ...grid, colors })
  const image = terrain.object.material
  // Crown roots use the same signed offsets and elevation datum as the returns.
  const trees = createVegetationLayer(
    crowns.map(([east, north, base, height, width, variant]) => ({
      x: side / 2 + east,
      y: base,
      z: side / 2 - north,
      height,
      width,
      variant,
      shaded: false,
    })),
    atlas,
    (atlas.image.width * 2) / atlas.image.height,
  )
  const count = samples.byteLength / 8
  const xyz = new Float32Array(count * 3),
    rgba = new Uint8Array(count * 4)
  for (let i = 0; i < count; i++) {
    const at = (j) => samples.getInt16(i * 8 + j * 2, true) / 100
    const x = 100 + at(0),
      y = 100 + at(1)
    xyz.set([x + 0.5, at(2), n + 0.5 - y], i * 3)
    const p = pixel(x, y)
    const height = at(3)
    const light = 0.93 + Math.min(1, height / 24) * 0.48
    for (let j = 0; j < 3; j++) rgba[i * 4 + j] = Math.min(255, photo[p + j] * light)
    // In the overlay, keep ground returns faint so the treetops remain readable.
    rgba[i * 4 + 3] = height >= 10 ? 132 : 42
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(xyz, 3))
  geometry.setAttribute('color', new BufferAttribute(rgba, 4, true))
  const material = new ShaderMaterial({
    vertexColors: true,
    transparent: true,
    uniforms: { diameter: { value: 1 }, overlay: { value: false } },
    vertexShader: `uniform float diameter; varying vec4 sampleColor;
    void main(){ sampleColor=color; gl_PointSize=diameter;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec4 sampleColor; uniform bool overlay;
    void main(){
      if(distance(gl_PointCoord,vec2(0.5))>0.5) discard;
      gl_FragColor=overlay ? vec4(mix(sampleColor.rgb,vec3(.52,.91,1.),.65),sampleColor.a)
                           : vec4(sampleColor.rgb,1.);
    }`,
  })
  const cloud = new Points(geometry, material)
  return {
    terrain: terrain.object,
    trees: trees.object,
    cloud,
    show(visible, layers, diameter) {
      terrain.object.visible = visible
      terrain.object.material = layers.contours ? terrainMaterial : image
      trees.object.visible = visible && layers.trees
      cloud.visible = visible && layers.points
      material.uniforms.overlay.value = layers.trees
      material.uniforms.diameter.value = diameter
    },
    dispose() {
      trees.dispose()
      geometry.dispose()
      material.dispose()
      terrain.dispose()
    },
  }
}

export async function createWildfire(host, root, label, lost, signal, onMoved) {
  const years = [2018, 2021]
  async function read(name) {
    const res = await fetch(root + name, { signal })
    if (!res.ok) throw new Error(name)
    return name.endsWith('.json') ? res.json() : res.arrayBuffer()
  }
  const [crowns, atlas, ...buffers] = await Promise.all([
    read('wildfire-crowns.json'),
    new TextureLoader().loadAsync(root + 'wildfire-trees.webp'),
    ...years.map((year) => read('wildfire-' + year + '.bin')),
  ])
  signal.throwIfAborted()
  const view = createLocalScene({ label, onChange: queue, maxTilt: 1.34 })
  const { canvas, camera, controls } = view
  const material = contourMaterial(host, signal, queue, 1837, 5, 20)
  const pair = buffers.map((bytes, i) => flight(bytes, material, crowns[years[i]], atlas))
  for (const f of pair) view.scene.add(f.terrain, f.trees, f.cloud)
  let frame = 0,
    split = 50,
    layers = { trees: true, points: false, contours: false },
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
    const diameter = ratio * Math.max(1.25, Math.min(5, camera.zoom * 0.69))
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
      view.frame(pair[0].terrain.geometry, { width: w, height: h, offset: new Vector3(340, 540, 780) }) * 0.91
    home = {
      target: controls.target.clone().add(new Vector3(0, 8, 0)),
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
      atlas.dispose()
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

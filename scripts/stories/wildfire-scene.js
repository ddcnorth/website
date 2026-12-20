import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import { createLocalMesh } from '@pgmaps/geo-toolkit/local-scene'
import { contourMaterial, terrainGrid } from './terrain-grid'
import { size, extent, gap, readScan, landscapeScan, heightColor } from './fire-scan.mjs'
import { pairViewport } from './pair-viewport'

function flight(scan, overview, contour) {
  const n = overview ? extent : size,
    side = n + 1
  const { ground } = scan
  const colors = new Uint8Array(side * side * 3)
  const grid = terrainGrid(side, (i) => {
    const post = (n - Math.floor(i / side)) * side + (i % side)
    if (overview) colors.set(scan.rgb.subarray(3 * post, 3 * post + 3), 3 * i)
    else colors.set(heightColor(0), 3 * i)
    return ground[post]
  })
  const terrain = createLocalMesh({ ...grid, colors })
  const plain = terrain.object.material
  const count = overview ? scan.count : scan.points.length
  const xyz = new Float32Array(count * 3)
  const rgb = new Uint8Array(count * 3)
  const heights = new Float32Array(count)
  let i = 0
  const ramp = Array.from({ length: 301 }, (_, k) => heightColor(k / 10, overview))
  function add(x, y, z, h) {
    xyz.set([x + 0.5, z, n + 0.5 - y], 3 * i)
    rgb.set(ramp[Math.min(300, Math.round(h * 10))], 3 * i)
    heights[i++] = h
  }
  if (overview) scan.each(add)
  else for (const { x, y, z, height } of scan.points) add(x, y, z, height)
  // The only triangles in this scene belong to the ground grid. Laser
  // returns above it are independent points, including in the full plot.
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(xyz, 3))
  geometry.setAttribute('color', new BufferAttribute(rgb, 3, true))
  geometry.setAttribute('height', new BufferAttribute(heights, 1))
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
    cloud,
    footprint: overview
      ? [
          [0, 0],
          [size, 0],
          [size, size],
          [0, size],
        ].map(([dx, dy]) => {
          const x = n / 2 + gap.east + dx,
            y = n / 2 + gap.north + dy
          return [x + 0.5, ground[y * side + x], n + 0.5 - y]
        })
      : null,
    show(visible, lines, diameter) {
      terrain.object.visible = cloud.visible = visible
      terrain.object.material = lines ? contour : plain
      material.uniforms.contours.value = lines
      material.uniforms.diameter.value = diameter
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      terrain.dispose()
    },
  }
}

export async function createWildfire(host, root, label, lost, signal, onMoved) {
  const scans = await Promise.all(
    ['landscape', 'scan'].flatMap((name) =>
      [2018, 2021].map(async (year) => {
        const res = await fetch(root + 'fire-' + name + '-' + year + '.bin', { signal })
        if (!res.ok) throw new Error('Missing flight')
        const bytes = new Uint8Array(await res.arrayBuffer())
        return name === 'landscape' ? landscapeScan(bytes) : readScan(bytes)
      }),
    ),
  )
  signal.throwIfAborted()
  // MapSwipe clips the second flight in the compositor. Only camera or
  // layer changes need to redraw the two full point clouds.
  const second = host.parentElement.querySelector('.second-flight')
  const frame = second.getContext('2d')
  if (!frame) throw new Error('Missing comparison canvas')
  let detail = false,
    lines = false
  const marker = host.querySelector('.gap-boundary')
  const contour = contourMaterial(host, signal, () => viewer.update(), 1837, 5, 20)
  const flights = scans.map((s, i) => flight(s, i < 2, contour))
  let mounted = false
  const viewer = pairViewport(host, label, lost, signal, onMoved, {
    framing: (w, h) =>
      detail
        ? {
            geometry: flights[2].cloud.geometry,
            width: w,
            height: h - 90,
            offset: new Vector3(420, 730, 840),
            scale: 0.87,
          }
        : {
            geometry: flights[0].terrain.geometry,
            width: w,
            height: h - 104,
            offset: new Vector3(340, 570, 780),
            shift: 10,
            scale: 0.94,
          },
    render(view, ratio) {
      if (!mounted) {
        flights.forEach((f) => view.scene.add(f.terrain, f.cloud))
        mounted = true
      }
      contour.uniforms.ratio.value = ratio
      const diameter =
        ratio *
        (detail
          ? Math.max(1.5, Math.min(10, view.camera.zoom * 0.12))
          : Math.max(1.5, Math.min(7, view.camera.zoom * 0.86)))
      if (!detail)
        marker.setAttribute('points', flights[0].footprint.map((p) => view.project(p).join(',')).join(' '))
      const draw = (active) => {
        flights.forEach((flight, i) => flight.show(i === active, lines, diameter))
        view.render()
      }
      draw(detail ? 3 : 1)
      const { canvas } = view
      if (second.width !== canvas.width || second.height !== canvas.height) {
        second.width = canvas.width
        second.height = canvas.height
      }
      frame.globalCompositeOperation = 'copy'
      frame.drawImage(canvas, 0, 0)
      draw(detail ? 2 : 0)
    },
    dispose() {
      flights.forEach((f) => f.dispose())
    },
  })
  return {
    ...viewer,
    compare(options, full) {
      const refit = options.detail !== detail
      detail = options.detail
      lines = options.contours
      viewer.update(full, refit)
    },
  }
}

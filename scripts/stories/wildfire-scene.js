import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import { createLocalMesh, interpolateLocalView } from '@pgmaps/geo-toolkit/local-scene'
import { contourMaterial, terrainGrid } from './terrain-grid'
import { size, extent, gap, readScan, landscapeScan, heightColor } from './fire-scan.mjs'
import hidden from './wildfire-display.json'
import { ease } from './ground-scroll.mjs'
import { pairViewport } from './pair-viewport'

function flight(scan, overview, contour, omitted) {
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
  // Register the close-up in the same local frame as the hillside.
  // Terrain row zero is north, while the survey origin is southwest.
  const east = overview ? 0 : extent / 2 + gap.east
  const south = overview ? 0 : extent / 2 - gap.north - size
  for (let j = 0; j < grid.positions.length; j += 3) {
    grid.positions[j] += east
    grid.positions[j + 2] += south
  }
  const terrain = createLocalMesh({ ...grid, colors })
  const plain = terrain.object.material
  const count = (overview ? scan.count : scan.points.length) - omitted.length
  const xyz = new Float32Array(count * 3)
  const rgb = new Uint8Array(count * 3)
  const heights = new Float32Array(count)
  let i = 0,
    sourceIndex = 0,
    skip = 0
  const ramp = Array.from({ length: 301 }, (_, k) => heightColor(k / 10, overview))
  function add(x, y, z, h) {
    if (sourceIndex++ === omitted[skip]) {
      skip++
      return
    }
    xyz.set([east + x + 0.5, z, south + n + 0.5 - y], 3 * i)
    rgb.set(ramp[Math.min(300, Math.round(h * 10))], 3 * i)
    heights[i++] = h
  }
  if (overview) scan.each(add)
  else for (const { x, y, z, height } of scan.points) add(x, y, z, height)
  if (i !== count) throw new Error('Survey and display mask disagree')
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
  const panel = host.parentElement
  const frame = panel.querySelector('.second-flight').getContext('2d')
  const context = [...panel.querySelectorAll('.context-flight')].map((c) => c.getContext('2d'))
  if (!frame || context.some((c) => !c)) throw new Error('Missing comparison canvas')
  const marker = host.querySelector('.gap-boundary')
  let lines = false
  const contour = contourMaterial(host, signal, () => viewer.update(), 1837, 5, 20)
  const flights = scans.map((s, i) =>
    flight(s, i < 2, contour, hidden[i % 2 ? 2021 : 2018][i < 2 ? 'landscape' : 'plot']),
  )
  let mounted = false
  const viewer = pairViewport(host, label, lost, signal, onMoved, {
    framing: (w, h) => ({
      geometry: flights[0].terrain.geometry,
      width: w,
      height: h - 112,
      offset: new Vector3(340, 570, 780),
      shift: h < 500 ? -3 : 5,
      scale: 0.94,
      destination: {
        geometry: flights[2].cloud.geometry,
        width: w,
        height: h - 120,
        offset: new Vector3(420, 730, 840),
        scale: h < 500 ? 0.96 : 0.85,
        shift: -1,
      },
    }),
    pose(t, start, w, h, end) {
      const camera = interpolateLocalView(start, end, t)
      // Move the plot towards the centre in screen space. A world-space
      // interpolation would push the off-centre plot out of frame mid-zoom.
      camera.target.copy(end.target).lerp(start.target, ((1 - t) * start.zoom) / camera.zoom)
      return camera
    },
    render(view, ratio, progress) {
      if (!mounted) {
        flights.forEach((f) => view.scene.add(f.terrain, f.cloud))
        mounted = true
      }
      const { canvas, camera } = view
      contour.uniforms.ratio.value = ratio
      const detail = ease((progress - 0.33) / 0.36)
      const blend = detail > 0 && detail < 1
      camera.updateMatrixWorld()
      marker.style.opacity = 1 - detail
      if (detail < 1)
        marker.setAttribute('points', flights[0].footprint.map((p) => view.project(p).join(',')).join(' '))
      function draw(active) {
        const diameter = active < 2 ? Math.min(7, camera.zoom * 0.86) : Math.min(10, camera.zoom * 0.15)
        flights.forEach((flight, i) => flight.show(i === active, lines, ratio * Math.max(1.5, diameter)))
        view.render()
      }
      function capture(ctx) {
        const target = ctx.canvas
        if (target.width !== canvas.width || target.height !== canvas.height) {
          target.width = canvas.width
          target.height = canvas.height
        }
        ctx.globalCompositeOperation = 'copy'
        ctx.drawImage(canvas, 0, 0)
      }
      // During the change in point density both datasets use this exact
      // camera. MapSwipe clips the dates without another render on drag.
      for (let year = 1; year >= 0; year--) {
        const overlay = context[year]
        overlay.canvas.hidden = !blend
        if (blend) {
          draw(year)
          capture(overlay)
          overlay.canvas.style.opacity = 1 - detail
        }
        draw(detail > 0 ? year + 2 : year)
        if (year) capture(frame)
      }
    },
    dispose() {
      flights.forEach((f) => f.dispose())
    },
  })
  return {
    ...viewer,
    contours(visible) {
      lines = visible
      viewer.update()
    },
  }
}

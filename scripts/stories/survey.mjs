// Optional asset preparation, separate from the dependency-free site build.
// See docs/stories.md for the survey export and PGMaps revision.
import { contours, geoPath, piecewise, interpolateRgb } from 'd3'
import { createCanvas, loadImage, Path2D } from '@napi-rs/canvas'
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import proj4 from 'proj4'
import { surfaces, surfaceGrid, sampleAt, examples, projectSample, stackSpacing, stackWidth } from './surface-grid.mjs'
import { drawRelief } from './relief.mjs'
import { timberPlots } from './timber-plots.mjs'
import { rate, bandLabel, scales, heightColors } from './metrics.mjs'

const save = (file, contents) => writeFileSync('../../assets/stories/forest-inventory/' + file, contents)
const data = JSON.parse(gunzipSync(readFileSync('quesnel.gz')))
const { size, trees, cells, candidates, focus, fraction } = data
const plot = cells.find(cell => cell.id === focus)
const peaks = trees.filter(tree => tree.cell === focus)
const highest = trees.reduce((a, b) => a.height > b.height ? a : b)
const modelled = cells.filter(c => c.ha && c.net != null && c.stems != null)
const biomass = modelled.reduce((sum, c) => sum + c.biomass, 0)
const volume = modelled.reduce((sum, c) => sum + c.net * c.ha, 0)
const area = modelled.reduce((sum, c) => sum + c.ha, 0)
// A new export must be reconciled with the narrative before publication.
assert.deepEqual([size, trees.length, highest.id, peaks.length, candidates.length, modelled.length],
  [300, 1821, 'T96673', 19, 8, 249])
assert.deepEqual([area.toFixed(3), volume.toFixed(1), (biomass * fraction).toFixed(1), (biomass * .5).toFixed(1)],
  ['8.265', '1441.4', '477.7', '508.2'])


// The workshop crops a 300 m square centred on (1213962, 892019) in BC Albers.
// Local y increases southward from the upper left. GeoJSON uses longitude first.
const albers = proj4('+proj=aea +lat_1=50 +lat_2=58.5 +lat_0=45 +lon_0=-126 +x_0=1000000 +y_0=0 +datum=NAD83 +units=m +no_defs', 'EPSG:4326')
const project = ([x, y]) => albers.forward([1213812 + x, 892169 - y]).map(n => +n.toFixed(7))
const corners = [[0, 0], [size, 0], [size, size], [0, size]].map(project)
// Preserve the metre grid. Draw one-metre terrain contours as vector lines
// in the detail panel instead of magnifying the 300-pixel overview.
const terrainLines = contours().size([size, size])
  .thresholds(Array.from({ length: 33 }, (_, i) => (945 + i) * 100))(data.ground)
  .map(geoPath().digits(2))
  .filter(Boolean)
save('survey.json', JSON.stringify({ size, trees, cells, candidates, focus, fraction, biomass, corners, contours: terrainLines, samples: examples.map(([x,z])=>sampleAt(data.ground,data.canopy,z*size+x)) }))
console.log('Centre, H024, highest peak:', project([150, 150]), project([13.142, 136.2625]), project(highest.xy))
const features = cells.map(cell => {
  const properties = { id: cell.id, extrapolated: cell.outside }
  for (const metric of Object.keys(scales)) {
    const value = rate(cell, metric, fraction)
    properties[metric] = bandLabel(value, metric)
    const label = cell.id + (value == null ? ' · —' : ' · ' + value.toFixed(1) + ' ' + scales[metric].unit)
    properties[metric + 'Label'] = label
    properties[metric + 'LabelFr'] = label.replace('.', ',')
  }
  return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [cell.ring.map(project)] } }
})
save('cells.geojson', JSON.stringify({ type: 'FeatureCollection', features }))

// PGMaps story layers use polygons. Draw small locator symbols, never
// inferred crown footprints, and keep review candidates in their own layer.
function markers(file, locations, radius) {
  const features = locations.map(({ xy: [x, y], id, height }) => {
    const ring = [[x, y - radius], [x - radius, y], [x, y + radius], [x + radius, y], [x, y - radius]]
    const name = height ? id + ' · ' + height.toFixed(1) + ' m' : id
    return {
      type: 'Feature',
      properties: height ? { id, name, nameFr: name.replace('.', ',') } : { id, name },
      geometry: { type: 'Polygon', coordinates: [ring.map(project)] },
    }
  })
  save(file, JSON.stringify({ type: 'FeatureCollection', features }))
}
markers('peaks.geojson', trees, 1)
markers('candidates.geojson', candidates.map((xy, index) => ({ xy, id: 'H024 · ' + (index + 1) })), .65)

// Crop transparent frames so the rendering aligns the treetop and trunk
// with the same elevation and crown measurements in every build.
const sheet = await loadImage('crowns.png')
const tile = sheet.height
const sprites = Array.from({ length: sheet.width / tile }, (_, i) => {
  const source = createCanvas(tile, tile).getContext('2d')
  source.drawImage(sheet, -i * tile, 0)
  const { data: pixels } = source.getImageData(0, 0, tile, tile)
  let left = tile, top = tile, right = 0, bottom = 0
  for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
    if (pixels[4 * (y * tile + x) + 3] < 24) continue
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  assert(right > left && bottom > top)
  const sprite = createCanvas(right - left + 1, bottom - top + 1)
  sprite.getContext('2d').drawImage(sheet, -i * tile - left, -top)
  return sprite
})
const canvas = createCanvas(1, 1)
for (const mode of ['bare', 'peaks', 'forest', 'plan']) {
  const { colors, vegetation } = drawRelief(canvas, data, mode, sprites)
  if (mode !== 'peaks') save(mode + '.rgb', colors)
  if (vegetation) {
    // Little-endian centimetres. The live and static views share one placement pass.
    const points = [...vegetation.peaks, ...vegetation.cover]
    const terrain = Buffer.alloc(size*size*2 + points.length*10)
    data.ground.forEach((cm, i) => terrain.writeUInt16LE(cm - 90000, i*2))
    points.forEach(({x,z,height,width,variant,shaded}, i) => {
      const start = size*size*2 + i*10
      ;[x,z,height,width].forEach((m,j)=>terrain.writeUInt16LE(Math.round(m*100), start+2*j))
      terrain.writeUInt16LE(variant+(shaded ? sprites.length : 0), start+8)
    })
    save('terrain.bin',terrain)
    drawPlotPair(vegetation.peaks)
    for (const patch of [true,false]) {
      const atlas = createCanvas(sprites.length*96,192)
      const context = atlas.getContext('2d')
      sprites.forEach((sprite, i) => context.drawImage(sprite,
        0, patch ? sprite.height*.07 : 0, sprite.width, sprite.height*(patch ? .7 : 1),
        i*96+1,0,94,192))
      save(patch ? 'cover.webp' : 'trees.webp', atlas.toBuffer('image/webp',94))
    }
  }
  save(mode + '.webp', canvas.toBuffer('image/webp', 90))
}

// Derive all three layers from the same registered survey. The image set
// keeps the comparison usable on phones without a WebGL context.
const heights = Buffer.alloc(size*size*2)
data.canopy.forEach((cm,i) => heights.writeUInt16LE(cm,2*i))
save('height.bin', heights)
const bare = readFileSync('../../assets/stories/forest-inventory/bare.rgb')
for (const name of surfaces) {
  const { y, colors } = surfaceGrid(name, data.ground, data.canopy, size, bare)
  const flat = createCanvas(size,size)
  const image = flat.getContext('2d').createImageData(size,size)
  const side = createCanvas(stackWidth*3, stackSpacing*3)
  const context = side.getContext('2d')
  const oblique = context.createImageData(side.width,side.height)
  for (let i=0; i<y.length; i++) {
    const x = i%size+.5-size/2, z = Math.floor(i/size)+.5-size/2
    const [dx,dy] = projectSample(x,y[i],z)
    const u = Math.round(side.width/2 + 3*dx)
    const v = Math.round(side.height/2 + 3*dy)
    const pixel = [colors[i*3],colors[i*3+1],colors[i*3+2],255]
    image.data.set(pixel, i*4)
    for(let a=-2;a<=2;a++) for(let b=-2;b<=2;b++) {
      const offset = 4*((v+a)*side.width + u+b)
      if(offset>=0 && offset<oblique.data.length) oblique.data.set(pixel, offset)
    }
  }
  flat.getContext('2d').putImageData(image,0,0)
  context.putImageData(oblique,0,0)
  save(name+'-map.webp', flat.toBuffer('image/webp',94))
  save(name+'-layer.webp',side.toBuffer('image/webp',94))
}

// Static maps remain readable without scripts, with the same geometry and palette.
const map = createCanvas(900, 900)
const ctx = map.getContext('2d')
ctx.scale(3, 3)
function drawCell(cell, fill, line, width) {
  ctx.beginPath()
  for (const point of cell.ring) ctx.lineTo(...point)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = line
  ctx.lineWidth = width
  ctx.stroke()
}
function dot([x,y], r, color) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.fillStyle = color
  ctx.fill()
}
ctx.drawImage(canvas, 0, 0)
for (const tree of trees) dot(tree.xy, 1.15, '#faffda')
drawCell(plot, 'transparent', '#ff9c72', 1.4)
save('crowns.webp', map.toBuffer('image/webp', 90))
ctx.save()
ctx.fillStyle = '#edf2eb'
ctx.fillRect(0, 0, size, size)
ctx.scale(10, 10)
ctx.translate(1.85, -121.26)
ctx.strokeStyle = '#a5bcae'
ctx.lineWidth = 0.05
for (const line of terrainLines) ctx.stroke(new Path2D(line))
drawCell(plot, '#ffffff80', '#215745', 0.11)
const heightColor = piecewise(interpolateRgb, heightColors)
for (const tree of peaks) dot(tree.xy, 0.62, heightColor((tree.height - 10) / 30))
for (const [x, y] of candidates) {
  drawCell(
    {
      ring: [
        [x, y - 0.51],
        [x + 0.51, y],
        [x, y + 0.51],
        [x - 0.51, y],
      ],
    },
    '#fb8549',
    '#652a11',
    0.075,
  )
}
ctx.restore()
save('search.webp', map.toBuffer('image/webp', 90))

// Static locator and the geographic project use only the two compared plots.
ctx.drawImage(canvas, 0, 0)
const locations = timberPlots(data).map(({ id, x, z, ring, volume }) => {
  drawCell({ ring }, '#ffc48b44', '#081e2e', 3)
  drawCell({ ring }, 'transparent', '#ffbd85', 1.5)
  ctx.font = 'bold 11px sans-serif'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#081e2e'
  ctx.fillStyle = 'white'
  ctx.strokeText(id, x + 17, z + 4)
  ctx.fillText(id, x + 17, z + 4)
  const timberLabel = id + ' · ' + volume.toFixed(1) + ' m³'
  return {
    type: 'Feature',
    properties: { id, timberLabel, timberLabelFr: timberLabel.replace('.', ',') },
    geometry: { type: 'Polygon', coordinates: [ring.map(project)] },
  }
})
save('timber.webp', map.toBuffer('image/webp', 92))
save('timber-plots.geojson', JSON.stringify({ type: 'FeatureCollection', features: locations }))


// Render the same two measured stands for browsers without WebGL.
function drawPlotPair(instances) {
  const pair = createCanvas(1200, 1000)
  const pen = pair.getContext('2d')
  const ground = (x, z) => data.ground[Math.floor(z) * size + Math.floor(x)] / 100
  for (const [i, plot] of timberPlots(data).entries()) {
    const stand = plot.peaks.map(index => instances[index])
    const base = stand.reduce((sum, p) => sum + ground(p.x, p.z), 0) / stand.length
    function project(x, z) {
      const dx = x - plot.x, dz = z - plot.z
      const depth = dx * .248 + dz * .969
      return [dx * .969 - dz * .248, depth * .37 - (ground(x, z) - base) * .93, depth]
    }
    pen.save()
    pen.translate(300 + 600 * i, 837)
    pen.scale(19, 19)
    pen.beginPath()
    for (const [x, z] of plot.ring) {
      const [u, v] = project(x, z)
      pen.lineTo(u, v)
    }
    pen.fillStyle = '#405036'
    pen.fill()
    const trees = stand.map(tree => ({...tree, at: project(tree.x, tree.z)}))
    for (const {at: [x,y], width} of trees) {
      pen.beginPath()
      pen.ellipse(x, y, width * .44, width * .15, 0, 0, Math.PI * 2)
      pen.fillStyle = '#09180d66'
      pen.fill()
    }
    trees.sort((a, b) => a.at[2] - b.at[2])
    for (const {at: [x, y], width, height, variant} of trees) {
      pen.drawImage(sprites[variant], x - width / 2, y - height * .93, width, height * .93)
    }
    pen.restore()
  }
  save('timber-pair.webp', pair.toBuffer('image/webp', 94))
}

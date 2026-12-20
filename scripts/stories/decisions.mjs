// Offline preparation only. Run from scripts/stories, see docs/stories.md.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { contours, geoPath, interpolateRgb, piecewise } from 'd3'
import proj4 from 'proj4'

const src = (process.env.TECH_DEMO || '../../../tech-demo') + '/src/'
const read = (name) => JSON.parse(readFileSync(src + name + '.json'))
const demo = (name) => read('showcase/data/' + name)
const folder = '../../assets/stories/from-map-to-decision/'
mkdirSync(folder, { recursive: true })
const save = (name, data) => writeFileSync(folder + name, Buffer.isBuffer(data) ? data : JSON.stringify(data))
const collection = (features) => ({ type: 'FeatureCollection', features })
const feature = (type, coordinates, id, label, labelFr, extra) => ({
  type: 'Feature',
  properties: { id, label, labelFr, ...extra },
  geometry: { type, coordinates },
})
const round = (v) => Math.round(v * 100) / 100
const { analysis, settingsMaxGradePercent, costs } = demo('access-road')
const region = 'pages/dev-lidar/regional/data/'
const { layers, sheet } = read(region + 'catalog')
assert.equal(sheet, '093G086444')
const projection = proj4(
  '+proj=aea +lat_1=50 +lat_2=58.5 +lat_0=45 +lon_0=-126 +x_0=1000000 +y_0=0 +ellps=GRS80 +towgs84=-0.991,1.9072,0.5129,0.0257899075194932,0.0096500989602704,0.0116599432323421,0 +units=m +no_defs',
)
const extent = 600,
  west = 36,
  north = 80
function grid(id) {
  const { width, height, offset, file, resolution } = layers.find((layer) => layer.id === id)
  const values = gunzipSync(readFileSync(src + region + file))
  assert.equal(values.length, width * height * 2)
  assert.equal(resolution, 1)
  return Float32Array.from({ length: extent ** 2 }, (_, i) => {
    const v = values.readUInt16LE(2 * ((north + Math.floor(i / extent)) * width + west + (i % extent)))
    if (id === 'bem') assert.notEqual(v, 65535)
    return v === 65535 ? NaN : v / 100 + offset
  })
}
const ground = grid('bem'),
  heights = grid('chm')
const origin = layers.find((l) => l.id === 'bem')
const stations = analysis.stations.map(({ coordinate, chainage, groundElevation, designElevation }) => {
  const [east, up] = projection.forward(coordinate)
  const x = round(east - origin.left - west),
    y = round(origin.top - up - north)
  assert(x > 0 && x < extent && y > 0 && y < extent)
  assert(Math.abs(ground[Math.floor(y) * extent + Math.floor(x)] - groundElevation) < 1)
  return {
    x,
    y,
    at: round(chainage),
    ground: groundElevation,
    design: designElevation,
    delta: round(designElevation - groundElevation),
  }
})
const road = analysis.stations.map((p) => p.coordinate)
save(
  'road.geojson',
  collection([feature('LineString', road, 'road', 'Proposed road · 569 m', 'Route proposée · 569 m')]),
)
save(
  'work.geojson',
  collection(
    stations.flatMap((s, i) => {
      if (![290, 400].includes(s.at)) return []
      const cm = Math.round(Math.abs(s.delta) * 100)
      return [
        feature(
          'Point',
          road[i],
          'site' + i,
          s.at + ' m · ' + (s.delta < 0 ? 'Cut ' : 'Fill ') + cm + ' cm',
          s.at + ' m · ' + (s.delta < 0 ? 'Déblai ' : 'Remblai ') + cm + ' cm',
        ),
      ]
    }),
  ),
)
// Render from the original one-metre grids. Compact the interactive mesh
// into two-metre cells using the mean ground and highest valid return.
const n = extent / 2
const terrain = Buffer.alloc(n * n * 7)
const canopyRamp = piecewise(interpolateRgb, ['#bdc694', '#6fa077', '#2f8169', '#125647', '#123f3d'])
const soilRamp = piecewise(interpolateRgb, ['#296087', '#79acbb', '#d1d9bc', '#f7e1a0'])
const paint = (n) => {
  const canvas = createCanvas(n, n)
  return canvas.getContext('2d')
}
const webp = (name, ctx) => save(name + '.webp', ctx.canvas.toBuffer('image/webp', 93))
const relief = paint(extent),
  still = paint(1200)
const light = (a, i, w) => {
  const dx = (a[i + 1] ?? a[i]) - (a[i - 1] ?? a[i]),
    dy = (a[i + w] ?? a[i]) - (a[i - w] ?? a[i])
  return Math.max(0.57, Math.min(1.24, 1 + (dx + dy) * 0.42))
}
const surface = ground.map((g, i) => g + (heights[i] || 0))
const rgb = (colour, k) => colour.match(/\d+/g).map((c) => Math.max(0, Math.min(255, Math.round(c * k))))
for (let i = 0; i < ground.length; i++) {
  const x = i % extent,
    y = Math.floor(i / extent)
  relief.fillStyle =
    'rgb(' + rgb(soilRamp(Math.max(0, Math.min(1, (ground[i] - 740) / 65))), light(ground, i, extent)) + ')'
  relief.fillRect(x, y, 1, 1)
  if (x % 2 || y % 2) continue
  const group = [i, i + 1, i + extent, i + extent + 1]
  const g = group.reduce((s, j) => s + ground[j], 0) / 4
  const h = Math.max(...group.map((j) => heights[j] || 0))
  const offset = ((y / 2) * n + x / 2) * 7
  terrain.writeUInt16LE(Math.round((g - 700) * 100), offset)
  terrain.writeUInt16LE(Math.round(h * 100), offset + 2)
  terrain.set(rgb(canopyRamp(Math.min(1, h / 34)), light(surface, i, extent)), offset + 4)
}
// Hillshade and five-metre contours on the plan.
relief.strokeStyle = '#143b5080'
const pen = geoPath(null, relief)
for (const line of contours()
  .size([extent, extent])
  .thresholds(Array.from({ length: 14 }, (_, i) => 740 + i * 5))(ground)) {
  relief.lineWidth = line.value % 25 ? 0.52 : 1.25
  relief.beginPath()
  pen(line)
  relief.stroke()
}
webp('hill', relief)
save('terrain.bin', terrain)
const photo = paint(1200)
photo.drawImage(relief.canvas, 0, 0, 1200, 1200)
function stroke(ctx, points, color, width) {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}
function circle(ctx, x, y, r, color) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}
const path = stations.map((s) => [s.x * 2, s.y * 2])
function drawRoute(ctx, points) {
  stroke(ctx, points, '#ffffff', 15)
  stroke(ctx, points, '#c14d2e', 9)
  for (const [x, y] of [points[0], points.at(-1)]) {
    circle(ctx, x, y, 21, '#fff')
    circle(ctx, x, y, 15, '#0b2b4a')
  }
}
drawRoute(photo, path)
webp('profile', photo)
// Oblique still and story card. Each sample casts a vertical stroke.
const project = (x, z, e) => [
  600 + 1.36 * (0.84 * (x - 300) - 0.54 * (z - 300)),
  620 + 1.36 * (0.62 * (0.54 * (x - 300) + 0.84 * (z - 300)) - 1.55 * (e - 775)),
]
for (let z = 0; z < extent; z++)
  for (let x = 0; x < extent; x++) {
    const i = z * extent + x,
      h = heights[i] || 0
    const [u, v] = project(x, z, surface[i])
    still.fillStyle = 'rgb(' + rgb(canopyRamp(Math.min(h / 32, 1)), light(surface, i, extent)) + ')'
    still.fillRect(u, v, 2.4, 3 + 2.1 * h)
  }
drawRoute(
  still,
  stations.map((s) => project(s.x, s.y, s.design + 16)),
)
webp('hillside', still)
const city = demo('prince-george')
const electronic = city.categories.find((c) => c.id === 'electronics')
const { areas, reach } = city
const { best } = electronic
const stores = city.stores.filter((s) => s.category === electronic.id)
const location = best.at
save(
  'existing.geojson',
  collection(
    electronic.storeShapes.features.map(({ geometry }, i) =>
      feature(geometry.type, geometry.coordinates, 'current' + i, '8 min · existing store', '8 min · magasin actuel'),
    ),
  ),
)
const districts = areas.features.map(({ geometry, properties: { id, households, population } }, i) => ({
  type: 'Feature',
  geometry,
  properties: {
    id,
    households,
    population,
    band: reach.band[i],
    gap: electronic.state[i] === 2,
    label: households + ' households',
    labelFr: households + ' ménages',
  },
}))
save('districts.geojson', collection(districts))
save(
  'times.geojson',
  collection(
    reach.shapes.features.map(({ geometry, properties: { minutes } }) =>
      feature(geometry.type, geometry.coordinates, 't' + minutes, minutes + ' min', minutes + ' min', { minutes }),
    ),
  ),
)
save(
  'shops.geojson',
  collection(stores.map((s, i) => feature('Point', s.at, 'shop' + i, 'Listed store', 'Commerce répertorié'))),
)
save(
  'candidate.geojson',
  collection(
    best.shape.features.map(({ geometry }, i) =>
      feature(
        geometry.type,
        geometry.coordinates,
        'option' + i,
        '8 min · proposed location',
        '8 min · emplacement proposé',
      ),
    ),
  ),
)
const trace = demo('trace-glass')
const legs = trace.legs.map((l, i) =>
  feature(
    'LineString',
    l.coordinates,
    'leg' + i,
    i ? 'To glassworks' : 'To cooperative',
    i ? 'Vers la verrerie' : 'Vers la coopérative',
    { km: l.km },
  ),
)
save('delivery.geojson', collection(legs))
const stops = [trace.legs[0].coordinates[0], ...trace.legs.map((l) => l.coordinates.at(-1))]
// A selection in the full map needs the same evidence as the on-map
// labels. The invoice is a separate record from the missing weigh-in.
const [pickup, weighIn, invoice, receipt] = trace.records
assert.equal(weighIn.status, 'missing')
const weight = (record, lang) => record.kg.toLocaleString(lang) + ' kg'
const handovers = [
  ['Collection', 'Collecte', weight(pickup, 'en-CA'), weight(pickup, 'fr-CA')],
  [
    'Cooperative',
    'Coopérative',
    'No weigh-in · Invoiced ' + weight(invoice, 'en-CA'),
    'Pesée manquante · Facture de ' + weight(invoice, 'fr-CA'),
  ],
  ['Glassworks', 'Verrerie', 'Received ' + weight(receipt, 'en-CA'), 'Reçu ' + weight(receipt, 'fr-CA')],
]
save(
  'stops.geojson',
  collection(
    stops.map((p, i) => {
      const [name, nameFr, note, noteFr] = handovers[i]
      return feature('Point', p, 'stop' + i, name + ' · ' + note, nameFr + ' · ' + noteFr, { name, nameFr })
    }),
  ),
)
const background = Object.values(read('pages/dev-trace/porto-alegre-routes')).map((l) => l.coordinates)
const { length, maxGradePercent, cutVolumeM3, fillVolumeM3, estimatedCost } = analysis
save('decisions.json', {
  extent,
  stations,
  road: {
    length,
    limit: settingsMaxGradePercent,
    maxGradePercent,
    cutVolumeM3,
    fillVolumeM3,
    estimatedCost,
    surfacing: costs.find((c) => c.item === 'Surfacing').amount,
  },
  start: road[0],
  totals: reach.totals,
  newRoadMinutes: reach.newRoadMinutes,
  dots: city.dots,
  perDot: city.householdsPerDot,
  market: {
    location,
    minutes: electronic.minutes,
    total: electronic.total,
    unreached: electronic.unreached,
    gain: best.gain,
  },
  records: trace.records.map(({ kg, status }) => ({ kg, status })),
  background,
})
// The no-script maps are local drawings of the very same geometries.
const projector =
  ([lon, lat], scale) =>
  ([x, y]) => [600 + (x - lon) * Math.cos((lat * Math.PI) / 180) * scale, 600 - (y - lat) * scale]
function fill(ctx, points, colour) {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.fillStyle = colour
  ctx.fill()
}
for (const markets of [false, true]) {
  const c = paint(1200),
    project = projector([-122.77, 53.92], 4300)
  for (const { geometry } of districts) {
    for (const ring of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
      fill(c, ring[0].map(project), '#d5e2e6')
      stroke(c, ring[0].map(project), '#fff', 1.2)
    }
  }
  const regions = markets ? best.shape : reach.shapes
  for (const shape of regions.features) {
    const points = shape.geometry.coordinates[0].map(project)
    fill(c, points, '#12867436')
    stroke(c, points, '#128674', 3)
  }
  for (const [x, y, i] of city.dots) {
    const [u, v] = project([x, y])
    circle(
      c,
      u,
      v,
      2.9,
      markets
        ? districts[i].properties.gap
          ? '#ce542e'
          : '#466a83'
        : ['#093e53', '#007f77', '#349f83'][reach.band[i]] || '#8093a4',
    )
  }
  if (markets) for (const { at } of stores) circle(c, ...project(at), 10, '#092e50')
  circle(c, ...project(markets ? location : road[0]), 18, '#fff')
  circle(c, ...project(markets ? location : road[0]), 12, '#c94f30')
  webp(markets ? 'market' : 'reach', c)
}
const delivery = paint(1200),
  projectCity = projector([-51.2, -29.979], 8100)
for (const line of background) stroke(delivery, line.map(projectCity), '#7a95a860', 4)
for (const [i, l] of legs.entries())
  stroke(delivery, l.geometry.coordinates.map(projectCity), i ? '#cd6448' : '#218779', 11)
for (const stop of stops) {
  circle(delivery, ...projectCity(stop), 22, 'white')
  circle(delivery, ...projectCity(stop), 15, '#0b2b4a')
}
webp('trace', delivery)

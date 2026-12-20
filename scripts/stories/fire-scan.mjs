// A 20 m square inside the paired survey. Rows increase to the north.
// X and Y are local millimetres. Elevation and height are centimetres.
export const size = 20
export const palette = ['#52738c', '#0c8273', '#63b069', '#fae88a']
export const landscapeColors = ['#123b36', '#176145', '#43884d', '#a1be61']
const ramps = [palette, landscapeColors].map((colors) =>
  colors.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))),
)

export function heightColor(height, landscape = false) {
  const stops = ramps[+landscape]
  const t = Math.max(0, Math.min(3, height / 10))
  const i = Math.min(2, Math.floor(t))
  return stops[i].map((v, j) => Math.round(v + (stops[i + 1][j] - v) * (t - i)))
}

export function readScan(bytes) {
  const posts = (size + 1) ** 2
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (data.byteLength <= 2 * posts || (data.byteLength - 2 * posts) % 8)
    throw new Error('Incomplete LiDAR survey')
  const ground = Float32Array.from({ length: posts }, (_, i) => data.getInt16(i * 2, true) / 100)
  const maxima = new Int16Array(size * size).fill(-1)
  const points = []
  for (let k = 2 * posts; k < data.byteLength; k += 8) {
    const x = data.getInt16(k, true) / 1000,
      y = data.getInt16(k + 2, true) / 1000
    const z = data.getInt16(k + 4, true) / 100,
      cm = data.getInt16(k + 6, true)
    if (x < 0 || x >= size || y < 0 || y >= size || cm < 0) throw new Error('Invalid return')
    const index = Math.floor(y) * size + Math.floor(x)
    maxima[index] = Math.max(maxima[index], cm)
    points.push({ x, y, z, height: cm / 100 })
  }
  if (maxima.includes(-1)) throw new Error('Missing data inside the comparison')
  return { ground, points, maxima }
}

// The landscape keeps one measured return per occupied 60 cm cube above
// 50 cm. Positions and terrain use the same survey datum as the close-up.
export const extent = 200
export const gap = { east: 52, north: -35 }
export function landscapeScan(bytes) {
  const posts = (extent + 1) ** 2
  const start = 5 * posts
  if (bytes.byteLength <= start || (bytes.byteLength - start) % 8) throw new Error('Incomplete landscape')
  const raw = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const cm = (i) => raw.getInt16(i, true) / 100
  const ground = Float32Array.from({ length: posts }, (_, i) => cm(2 * i))
  const rgb = bytes.subarray(2 * posts, start)
  return {
    ground,
    rgb,
    count: (bytes.length - start) / 8,
    each(visit) {
      for (let k = start; k < bytes.length; k += 8)
        visit(cm(k) + extent / 2, cm(k + 2) + extent / 2, cm(k + 4), cm(k + 6))
    },
  }
}

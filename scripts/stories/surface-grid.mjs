// The same metre samples drive the map, the three reliefs and the readings.
// Heights and elevations stay in integer centimetres until display.
export const surfaces = ['surface', 'height', 'ground']
export const examples = [
  [180, 213],
  [133, 132],
  [95, 170],
  [230, 120],
]
export const stackTilt = Math.acos(0.22)
export const stackAngle = Math.PI / 5
export const stackSpacing = 167
export const stackWidth = 436

export function sampleAt(ground, canopy, i) {
  return { surface: ground[i] + canopy[i], height: canopy[i], ground: ground[i] }
}

export function formatReadings(values, lang) {
  const metres = new Intl.NumberFormat(lang + '-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return Object.fromEntries(surfaces.map(name => [name, values ? metres.format(values[name] / 100) + ' m' : '—']))
}

// Keep the static projector, live mesh and marker in the same local frame.
const limits = { surface: [945, 69], height: [0, 39], ground: [945, 33] }
export function level(name, metres) {
  const [low, range] = limits[name]
  return metres - low - range / 2
}
export function projectSample(x, y, z) {
  const sin = Math.sin(stackAngle),
    cos = Math.cos(stackAngle)
  return [x * cos - z * sin, (x * sin + z * cos) * Math.cos(stackTilt) - y * Math.sin(stackTilt)]
}

// Use separate ramps for absolute elevation and height above ground.
export function surfaceGrid(name, ground, canopy, n, bare) {
  const y = new Float32Array(n * n)
  const rgb = new Uint8ClampedArray(n * n * 3)
  const [low, range] = limits[name]
  const ramp =
    name === 'surface'
      ? [
          [15, 57, 66],
          [16, 109, 93],
          [82, 157, 103],
          [173, 205, 112],
          [255, 245, 176],
        ]
      : [
          [232, 227, 203],
          [170, 204, 121],
          [58, 163, 119],
          [17, 112, 101],
          [6, 58, 71],
        ]
  for (let i = 0; i < y.length; i++) {
    const metres = sampleAt(ground, canopy, i)[name] / 100
    y[i] = level(name, metres)
    if (name === 'ground') {
      // A one-metre contour where neighbouring cells cross a whole metre.
      const contour = i % n && Math.floor(metres) !== Math.floor(ground[i - 1] / 100)
      for (let k = 0; k < 3; k++) rgb[i * 3 + k] = bare[i * 3 + k] * (contour ? 0.74 : 1)
    } else {
      const t = Math.min(3.999, Math.max(0, ((metres - low) / range) * 4))
      const j = Math.floor(t)
      const shade = i >= n ? 1 + Math.max(-0.34, Math.min(0.13, (y[i] - y[i - n]) * 0.09)) : 1
      for (let k = 0; k < 3; k++) rgb[i * 3 + k] = (ramp[j][k] + (ramp[j + 1][k] - ramp[j][k]) * (t - j)) * shade
    }
  }
  return { y, colors: new Uint8Array(rgb.buffer) }
}

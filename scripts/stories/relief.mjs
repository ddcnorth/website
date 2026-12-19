// The plan uses the surveyed canopy grid. All oblique views use the same
// orthographic camera and terrain. Crown silhouettes illustrate measured peaks.
import { createCanvas } from '@napi-rs/canvas'

const lowerCover = cm => cm > 300 && cm <= 1000

const blend = (a, b, t) => a.map((v, i) => v + t * (b[i] - v))
const sample = (a, n, x, y) => a[Math.max(0, Math.min(n - 1, y)) * n + Math.max(0, Math.min(n - 1, x))]
const project = (x, y, z) => [
  Math.round((x * .866 - y * .5 + 155) * 4),
  Math.round((57 + (x * .5 + y * .866) * .575 - (z - 940) * .82) * 4),
]

function surface(ground, height, bare) {
  if (bare) return blend([90, 137, 166], [239, 226, 191], (ground - 945) / 33)
  if (height < 2) return blend([158, 150, 100], [97, 119, 62], height / 2)
  return blend([20, 78, 64], [181, 221, 117], Math.min(1, height / 31))
}

// Seed the foliage texture so every rebuild and every swipe lines up.
function texture() {
  let seed = 807
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function drawRelief(canvas, data, mode, sprites) {
  const { size: n, ground, canopy, trees } = data
  const bare = mode === 'bare'
  const plan = mode === 'plan'
  const w = (canvas.width = plan ? n : 1680)
  const h = (canvas.height = plan ? n : 1160)
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(w, h)
  const pixels = image.data
  const random = texture()
  function paint(x, y, colour, light, opacity = 1) {
    if (x < 0 || x >= w || y < 0 || y >= h) return
    const i = (y * w + x) * 4
    pixels[i] = colour[0] * light
    pixels[i + 1] = colour[1] * light
    pixels[i + 2] = colour[2] * light
    pixels[i + 3] = 255 * opacity
  }
  const z = ground.map((g, i) => (g + (plan ? canopy[i] : 0)) / 100)
  const elevation = (x, y) => sample(z, n, x, y)
  // Trace towards the light on the metre grid, in centimetres of elevation.
  function shaded(x, y, level) {
    for (let d = 1; d < 36 && d <= x && d <= y; d++) {
      const i = (y - d) * n + x - d
      if (ground[i] + canopy[i] > level + d * 120) return true
    }
    return false
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x
      const height = canopy[i] / 100
      const dx = elevation(x + 1, y) - elevation(x - 1, y)
      const dy = elevation(x, y + 1) - elevation(x, y - 1)
      const normal = bare ? .55 : 2
      const sun = (normal + .72 * dx + .62 * dy) / Math.hypot(dx, dy, normal)
      let light = .5 + Math.max(-.25, sun) * .62
      if (!bare && shaded(x, y, z[i] * 100)) light *= plan ? .62 : .52
      if (plan) {
        paint(x, y, surface(ground[i] / 100, height, false), light)
        continue
      }
      // A thin, softly feathered terrain surface with no extruded sides.
      const [u, v] = project(x, y, z[i])
      const edge = Math.min(1, (Math.min(x, y, n - x - 1, n - y - 1) + random()) / 10)
      const opacity = edge * edge * (3 - 2 * edge)
      const colour = bare ? surface(z[i], 0, true) : blend([176, 166, 112], [44, 80, 52], Math.min(1, height / 4))
      if (bare && ground[i] % 500 < 12) light *= .78
      for (let row = -3; row <= 3; row++) {
        for (let col = -3; col <= 3; col++) {
          const grain = bare ? 1 : .8 + random() * .4
          paint(u + col, v + row, colour, light * grain, opacity)
        }
      }
    }
  }

  ctx.putImageData(image, 0, 0)
  if (plan || bare) return
  // A shaded copy avoids applying a compositing filter to thousands of draws.
  const shadow = sprites.map(sprite => {
    const copy = createCanvas(sprite.width, sprite.height)
    const dark = copy.getContext('2d')
    dark.drawImage(sprite, 0, 0)
    dark.globalCompositeOperation = 'source-atop'
    dark.fillStyle = 'rgba(5, 28, 30, .53)'
    dark.fillRect(0, 0, copy.width, copy.height)
    return copy
  })
  function choose(x, y, cm) {
    const level = sample(ground, n, x, y) + cm
    const variants = shaded(x, y, level) ? shadow : sprites
    return variants[Math.floor(random() * variants.length)]
  }
  // Choose the same variant for each peak in both views before adding lower cover.
  const foliage = trees.map(({ xy, height, area }) => ({
    xy, height, width: Math.sqrt(area / Math.PI) * 8,
    sprite: choose(Math.floor(xy[0]), Math.floor(xy[1]), height * 100),
  }))
  if (mode === 'forest') {
    // Each metre of lower cover contributes a patch of branch texture at
    // the measured height. It is a surface sample, never an inferred stem.
    canopy.forEach((cm, i) => {
      if (!lowerCover(cm)) return
      foliage.push({
        xy: [i % n + .5, Math.floor(i / n) + .5], height: cm / 100,
        width: 4.25 + random() * 2.8, sprite: choose(i % n, Math.floor(i / n), cm),
        patch: true,
      })
    })
  }
  const depth = t => t.xy[0] * .5 + t.xy[1] * .866
  for (const { xy: [x, y], height, width, sprite, patch } of foliage.sort((a, b) => depth(a) - depth(b))) {
    const base = sample(ground, n, Math.floor(x), Math.floor(y)) / 100
    const [u, root] = project(x, y, base)
    const [, top] = project(x, y, base + height)
    if (patch) {
      // Use only the leafy middle of a crown, with no tip or trunk.
      ctx.drawImage(sprite, 0, sprite.height * .07, sprite.width, sprite.height * .7,
        u - width / 2, top, width, root - top)
    } else {
      ctx.drawImage(sprite, u - width / 2, top, width, root - top)
    }
  }
}

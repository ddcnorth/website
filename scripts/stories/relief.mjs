// Orthographic view from the south-east. Draw metre columns back to front,
// with identical projection and scale on both sides of the comparison.
const blend = (a, b, t) => [
  a[0] + t * (b[0] - a[0]),
  a[1] + t * (b[1] - a[1]),
  a[2] + t * (b[2] - a[2]),
]

function surface(ground, height, bare) {
  if (bare) return blend([90, 137, 166], [239, 226, 191], (ground - 945) / 33)
  if (height < 2) return blend([158, 150, 100], [97, 119, 62], height / 2)
  return blend([20, 78, 64], [181, 221, 117], Math.min(1, height / 31))
}

export function drawRelief(canvas, data, mode) {
  const { size: n, ground, canopy } = data
  const bare = mode === 'bare'
  const plan = mode === 'plan'
  const scale = 4
  const w = (canvas.width = plan ? n : 1680)
  const h = (canvas.height = plan ? n : 1160)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const image = ctx.createImageData(w, h)
  const pixels = image.data
  const z = ground.map((g, i) => (g + (bare ? 0 : canopy[i])) / 100)
  const sample = (x, y) => z[Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))]
  const paint = (i, colour, light) => {
    pixels[i] = colour[0] * light
    pixels[i + 1] = colour[1] * light
    pixels[i + 2] = colour[2] * light
    pixels[i + 3] = 255
  }
  const soilColour = [61, 86, 102]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x
      const base = ground[i] / 100
      const height = bare ? 0 : canopy[i] / 100
      const colour = surface(base, height, bare)
      const dx = sample(x + 1, y) - sample(x - 1, y)
      const dy = sample(x, y + 1) - sample(x, y - 1)
      const normal = bare ? 0.55 : 2
      const sun = (normal + 0.72 * dx + 0.62 * dy) / Math.hypot(dx, dy, normal)
      let light = 0.5 + Math.max(-0.25, sun) * 0.62
      // Shadows cast to the south-east by higher returns.
      for (let d = 1; !bare && d < 36 && d <= x && d <= y; d++) {
        if (z[i - d * (n + 1)] > z[i] + d * 1.2) {
          light *= 0.62
          break
        }
      }
      if (bare && ground[i] % 500 < 12) light *= 0.78
      if (plan) {
        paint(i * 4, colour, light)
        continue
      }
      const left = Math.floor((x * 0.866 - y * 0.5 + 154) * scale)
      const depth = 52 + (x * 0.5 + y * 0.866) * 0.56
      const top = Math.round((depth - (z[i] - 940) * 0.83) * scale)
      const soil = Math.round((depth - (base - 940) * 0.83) * scale)
      const bottom = Math.round((depth + 8) * scale)
      for (let row = top; row <= bottom; row++) {
        const side = row > soil + 2
        const shade = row <= top + 2 ? light : side ? (y === n - 1 ? 0.7 : 0.45) : light * 0.68
        for (let col = left; col < left + 6; col++) paint(4 * (row * w + col), side ? soilColour : colour, shade)
      }
    }
  }
  ctx.putImageData(image, 0, 0)
}

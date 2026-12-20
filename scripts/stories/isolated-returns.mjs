// Offline display filter only. Use XYZ in metres, including absolute
// elevation, so points far above a dense canopy cannot borrow its support.
export function isolatedReturns(each) {
  const bins = new Map()
  const points = []
  const radius = 2
  const bin = (v) => Math.floor(v / radius)
  // The surveys span 200 m or less per axis. Leave room for adjacent bins.
  const key = (x, y, z) => (x * 256 + y) * 256 + z
  each((x, y, z, h) => {
    const id = key(bin(x), bin(y), bin(z))
    const point = { x, y, z, h, id }
    if (!bins.has(id)) bins.set(id, [])
    bins.get(id).push(point)
    points.push(point)
  })
  const offsets = []
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) offsets.push(key(x, y, z))
  // Most points have enough neighbours in the same bin.
  offsets.sort((a, b) => Math.abs(a) - Math.abs(b))
  const isolated = []
  points.forEach((p, i) => {
    if (p.h < 2) return
    let count = 0
    for (const delta of offsets) {
      const candidates = bins.get(p.id + delta)
      if (!candidates) continue
      for (const q of candidates) {
        if (p === q) continue
        if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 > radius ** 2) continue
        if (++count === 3) return
      }
    }
    isolated.push(i)
  })
  return isolated
}

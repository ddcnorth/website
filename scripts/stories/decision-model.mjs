// Keep all scenario arithmetic independent of the display locale and DOM.
export function roadBudget(road, unitRate) {
  const surfacing = road.surfaceVolume * unitRate
  const other = road.estimatedCost - road.surfacing
  // The published baseline is rounded to six decimals.
  const difference = surfacing - road.surfacing
  return { surfacing, other, total: other + surfacing, change: Math.abs(difference) < 0.005 ? 0 : difference }
}

// Reuse only measured bands. The network portion of each journey is fixed.
export function tripMinutes(data, band, approach) {
  return data.totals[band].minutes - data.newRoadMinutes + approach
}

export const kilograms = (pounds) => pounds * 0.45359237
export const tonnes = (weights) => kilograms(weights.reduce((sum, weight) => sum + weight, 0)) / 1000

export const dateLabel = (date, fr) =>
  new Date(date).toLocaleDateString(fr ? 'fr-CA' : 'en-CA', { day: 'numeric', month: 'long', timeZone: 'UTC' })

export function travelReadings(data, approach = data.newRoadMinutes) {
  // Both English and French use the same unit and plural for whole minutes.
  const duration = (n) => n + (n === 1 ? ' minute' : ' minutes')
  const [short, middle, long] = data.totals.map((_, i) => duration(tripMinutes(data, i, approach)))
  return { short, middle, long, approach: duration(approach) }
}

// The story track already eases progress in both directions. Shrink the
// extent geometrically for a steady zoom, keeping the receiver in view.
// Works in geographic or local projected coordinates, including y-down.
export function deliveryBounds(bounds, south, progress) {
  if (progress === 0) return bounds
  const scale = 2 ** (-2 * progress)
  const mid = bounds[0].map((v, axis) => (v + bounds[1][axis]) / 2)
  return bounds.map((corner) =>
    corner.map((v, axis) => south[axis] + (v - south[axis] + (south[axis] - mid[axis]) * progress) * scale),
  )
}

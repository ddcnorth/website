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

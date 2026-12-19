// Both the static illustrations and the interactive maps use these breaks.
// Net volume is a rate. The inventory already weights biomass by clipped area.
export const symbolSize = { maxRadius: 7.8, minRadius: 2.6 }
export const heightColors = ['#e5ae42', '#95c966', '#26977c', '#0e645e', '#09354d']
export const scales = {
  timber: { step: 90, unit: 'm³/ha', colors: ['#183950', '#266763', '#389981', '#99d78f', '#ffdb80'] },
  carbon: { step: 28, unit: 't C/ha', colors: ['#202f55', '#455593', '#4187b2', '#69c3cf', '#c0f5dd'] },
}

export function rate(cell, metric, fraction) {
  if (!cell.ha || cell.net == null) return null
  if (metric === 'timber') return cell.net
  return cell.biomass == null ? null : cell.biomass * fraction / cell.ha
}

export function band(value, metric) {
  return value == null ? null : Math.min(4, Math.floor(value / scales[metric].step))
}

// A GeoToolkit category matches string keys exactly and uses them as legend labels.
export function bandLabel(value, metric) {
  const index = band(value, metric)
  if (index == null) return null
  const { step } = scales[metric]
  return index === 4 ? '≥ ' + index * step : index * step + ' – <' + (index + 1) * step
}

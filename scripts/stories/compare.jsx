import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Expand, SurveyMap, useExpanded } from './map'
import { MapSwipe } from './vendor/map-swipe'

const fr = document.documentElement.lang === 'fr'

// Both views use identical map coordinates. The overlay passes taps through
// to the lower map, so selection works on either side of the handle.
export function Compare({ left, right, leftLabel, rightLabel, square = false }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    if (fr) ref.current.querySelector('[role=slider]').setAttribute('aria-label', 'Comparer les vues « ' + leftLabel + ' » et « ' + rightLabel + ' »')
  }, [leftLabel, rightLabel])
  return <>
    <div ref={ref} class={square ? 'reveal square' : 'reveal'}>
      <MapSwipe {...{ left, right, leftLabel, rightLabel }} />
    </div>
    <div class="art-bar reveal-key">
      <strong>{leftLabel}</strong><span>{fr ? 'Faire glisser' : 'Drag to compare'}</span><strong>{rightLabel}</strong>
    </div>
  </>
}

export function Relief({ data, image, left, right, compare, alternate, alternateLabel }) {
  const [switched, toggle] = useState(false)
  const label = switched ? alternateLabel : right
  const [map, show] = useState(false)
  const ref = useRef(null)
  const expand = useExpanded(ref)
  const mode = data && <button class="map-mode" onClick={() => show(!map)}>
    {map ? (fr ? 'Vue en relief' : 'Relief view') : (fr ? 'Carte' : 'Map view')}
  </button>
  return <div ref={ref} class={map ? 'relief-map' : 'relief'}>
    {map ? <SurveyMap data={data} tools={mode} expansion={expand}>{live => live ? null :
    <div class="plot"><img src={data.plan} alt={left} /></div>
  }</SurveyMap> : <>
    {mode}
    <div class="map-tools"><Expand {...expand} /></div>
    <Compare left={<img src={image.src} alt={image.alt} />}
      right={<img src={switched ? alternate : compare} alt={label} />}
      leftLabel={left} rightLabel={label} />
    {alternate && <div class="art-bar relief-options" role="group" aria-label={fr ? 'Vue de droite' : 'Right view'}>
      <span>{fr ? 'Comparer avec' : 'Compare with'}</span>
      <span class="cycle">
        <button aria-pressed={!switched} onClick={() => toggle(false)}>{right}</button>
        <button aria-pressed={switched} onClick={() => toggle(true)}>{alternateLabel}</button>
      </span>
    </div>}
    </>}
  </div>
}

// The two bars in each comparison share a linear scale starting at zero.
export function Bars({ rows, caption }) {
  const max = Math.max(1, ...rows.map(row => row.amount ?? 0))
  return <div class="bar-comparison">
    {rows.map(({ label, amount, display }) => <div class="bar-row" key={label}>
      <div><span>{label}</span><strong>{display}</strong></div>
      <div class="bar-track" aria-hidden="true">
        <div style={{ width: (100 * (amount ?? 0) / max) + '%' }} />
      </div>
    </div>)}
    {caption && <p>{caption}</p>}
  </div>
}

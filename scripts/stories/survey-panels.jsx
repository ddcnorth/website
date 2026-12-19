import { render } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { SurveyMap } from './map'
import { Bars, Compare } from './compare'
import { band, rate, scales } from './metrics.mjs'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => fr ? french : en
const format = new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const value = n => format.format(n)
const points = cell => cell.ring.join(' ')

function selectPoint(event, pick) {
  const { x, y } = event.currentTarget.getScreenCTM().inverse().transformPoint({x: event.clientX, y: event.clientY})
  pick(x, y)
}

function Cycle({ index, items, choose, name }) {
  const move = by => choose(items[(index + by + items.length) % items.length])
  return <span class="cycle">
    <button aria-label={t('Previous', 'Précédent') + ' · ' + name} onClick={() => move(-1)}>←</button>
    <button aria-label={t('Next', 'Suivant') + ' · ' + name} onClick={() => move(1)}>→</button>
  </span>
}

function Crowns({ data, plan, chart }) {
  const { size, trees, plot } = data
  const [tree, select] = useState(() => trees.find(item => item.id === data.reading.peak) ?? trees.reduce((a, b) => a.height > b.height ? a : b))
  data.reading.peak = tree.id
  // Keep one path for the whole forest, then pick the nearest peak to a tap.
  const dots = useMemo(() => trees.map(({ xy: [x,y] }) => `M${x} ${y}h.01`).join(''), [trees])
  function pick(x, y) {
    const distance = peak => Math.hypot(peak.xy[0] - x, peak.xy[1] - y)
    select(trees.reduce((a, b) => distance(a) < distance(b) ? a : b))
  }
  const map = show => <svg viewBox={`0 0 ${size} ${size}`} onClick={event => selectPoint(event, pick)} role="img"
    aria-label={show ? t('Treetops', 'Cimes') : t('Canopy', 'Canopée')}>
    <image href={plan} width={size} height={size} />
    {show && <path d={dots} stroke="#f8ffda" stroke-width="2.2" stroke-linecap="round" />}
    <polygon points={points(plot)} fill="none" stroke="#ffa379" stroke-width="1.8" stroke-dasharray="3 1" />
    <circle cx={tree.xy[0]} cy={tree.xy[1]} r="6" stroke="#122538" stroke-width="3" fill="none" />
    <circle cx={tree.xy[0]} cy={tree.xy[1]} r="6" stroke="#ffb080" stroke-width="1.8" fill="none" />
  </svg>
  return <>
    {createPortal(<Bars rows={[
      { label: tree.id, amount: tree.height, display: value(tree.height) + ' m' },
      { label: t('Mean peak height', 'Hauteur moyenne des cimes'), amount: data.meanHeight, display: value(data.meanHeight) + ' m' },
    ]} />, chart)}
    <SurveyMap view="crowns" data={data} pick={pick}>{() =>
      <Compare square left={map(false)} right={map(true)} leftLabel={t('Canopy', 'Canopée')} rightLabel={t('Treetops', 'Cimes')} />
    }</SurveyMap>
    <div class="art-bar">
      <output><strong>{tree.id} · {value(tree.height)} m</strong><br />{t('Crown', 'Houppier')} · {tree.area} m²</output>
      <Cycle index={trees.indexOf(tree)} items={trees} choose={select} name={t('Treetop', 'Cime')} />
    </div>
    <p class="plot-note">{t('Select a treetop on either side to compare its height.', 'Choisissez une cime à gauche ou à droite du curseur pour comparer sa hauteur.')}</p>
  </>
}

function Search({ data, plan, chart }) {
  const [show, toggle] = useState(data.reading.show ?? false)
  data.reading.show = show
  const peaks = data.trees.filter(tree => tree.cell === data.focus)
  return <>
    {createPortal(<Bars rows={[
      { label: t('Visible peaks', 'Cimes visibles'), amount: peaks.length, display: peaks.length },
      { label: t('Estimated stems over 10 m', 'Tiges estimées de plus de 10 m'), amount: data.plot.stems, display: value(data.plot.stems) },
    ]} caption={'H024 · 400 m²'} />, chart)}
    <SurveyMap view="search" data={data} detail>{live => <div class="plot">
      <svg viewBox={live ? '0 0 300 300' : '-1.85 121.26 30 30'} role="img" aria-label={t('Visible peaks and locations to check', 'Cimes visibles et lieux à vérifier')}>
        {!live && <rect x="-2" y="121" width="31" height="31" fill="#183950" />}
        <image href={plan} width={data.size} height={data.size} />
        <polygon points={points(data.plot)} fill="#0b2b4a66" stroke="white" stroke-width=".15" />
        {peaks.map(tree => <circle key={tree.id} cx={tree.xy[0]} cy={tree.xy[1]} r=".4" fill="white" />)}
        {show && data.candidates.map(([x,y]) =>
          <path key={x + '-' + y} d={`M${x} ${y - .7}l.7 .7-.7 .7-.7-.7Z`} fill="#ff9454" stroke="#301b11" stroke-width=".1" />)}
      </svg>
    </div>}</SurveyMap>
    <div class="art-bar">
      <output><strong>{peaks.length} {t('peaks', 'cimes')}</strong>{show && <><br />{data.candidates.length} {t('to check', 'à vérifier')}</>}</output>
      <button class="candidate-toggle" aria-pressed={show} onClick={() => toggle(!show)}>
        {show ? t('Hide locations', 'Masquer les lieux') : t('Show 8 locations', 'Voir les 8 lieux')}
      </button>
    </div>
    <p class="plot-note">{t('White dots mark peaks. Orange diamonds need field checks.', 'Points blancs pour les cimes, losanges orange pour les lieux à vérifier.')}</p>
  </>
}

function Inventory({ data, metric, selected, choose, plan, chart }) {
  const [compare, toggle] = useState(data.reading.compare ?? false)
  data.reading.compare = compare
  const [fraction, setFraction] = useState(data.reading.fraction ?? data.fraction)
  data.reading.fraction = fraction
  const scale = scales[metric]
  const result = rate(selected, metric, fraction)
  const cellColor = cell => scale.colors[band(rate(cell, metric, fraction), metric)] ?? '#d7dce1'
  const timber = metric === 'timber'
  const amount = n => n == null ? t('No estimate', 'Sans estimation') : value(n) + ' ' + scale.unit
  const rows = timber ? [
    { label: selected.id, amount: result, display: amount(result) },
    { label: t('Site average', 'Moyenne du site'), amount: data.meanVolume, display: amount(data.meanVolume) },
  ] : [data.fraction, .5].map(f => ({
    label: t('Carbon at ', 'Carbone à ') + Math.round(100 * f) + (fr ? ' %' : '%'),
    amount: data.biomass * f, display: value(data.biomass * f) + ' t C',
  }))
  const caption = timber ? null : t('Difference across the site', 'Écart pour le site') + ' · +' +
    value(data.biomass * (.5 - data.fraction)) + ' t C'
  function pick(x, y) {
    const cell = data.cells.find(({ ring }) => {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a,b] = ring[i], [c,d] = ring[j]
        if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside
      }
      return inside
    })
    if (cell) choose(cell)
  }
  const map = (canopy = false) => (
      <svg viewBox="0 0 300 300" onClick={event => selectPoint(event, pick)} role="img" aria-label={canopy ? t('Canopy', 'Canopée') : t('Inventory cells', 'Cellules d’inventaire')}>
        {!canopy && data.cells.map(cell => <polygon key={cell.id} points={points(cell)} fill={cellColor(cell)}
          stroke="#ffffff90" stroke-width=".45" />)}
        {canopy && <image href={plan} width="300" height="300"  />}
        <polygon points={points(selected)} fill="none" stroke="#0b2030" stroke-width="3" pointer-events="none" />
        <polygon points={points(selected)} fill="none" stroke="#ff985f" stroke-width="1.8" pointer-events="none" />
      </svg>
  )
  return <>
    {createPortal(<Bars rows={rows} caption={caption} />, chart)}
    <SurveyMap view={metric} data={data} pick={pick}>{() => compare ? <Compare square left={map(true)} right={map()}
      leftLabel={t('Canopy', 'Canopée')} rightLabel={t('Timber', 'Bois')} /> : <div class="plot">{map()}</div>}</SurveyMap>
    <div class="scale">
      {scale.colors.map((color, i) => <span key={color} style={{ borderColor: color }}>{i * scale.step}{i === 4 && '+'}</span>)}
      <span>{scale.unit}</span>
    </div>
    <div class="art-bar">
      <output><strong>{selected.id} · {amount(result)}</strong>
        {selected.outside && result != null && <><br />{t('Extrapolated', 'Extrapolation')}</>}</output>
      <Cycle items={data.cells} index={data.cells.indexOf(selected)} choose={choose} name={t('Cell', 'Cellule')} />
    </div>
    {timber && <button class="compare-toggle" aria-pressed={compare} onClick={() => toggle(!compare)}>
      {compare ? t('Show timber only', 'Afficher le bois seul') : t('Compare with the canopy', 'Comparer avec la canopée')}
    </button>}
    {!timber && <div class="art-bar">
      <output>{t('Site total', 'Total du site')} · <strong>{value(data.biomass * fraction)} t C</strong></output>
      <span class="cycle" role="group" aria-label={t('Carbon fraction', 'Fraction de carbone')}>
        {[data.fraction, .5].map(f => <button key={f} aria-pressed={fraction === f} onClick={() => setFraction(f)}>{100 * f}{fr ? ' %' : '%'}</button>)}
      </span>
    </div>}
    <p class="plot-note">{t('Select a cell to compare both maps.', 'Choisissez une cellule pour comparer les deux cartes.')}</p>
  </>
}

export async function enhanceSurvey(article, scenes, reading, cameras) {
  const root = article.dataset.assets
  const response = await fetch(root + 'survey.json')
  if (!response.ok) return
  const data = await response.json()
  Object.assign(data, {root,reading,cameras})
  data.plot = data.cells.find(cell => cell.id === data.focus)
  const plan = root + 'plan.webp'
  data.plan = plan
  const modelled = data.cells.filter(c => c.ha && c.net != null && c.stems != null)
  data.meanVolume = modelled.reduce((sum, cell) => sum + cell.ha * cell.net, 0) /
    modelled.reduce((sum, cell) => sum + cell.ha, 0)
  data.meanHeight = data.trees.reduce((sum, tree) => sum + tree.height, 0) / data.trees.length
  const inventory = []
  // Both inventory views share the selection. Each retains its own controls.
  function choose(selected) {
    reading.cell = selected.id
    for (const { host, metric, chart } of inventory) {
      render(<Inventory {...{ data, metric, selected, choose, plan, chart }} />, host)
    }
  }
  article.querySelectorAll('.chapter').forEach((chapter, index) => {
    const figure = chapter.querySelector('[data-panel]')
    if (!figure) return
    const host = document.createElement('div')
    const chart = document.createElement('div')
    chapter.querySelector('.chapter-copy').append(chart)
    const { panel } = figure.dataset
    if (panel === 'crowns') render(<Crowns data={data} plan={plan} chart={chart} />, host)
    if (panel === 'search') render(<Search data={data} plan={plan} chart={chart} />, host)
    if (panel === 'inventory') {
      inventory.push({ host, metric: scenes[index].visibleLayerIds[0], chart })
      choose(data.cells.find(cell=>cell.id === reading.cell) ?? data.plot)
    }
    if (host.childElementCount) figure.replaceChildren(host)
  })
  return data
}

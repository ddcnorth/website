import { render } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import { band, rate, scales } from './metrics.mjs'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => fr ? french : en
const format = new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const value = n => format.format(n)
const points = cell => cell.ring.join(' ')

function Cycle({ index, items, choose, name }) {
  const move = by => choose(items[(index + by + items.length) % items.length])
  return <span class="cycle">
    <button aria-label={t('Previous', 'Précédent') + ' · ' + name} onClick={() => move(-1)}>←</button>
    <button aria-label={t('Next', 'Suivant') + ' · ' + name} onClick={() => move(1)}>→</button>
  </span>
}

function Crowns({ data, plan }) {
  const { size, trees, plot } = data
  const [tree, select] = useState(() => trees.reduce((a, b) => a.height > b.height ? a : b))
  // Keep one path for the whole forest, then pick the nearest peak to a tap.
  const dots = useMemo(() => trees.map(({ xy: [x,y] }) => `M${x} ${y}h.01`).join(''), [trees])
  function nearest(event) {
    const { left, top, width } = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - left) * size / width
    const y = (event.clientY - top) * size / width
    const distance = peak => Math.hypot(peak.xy[0] - x, peak.xy[1] - y)
    select(trees.reduce((a, b) => distance(a) < distance(b) ? a : b))
  }
  return <>
    <div class="plot">
      <svg viewBox={`0 0 ${size} ${size}`} onClick={nearest} role="img" aria-label={t('Treetops', 'Cimes')}>
        <image href={plan} width={size} height={size} />
        <path d={dots} stroke="#f8ffda" stroke-width="2.2" stroke-linecap="round" />
        <polygon points={points(plot)} fill="none" stroke="#ffa379" stroke-width="1.8" stroke-dasharray="3 1" />
        <circle cx={tree.xy[0]} cy={tree.xy[1]} r="6" stroke="#122538" stroke-width="3" fill="none" />
        <circle cx={tree.xy[0]} cy={tree.xy[1]} r="6" stroke="#ffb080" stroke-width="1.8" fill="none" />
      </svg>
    </div>
    <div class="art-bar">
      <output><strong>{tree.id} · {value(tree.height)} m</strong><br />{t('Crown', 'Houppier')} · {tree.area} m²</output>
      <Cycle index={trees.indexOf(tree)} items={trees} choose={select} name={t('Treetop', 'Cime')} />
    </div>
    <p class="plot-note">{t('Select a dot to inspect a treetop.', 'Sélectionnez un point pour examiner une cime.')}</p>
  </>
}

function Search({ data, plan }) {
  const [show, toggle] = useState(false)
  const peaks = data.trees.filter(tree => tree.cell === data.focus)
  return <>
    <div class="plot">
      <svg viewBox="-1.85 121.26 30 30" role="img" aria-label={t('Visible peaks and locations to check', 'Cimes visibles et lieux à vérifier')}>
        <rect x="-2" y="121" width="31" height="31" fill="#183950" />
        <image href={plan} width={data.size} height={data.size} />
        <polygon points={points(data.plot)} fill="#0b2b4a66" stroke="white" stroke-width=".15" />
        {peaks.map(tree => <circle key={tree.id} cx={tree.xy[0]} cy={tree.xy[1]} r=".4" fill="white" />)}
        {show && data.candidates.map(([x,y]) =>
          <path key={x + '-' + y} d={`M${x} ${y - .7}l.7 .7-.7 .7-.7-.7Z`} fill="#ff9454" stroke="#301b11" stroke-width=".1" />)}
      </svg>
    </div>
    <div class="art-bar">
      <output><strong>{peaks.length} {t('peaks', 'cimes')}</strong>{show && <><br />{data.candidates.length} {t('to check', 'à vérifier')}</>}</output>
      <button class="candidate-toggle" aria-pressed={show} onClick={() => toggle(!show)}>
        {show ? t('Hide locations', 'Masquer les lieux') : t('Show 8 locations', 'Voir les 8 lieux')}
      </button>
    </div>
    <p class="plot-note">{t('White dots mark peaks. Orange diamonds need field checks.', 'Points blancs pour les cimes, losanges orange pour les lieux à vérifier.')}</p>
  </>
}

function Inventory({ data, metric, selected, choose, link }) {
  const [fraction, setFraction] = useState(data.fraction)
  const scale = scales[metric]
  const result = rate(selected, metric, fraction)
  const cellColor = cell => scale.colors[band(rate(cell, metric, fraction), metric)] ?? '#d7dce1'
  function change(next) {
    setFraction(next)
    const url = new URL(link.href)
    if (next === data.fraction) url.searchParams.delete('variant')
    else url.searchParams.set('variant', 'test')
    link.href = url.href
  }
  return <>
    <div class="plot">
      <svg viewBox="-1 -1 302 302" role="img" aria-label={t('Inventory cells', 'Cellules d’inventaire')}>
        {data.cells.map(cell => <polygon key={cell.id} points={points(cell)} fill={cellColor(cell)}
          stroke="#ffffff90" stroke-width=".45" onClick={() => choose(cell)} />)}
        <polygon points={points(selected)} fill="none" stroke="#0b2030" stroke-width="3" pointer-events="none" />
        <polygon points={points(selected)} fill="none" stroke="#ff985f" stroke-width="1.8" pointer-events="none" />
      </svg>
    </div>
    <div class="scale">
      {scale.colors.map((color, i) => <span key={color} style={{ borderColor: color }}>{i * scale.step}{i === 4 && '+'}</span>)}
      <span>{scale.unit}</span>
    </div>
    <div class="art-bar">
      <output><strong>{selected.id} · {result == null ? t('No estimate', 'Sans estimation') : value(result) + ' ' + scale.unit}</strong>
        {selected.outside && result != null && <><br />{t('Extrapolated', 'Extrapolation')}</>}</output>
      <Cycle items={data.cells} index={data.cells.indexOf(selected)} choose={choose} name={t('Cell', 'Cellule')} />
    </div>
    {metric === 'carbon' && <div class="art-bar">
      <output>{t('Total', 'Total')} · <strong>{value(data.biomass * fraction)} t C</strong></output>
      <span class="cycle" role="group" aria-label={t('Carbon fraction', 'Fraction de carbone')}>
        {[data.fraction, .5].map(f => <button key={f} aria-pressed={fraction === f} onClick={() => change(f)}>{100 * f}%</button>)}
      </span>
    </div>}
    <p class="plot-note">{t('Select a cell to compare both maps.', 'Choisissez une cellule pour comparer les deux cartes.')}</p>
  </>
}

export async function enhanceSurvey(article, scenes) {
  const root = article.dataset.assets
  const response = await fetch(root + 'survey.json')
  if (!response.ok) return
  const data = await response.json()
  data.plot = data.cells.find(cell => cell.id === data.focus)
  const plan = root + 'plan.webp'
  const inventory = []
  // Both inventory views share the selection. Each retains its own controls.
  function choose(selected) {
    for (const { host, metric, link } of inventory) {
      render(<Inventory {...{ data, metric, selected, choose, link }} />, host)
    }
  }
  article.querySelectorAll('.chapter').forEach((chapter, index) => {
    const figure = chapter.querySelector('[data-panel]')
    if (!figure) return
    const host = document.createElement('div')
    const { panel } = figure.dataset
    if (panel === 'crowns') render(<Crowns data={data} plan={plan} />, host)
    if (panel === 'search') render(<Search data={data} plan={plan} />, host)
    if (panel === 'inventory') {
      inventory.push({ host, metric: scenes[index].visibleLayerIds[0], link: chapter.querySelector('.exercise') })
      choose(data.plot)
    }
    if (host.childElementCount) figure.replaceChildren(host)
  })
}

import { render } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { SurveyMap } from './map'
import { Bars, Compare } from './compare'
import { polygonCentroid, polygonContains } from 'd3'
import { LegendItem, MapLegend, MapSteppedLegend } from '@pgmaps/geo-toolkit/ui/map-panels'
import { areaRadiusScale, paletteInterpolator } from '@pgmaps/geo-toolkit/scales'
import { band, heightColors, rate, scales, symbolSize } from './metrics.mjs'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => (fr ? french : en)
const format = new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const value = (n) => format.format(n)
const points = (cell) => cell.ring.join(' ')

function selectPoint(event, pick) {
  const { x, y } = event.currentTarget
    .getScreenCTM()
    .inverse()
    .transformPoint({ x: event.clientX, y: event.clientY })
  pick(x, y)
}

function Cycle({ index, items, choose, name }) {
  const move = (by) => choose(items[(index + by + items.length) % items.length])
  return (
    <span class="cycle">
      <button aria-label={t('Previous', 'Précédent') + ' · ' + name} onClick={() => move(-1)}>
        ←
      </button>
      <button aria-label={t('Next', 'Suivant') + ' · ' + name} onClick={() => move(1)}>
        →
      </button>
    </span>
  )
}

function Crowns({ data, plan, chart }) {
  const { size, trees, plot } = data
  const [tree, select] = useState(
    () =>
      trees.find((item) => item.id === data.reading.peak) ??
      trees.reduce((a, b) => (a.height > b.height ? a : b)),
  )
  data.reading.peak = tree.id
  // Keep one path for the whole forest, then pick the nearest peak to a tap.
  const dots = useMemo(() => trees.map(({ xy: [x, y] }) => `M${x} ${y}h.01`).join(''), [trees])
  function pick(x, y) {
    const distance = (peak) => Math.hypot(peak.xy[0] - x, peak.xy[1] - y)
    select(trees.reduce((a, b) => (distance(a) < distance(b) ? a : b)))
  }
  const map = (show) => (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      onClick={(event) => selectPoint(event, pick)}
      role="img"
      aria-label={show ? t('Treetops', 'Cimes') : t('Canopy', 'Canopée')}
    >
      <image href={plan} width={size} height={size} />
      {show && <path d={dots} stroke="#f8ffda" stroke-width="2.2" stroke-linecap="round" />}
      <polygon points={points(plot)} fill="none" stroke="#ffa379" stroke-width="1.8" stroke-dasharray="3 1" />
      <circle cx={tree.xy[0]} cy={tree.xy[1]} r="6" stroke="#122538" stroke-width="3" fill="none" />
      <circle cx={tree.xy[0]} cy={tree.xy[1]} r="6" stroke="#ffb080" stroke-width="1.8" fill="none" />
    </svg>
  )
  return (
    <>
      {createPortal(
        <Bars
          rows={[
            { label: tree.id, amount: tree.height, display: value(tree.height) + ' m' },
            {
              label: t('Mean peak height', 'Hauteur moyenne des cimes'),
              amount: data.meanHeight,
              display: value(data.meanHeight) + ' m',
            },
          ]}
        />,
        chart,
      )}
      <SurveyMap view="crowns" data={data} pick={pick}>
        {() => (
          <Compare
            square
            left={map(false)}
            right={map(true)}
            leftLabel={t('Canopy', 'Canopée')}
            rightLabel={t('Treetops', 'Cimes')}
          />
        )}
      </SurveyMap>
      <div class="art-bar">
        <output>
          <strong>
            {tree.id} · {value(tree.height)} m
          </strong>
          <br />
          {t('Crown', 'Houppier')} · {tree.area} m²
        </output>
        <Cycle index={trees.indexOf(tree)} items={trees} choose={select} name={t('Treetop', 'Cime')} />
      </div>
      <p class="plot-note">
        {t(
          'Select a treetop on either side to compare its height.',
          'Choisissez une cime à gauche ou à droite du curseur pour comparer sa hauteur.',
        )}
      </p>
    </>
  )
}

const noEstimate = '#d7dce1'
const missingLabel = t('No estimate', 'Sans estimation')

function SurveyLegend({ title, unit, colors, ticks, cells = false, missing = false, candidates = false }) {
  const bands = colors.map((color, i) => ({ color, label: ticks[i] }))
  return (
    <MapLegend
      position="bottom-right"
      className="survey-legend"
      collapsible
      title={
        <>
          {title} <span>({unit})</span>
        </>
      }
    >
      <MapSteppedLegend
        className={cells ? 'legend-bands' : 'legend-gradient'}
        variant={cells ? 'strip' : 'gradient'}
        bands={bands}
        labels={ticks}
      />
      {missing && (
        <LegendItem className="legend-key" color={noEstimate} swatchShape="circle" label={missingLabel} />
      )}
      {candidates && (
        <LegendItem
          className="legend-key legend-checks"
          color="#fb8549"
          swatchShape="square"
          label={t('To check', 'À vérifier')}
        />
      )}
    </MapLegend>
  )
}

const heightColor = paletteInterpolator({ colors: heightColors })
function Search({ data, chart }) {
  const [show, toggle] = useState(data.reading.show ?? false)
  data.reading.show = show
  const peaks = useMemo(() => data.trees.filter((tree) => tree.cell === data.focus), [data])
  const contours = useMemo(() => data.contours.join(' '), [data.contours])
  const [peak, select] = useState(() => peaks.find((item) => item.id === data.reading.detailPeak))
  data.reading.detailPeak = peak?.id
  function pick(x, y) {
    const distance = (tree) => Math.hypot(tree.xy[0] - x, tree.xy[1] - y)
    const nearest = peaks.reduce((a, b) => (distance(a) < distance(b) ? a : b))
    select(distance(nearest) < 1.6 ? nearest : undefined)
  }
  return (
    <>
      {createPortal(
        <Bars
          rows={[
            { label: t('Visible peaks', 'Cimes visibles'), amount: peaks.length, display: peaks.length },
            {
              label: t('Estimated stems over 10 m', 'Tiges estimées de plus de 10 m'),
              amount: data.plot.stems,
              display: value(data.plot.stems),
            },
          ]}
          caption={'H024 · 400 m²'}
        />,
        chart,
      )}
      <SurveyMap
        view="search"
        data={data}
        detail
        pick={pick}
        legend={
          <SurveyLegend
            colors={heightColors}
            ticks={[10, 20, 30, '40+']}
            title={t('Height', 'Hauteur')}
            unit="m"
            candidates={show}
          />
        }
      >
        {(live) => (
          <div class="plot peak-plot">
            <svg
              viewBox={live ? '0 0 300 300' : '-1.85 121.26 30 30'}
              onClick={(event) => selectPoint(event, pick)}
              tabIndex={0}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
                event.preventDefault()
                const by = event.key === 'ArrowRight' ? 1 : -1
                select(peaks[peak ? (peaks.indexOf(peak) + by + peaks.length) % peaks.length : 0])
              }}
              role="img"
              aria-label={t(
                'Detected peaks by height over ground contours',
                'Hauteur des cimes détectées sur les courbes de niveau',
              )}
            >
              <rect width="300" height="300" fill="#edf2eb" />
              <path d={contours} stroke="#a5bcae" stroke-width=".05" fill="none" />
              <path d={`M${points(data.plot)}Z`} fill="#ffffff88" stroke="#215745" stroke-width=".11" />
              {peaks.map((tree) => (
                <circle
                  key={tree.id}
                  cx={tree.xy[0]}
                  cy={tree.xy[1]}
                  r=".64"
                  stroke="white"
                  stroke-width=".09"
                  fill={heightColor((tree.height - 10) / 30)}
                />
              ))}
              {peak && (
                <circle
                  cx={peak.xy[0]}
                  cy={peak.xy[1]}
                  r=".78"
                  stroke="#0b2b4a"
                  fill="none"
                  stroke-width=".1"
                />
              )}
              {show &&
                data.candidates.map(([x, y]) => (
                  <path
                    key={x + '-' + y}
                    d={`M${x} ${y - 0.51}l.51 .51-.51 .51-.51-.51Z`}
                    fill="#fb8549"
                    stroke="#652a11"
                    stroke-width=".075"
                  />
                ))}
            </svg>
          </div>
        )}
      </SurveyMap>
      <div class="art-bar">
        <output>
          <strong>
            {peaks.length} {t('peaks', 'cimes')}
          </strong>
          {show && (
            <>
              {' '}
              · {data.candidates.length} {t('to check', 'à vérifier')}
            </>
          )}
          {peak && (
            <>
              <br />
              {peak.id} · {value(peak.height)} m
            </>
          )}
        </output>
        <button class="candidate-toggle" aria-pressed={show} onClick={() => toggle(!show)}>
          {show ? t('Hide locations', 'Masquer les lieux') : t('Show 8 locations', 'Voir les 8 lieux')}
        </button>
      </div>
      <p class="plot-note">
        {t(
          'Select a circle for peak height. Orange diamonds need field checks.',
          'Choisissez un cercle pour lire la hauteur. Les losanges orange restent à vérifier.',
        )}
      </p>
    </>
  )
}

function Inventory({ data, metric, selected, choose, plan, chart }) {
  const [compare, toggle] = useState(data.reading.compare ?? false)
  data.reading.compare = compare
  const [fraction, setFraction] = useState(data.reading.fraction ?? data.fraction)
  data.reading.fraction = fraction
  const [cells, setCells] = useState(data.reading[metric + 'Cells'] ?? false)
  data.reading[metric + 'Cells'] = cells
  const scale = scales[metric]
  const color = useMemo(() => paletteInterpolator(scale), [scale])
  // Hold the radius scale fixed while switching carbon assumptions.
  const sizes = useMemo(
    () =>
      areaRadiusScale(
        data.cells.map((c) => rate(c, metric, 0.5)),
        symbolSize,
      ),
    [data, metric],
  )
  const centres = useMemo(() => data.cells.map((c) => polygonCentroid(c.ring)), [data.cells])
  const result = rate(selected, metric, fraction)
  const cellColor = (cell) => scale.colors[band(rate(cell, metric, fraction), metric)] ?? noEstimate
  const timber = metric === 'timber'
  const amount = (n) => (n == null ? missingLabel : value(n) + ' ' + scale.unit)
  const rows = timber
    ? [
        { label: selected.id, amount: result, display: amount(result) },
        {
          label: t('Site average', 'Moyenne du site'),
          amount: data.meanVolume,
          display: amount(data.meanVolume),
        },
      ]
    : [data.fraction, 0.5].map((f) => ({
        label: t('Carbon at ', 'Carbone à ') + Math.round(100 * f) + (fr ? ' %' : '%'),
        amount: data.biomass * f,
        display: value(data.biomass * f) + ' t C',
      }))
  const caption = timber
    ? null
    : t('Difference across the site', 'Écart pour le site') +
      ' · +' +
      value(data.biomass * (0.5 - data.fraction)) +
      ' t C'
  function pick(x, y) {
    // A boundary cell can be narrower than its symbol. Prefer a direct hit.
    let cell
    if (!cells) {
      let nearest = Infinity
      centres.forEach(([cx, cy], i) => {
        const d = Math.hypot(x - cx, y - cy)
        if (
          d < nearest &&
          d <= (sizes.radius(rate(data.cells[i], metric, fraction)) || symbolSize.minRadius)
        ) {
          nearest = d
          cell = data.cells[i]
        }
      })
    }
    cell ??= data.cells.find(({ ring }) => polygonContains(ring, [x, y]))
    if (cell) choose(cell)
  }
  const mode = (
    <div class="map-mode" role="group" aria-label={t('Inventory view', 'Vue de l’inventaire')}>
      <button aria-pressed={!cells} onClick={() => setCells(false)}>
        {t('Map', 'Carte')}
      </button>
      <button aria-pressed={cells} onClick={() => setCells(true)}>
        {t('Cells', 'Cellules')}
      </button>
    </div>
  )
  function symbol(cell, i) {
    const [cx, cy] = centres[i]
    const n = rate(cell, metric, fraction)
    const r = sizes.radius(n) || symbolSize.minRadius
    return (
      <g key={cell.id}>
        <circle
          {...{ cx, cy, r }}
          stroke={n == null ? '#68747d' : '#ffffff'}
          stroke-width=".52"
          fill={n == null ? noEstimate : color(n / (scale.step * 4))}
        />
        {cell === selected && (
          <>
            <circle {...{ cx, cy }} r={r + 1.3} fill="none" stroke="#0b2030" stroke-width="2.4" />
            <circle {...{ cx, cy }} r={r + 1.3} fill="none" stroke="#ff985f" stroke-width="1.45" />
          </>
        )}
      </g>
    )
  }
  const map = (canopy = false) => (
    <svg
      viewBox="0 0 300 300"
      onClick={(event) => selectPoint(event, pick)}
      role="img"
      aria-label={canopy ? t('Canopy', 'Canopée') : t('Inventory by survey cell', 'Inventaire par cellule')}
    >
      {(canopy || !cells) && <image href={plan} width="300" height="300" />}
      {!canopy && !cells && (
        <>
          <rect width="300" height="300" fill="#f1f4ef" fill-opacity=".62" />
          {data.cells.map(symbol)}
        </>
      )}
      {!canopy &&
        cells &&
        data.cells.map((cell) => (
          <polygon
            key={cell.id}
            points={points(cell)}
            fill={cellColor(cell)}
            stroke="#ffffff90"
            stroke-width=".45"
          />
        ))}
      {(canopy || cells) && (
        <>
          <polygon
            points={points(selected)}
            fill="none"
            stroke="#0b2030"
            stroke-width="3"
            pointer-events="none"
          />
          <polygon
            points={points(selected)}
            fill="none"
            stroke="#ff985f"
            stroke-width="1.8"
            pointer-events="none"
          />
        </>
      )}
    </svg>
  )
  return (
    <>
      {createPortal(<Bars rows={rows} caption={caption} />, chart)}
      <SurveyMap
        view={metric}
        data={data}
        pick={pick}
        legend={
          <SurveyLegend
            title={timber ? t('Timber', 'Bois') : t('Carbon', 'Carbone')}
            unit={scale.unit}
            colors={scale.colors}
            ticks={scale.colors.map((_, i) => i * scale.step + (i === scale.colors.length - 1 ? '+' : ''))}
            cells={cells}
            missing
          />
        }
      >
        {() =>
          compare ? (
            <Compare
              square
              left={map(true)}
              right={map()}
              leftLabel={t('Canopy', 'Canopée')}
              rightLabel={t('Timber', 'Bois')}
            />
          ) : (
            <div class="plot">{map()}</div>
          )
        }
      </SurveyMap>
      <div class="art-bar">
        <output>
          <strong>
            {selected.id} · {amount(result)}
          </strong>
          {!timber && (
            <>
              <br />
              {t('Site total', 'Total du site')} · <strong>{value(data.biomass * fraction)} t C</strong>
            </>
          )}
          {selected.outside && result != null && (
            <>
              <br />
              {t('Extrapolated', 'Extrapolation')}
            </>
          )}
        </output>
        <Cycle
          items={data.cells}
          index={data.cells.indexOf(selected)}
          choose={choose}
          name={t('Cell', 'Cellule')}
        />
      </div>
      <div class="art-bar inventory-options">
        {mode}
        {timber ? (
          <button class="compare-toggle" aria-pressed={compare} onClick={() => toggle(!compare)}>
            {compare ? t('Timber only', 'Bois seul') : t('Compare canopy', 'Comparer la canopée')}
          </button>
        ) : (
          <label class="carbon-share">
            {t('Carbon share of dry biomass', 'Part de carbone dans la biomasse sèche')}
            <select value={fraction} onChange={(event) => setFraction(Number(event.currentTarget.value))}>
              {[data.fraction, 0.5].map((f) => (
                <option value={f} key={f}>
                  {Math.round(100 * f)}
                  {fr ? ' %' : '%'}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </>
  )
}

export async function enhanceSurvey(article, scenes, reading, cameras) {
  const root = article.dataset.assets
  const response = await fetch(root + 'survey.json')
  if (!response.ok) return
  const data = await response.json()
  Object.assign(data, { root, reading, cameras })
  data.plot = data.cells.find((cell) => cell.id === data.focus)
  const plan = root + 'plan.webp'
  data.plan = plan
  const modelled = data.cells.filter((c) => c.ha && c.net != null && c.stems != null)
  data.meanVolume =
    modelled.reduce((sum, cell) => sum + cell.ha * cell.net, 0) /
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
    if (panel === 'search') render(<Search data={data} chart={chart} />, host)
    if (panel === 'inventory') {
      inventory.push({ host, metric: scenes[index].visibleLayerIds[0], chart })
      choose(data.cells.find((cell) => cell.id === reading.cell) ?? data.plot)
    }
    if (host.childElementCount) figure.replaceChildren(host)
  })
  return data
}

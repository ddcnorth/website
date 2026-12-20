import { bindStoryScroll } from '@pgmaps/geo-toolkit/stories/scrollTrack'
import { render } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { Wildfire } from './wildfire'
import { MapTools, SurveyMap, useExpanded } from './map'
import { Bars, Compare } from './compare'
import { MapLegend, MapSteppedLegend } from '@pgmaps/geo-toolkit/ui/map-panels'
import { timberPlots, timberTrack } from './timber-plots.mjs'
import { useScene } from './use-scene'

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

function SurveyLegend({ title, unit, colors, ticks }) {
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
      <MapSteppedLegend className="legend-gradient" variant="gradient" bands={bands} labels={ticks} />
    </MapLegend>
  )
}

const timberLabel = t(
  'The 19 treetops in each plot at the same scale',
  'Les 19 cimes de chaque placette à la même échelle',
)
function Timber({ data, chart }) {
  const root = useRef(null)
  const host = useRef(null)
  const expand = useExpanded(root)
  const { viewer, moved } = useScene('createTimber', root, host, data, timberLabel)
  const [progress, seek] = useState(0)
  const [reduce, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const path = bindStoryScroll(timberTrack(root.current, seek))
    path.follow()
    const update = () => setReduced(motion.matches)
    motion.addEventListener('change', update)
    return () => {
      motion.removeEventListener('change', update)
      path.dispose()
    }
  }, [])
  const stage = !viewer || reduce || expand.expanded ? Math.round(progress) : progress
  useLayoutEffect(() => {
    viewer?.seek(stage)
    data.reading.timberProgress = progress
  }, [viewer, stage, data, progress])
  useLayoutEffect(() => viewer?.update(expand.expanded), [viewer, expand.expanded])
  const stands = stage === 1
  const first = stage === 0
  const mapLabel = t(
    'H024 and H066 in the nine-hectare forest',
    'H024 et H066 dans les neuf hectares de forêt',
  )
  const caption = t('Estimated net timber per 400 m² plot', 'Volume net estimé par placette de 400 m²')
  return (
    <>
      {createPortal(
        <Bars
          caption={caption}
          rows={data.plots.map(({ id, volume }) => ({
            label: id,
            amount: volume,
            display: value(volume) + ' m³',
          }))}
        />,
        chart,
      )}
      <div
        ref={root}
        class={'relief timber guided' + (viewer ? ' live-3d' : '')}
        data-stage={first ? 'map' : stands ? 'plots' : 'zoom'}
      >
        <div class="forest-scene" ref={host} role="img" aria-label={stage < 0.58 ? mapLabel : timberLabel}>
          <div class="plot-locator" style={{ opacity: Math.max(0, Math.min(1, (0.58 - stage) / 0.12)) }}>
            <svg width="100%" height="100%">
              {data.plots.map(({ id }) => (
                <polygon key={id} class="timber-outline" stroke="#ffbd85" stroke-width="2" fill="#ffc48b22" />
              ))}
            </svg>
            {data.plots.map(({ id }) => (
              <span key={id} class="timber-label">
                {id}
              </span>
            ))}
          </div>
          {data.plots.map(({ id }) => (
            <span key={id} class="mean-line" aria-hidden="true" hidden={moved || !stands} />
          ))}
        </div>
        {!viewer && (
          <img
            class="timber-still"
            src={data.root + (stands ? 'timber-pair.webp' : 'timber.webp')}
            alt={stands ? timberLabel : mapLabel}
          />
        )}
        <div
          class="stand-stats"
          style={{ opacity: Math.min(1, Math.max(0, (stage - 0.62) / 0.24)) }}
          aria-hidden={stage < 0.7}
        >
          {data.plots.map(({ id, height }) => (
            <div key={id}>
              <strong>{id}</strong>
              <span>{value(height)} m</span>
            </div>
          ))}
          <span>
            {viewer && !moved && stands && <i aria-hidden="true" />}
            {t('Mean treetop height', 'Hauteur moyenne des cimes')}
          </span>
        </div>
        <MapTools
          expand={expand}
          zoom={(first || stands) && viewer?.zoom}
          reset={moved && (first || stands) && viewer?.reset}
        />
      </div>
    </>
  )
}

export async function enhanceSurvey(article, reading, cameras) {
  const root = article.dataset.assets
  const response = await fetch(root + 'survey.json')
  if (!response.ok) return
  const data = await response.json()
  Object.assign(data, { root, reading, cameras })
  data.plot = data.cells.find((cell) => cell.id === data.focus)
  const plan = root + 'plan.webp'
  data.plan = plan
  data.plots = timberPlots(data)
  data.meanHeight = data.trees.reduce((sum, tree) => sum + tree.height, 0) / data.trees.length
  article.querySelectorAll('.chapter').forEach((chapter) => {
    const figure = chapter.querySelector('[data-panel]')
    if (!figure) return
    const host = document.createElement('div')
    const chart = document.createElement('div')
    chapter.querySelector('.chapter-copy').append(chart)
    const { panel } = figure.dataset
    if (panel === 'crowns') render(<Crowns data={data} plan={plan} chart={chart} />, host)
    if (panel === 'wildfire') render(<Wildfire data={data} chart={chart} Legend={SurveyLegend} />, host)
    if (panel === 'timber') render(<Timber data={data} chart={chart} />, host)
    if (host.childElementCount) figure.replaceChildren(host)
  })
  return data
}

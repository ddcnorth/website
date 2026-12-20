import { render } from 'preact'
import { useRef, useState, useEffect } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { Bars } from './compare'
import { MapTools, useExpanded } from './map'
import { usePanelZoom, useScene } from './use-scene'
import { DistrictMap, DeliveryMap } from './decision-maps'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => (fr ? french : en)
const num = (n, digits = 0) =>
  n.toLocaleString(fr ? 'fr-CA' : 'en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const price = (n) => (fr ? num(n) + ' $' : '$' + num(n))

function Hillside({ data, label, root, expand, panel }) {
  const host = useRef(null)
  const { viewer, moved } = useScene('createAccess', root, host, data, label)
  const stage = usePanelZoom(root, viewer, expand.expanded, data, panel + 'Progress')
  const { road } = data
  return (
    <>
      {!viewer && (
        <div class="plan-placeholder">
          <img src={data.root + (stage ? 'profile' : 'hillside') + '.webp'} alt={label} />
        </div>
      )}
      <div class="forest-scene" ref={host} hidden={!viewer}>
        <svg aria-hidden="true" class="decision-route" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <path pathLength="1" stroke="white" stroke-width="6" />
          <path pathLength="1" stroke="#c14d2e" stroke-width="3.5" />
          <circle r="6" fill="#0b2b4a" stroke="white" stroke-width="2" />
          <circle r="6" fill="#c14d2e" stroke="white" stroke-width="2" />
        </svg>
        <span class="road-label">
          {t('Track', 'Piste')} · {num(data.stations[0].ground)} m
        </span>
        <span class="road-label">Plateau · {num(data.stations.at(-1).ground)} m</span>
      </div>
      <div class="decision-stat">
        <span>{stage < 0.55 ? t('Elevation gain', 'Dénivelé') : t('Proposed road', 'Route proposée')}</span>
        <strong>
          {stage < 0.55 ? '+' + num(data.stations.at(-1).ground - data.stations[0].ground) : num(road.length)} m
        </strong>
      </div>
      <div class="decision-caption">
        {stage < 0.55
          ? t('Canopy surface', 'Surface de la canopée')
          : t('5 m contours', 'Courbes de 5 m') +
            ' · ' +
            t('Max. grade', 'Pente max.') +
            ' ' +
            num(road.maxGradePercent, 1) +
            (fr ? ' %' : '%')}
      </div>
      <MapTools expand={expand} zoom={viewer?.zoom} reset={moved && viewer?.reset} />
    </>
  )
}

// Keep a manual reading until the reader moves along the story again.
function useReading(stage, automatic) {
  const [manual, set] = useState(null)
  useEffect(() => set(null), [stage])
  return [manual ?? automatic, set]
}

function Profile({ data, stage, label, expand, chart }) {
  const { stations, road } = data
  const [distance, choose] = useReading(stage, 290 + 110 * stage)
  const s = stations.reduce((a, b) => (Math.abs(b.at - distance) < Math.abs(a.at - distance) ? b : a))
  const cut = t('Cut', 'Déblai'),
    fill = t('Fill', 'Remblai')
  const amount =
    s.delta === 0
      ? t('Level', 'Au niveau du sol')
      : (s.delta < 0 ? cut : fill) + ' ' + num(Math.abs(s.delta) * 100) + ' cm'
  const pos = stations.map(({ x, y }) => x + ',' + y).join(' ')
  const pick = (e) => {
    const { x, y } = e.currentTarget.getScreenCTM().inverse().transformPoint({ x: e.clientX, y: e.clientY })
    const dist = (p) => Math.hypot(p.x - x, p.y - y)
    choose(stations.reduce((a, b) => (dist(b) < dist(a) ? b : a)).at)
  }
  return (
    <>
      <div class="decision-stat">
        <span>{t('Distance from track', 'Distance de la piste')}</span>
        <strong>{num(s.at)} m</strong>
      </div>
      <div class="road-plan">
        <svg viewBox="0 0 600 600" role="img" aria-label={label} onClick={pick}>
          <image href={data.root + 'hill.webp'} width="600" height="600" />
          <polyline points={pos} fill="none" stroke="white" stroke-width="10" />
          <polyline points={pos} fill="none" stroke="#ad452a" stroke-width="6" />
          {[stations[0], stations.at(-1), s].map((p, i) => (
            <circle
              cx={p.x}
              cy={p.y}
              r={i === 2 ? 17 : 9}
              stroke="white"
              stroke-width="5"
              fill={i === 2 ? '#c14d2e' : '#0b2b4a'}
            />
          ))}
        </svg>
      </div>
      <div class="road-profile">
        <div>
          <span>{t('Drag along the road profile', 'Parcourir le profil de la route')}</span>
          <strong>{amount}</strong>
        </div>
        <div class="profile-track">
          <svg viewBox={'0 -1 ' + road.length + ' 2'} preserveAspectRatio="none" aria-hidden="true">
            {stations.map(({ at, delta }, i) => {
              const left = ((stations[i - 1]?.at ?? at) + at) / 2
              const right = ((stations[i + 1]?.at ?? at) + at) / 2
              return (
                <rect
                  x={left}
                  y={-Math.max(delta, 0)}
                  width={right - left}
                  height={Math.abs(delta)}
                  fill={delta < 0 ? 'var(--ember)' : 'var(--river)'}
                />
              )
            })}
            <path d={'M0 0H' + road.length} stroke="currentColor" vector-effect="non-scaling-stroke" />
          </svg>
          <i style={{ left: (s.at / road.length) * 100 + '%' }} />
          <input
            type="range"
            min="0"
            max={Math.ceil(road.length)}
            value={Math.round(s.at)}
            aria-label={t('Distance along the road', 'Distance sur la route')}
            aria-valuetext={num(s.at) + ' m · ' + amount}
            onInput={(e) => choose(+e.currentTarget.value)}
            onKeyDown={(e) => {
              if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
              e.preventDefault()
              const next = stations.indexOf(s) + (['ArrowUp', 'ArrowRight'].includes(e.key) ? 1 : -1)
              if (stations[next]) choose(stations[next].at)
            }}
          />
        </div>
        <div>
          <span>0 m</span>
          <span>{num(road.length)} m</span>
        </div>
      </div>
      <MapTools expand={expand} />
      {createPortal(
        <Bars
          rows={[
            { label: t('Surfacing', 'Revêtement'), amount: road.surfacing, display: price(road.surfacing) },
            {
              label: t('Other work', 'Autres travaux'),
              amount: road.estimatedCost - road.surfacing,
              display: price(road.estimatedCost - road.surfacing),
            },
          ]}
          caption={t('Estimated total', 'Total estimé') + ' · ' + price(road.estimatedCost) + ' CAD'}
        />,
        chart,
      )}
    </>
  )
}

function Decisions({ panel, data, label, root, expand, chart }) {
  const stage = usePanelZoom(root, undefined, expand.expanded, data, panel + 'Progress')
  const [band, select] = useReading(stage, Math.round(stage * 2))
  const { totals, market, records } = data
  if (panel === 'profile') return <Profile {...{ data, stage, label, expand, chart }} />
  if (panel === 'trace')
    return (
      <>
        <DeliveryMap {...{ data, stage, label, expand, t, num, fr }} />
        {createPortal(
          <Bars
            rows={[t('Invoiced', 'Facturé'), t('Received', 'Reçu')].map((label, i) => ({
              label,
              amount: records[i + 2].kg,
              display: num(records[i + 2].kg) + ' kg',
            }))}
            caption={t('Difference', 'Écart') + ' · ' + num(records[2].kg - records[3].kg) + ' kg'}
          />,
          chart,
        )}
      </>
    )
  const proposal = panel === 'market'
  const added = proposal && stage >= 0.5
  const count = proposal ? market.unreached - (added ? market.gain : 0) : totals[band].households
  return (
    <>
      <DistrictMap {...{ proposal, band, data, stage, expand, t, num, label }} />
      <div class="decision-stat">
        <span>
          {proposal
            ? t('Beyond 8 min', 'À plus de 8 min')
            : t('Households within', 'Ménages en') + ' ' + totals[band].minutes + ' min'}
        </span>
        <strong>
          {num(count)}
          {proposal && <small> {t('households', 'ménages')}</small>}
        </strong>
      </div>
      {proposal ? (
        createPortal(
          <Bars
            rows={[
              {
                label: t('Outside today’s coverage', 'Hors zone actuelle'),
                amount: market.unreached,
                display: num(market.unreached),
              },
              {
                label: t('With one more store', 'Avec un magasin de plus'),
                amount: market.unreached - market.gain,
                display: num(market.unreached - market.gain),
              },
            ]}
            caption={t('Additional households served', 'Ménages de plus desservis') + ' · ' + num(market.gain)}
          />,
          chart,
        )
      ) : (
        <div class="reach-bands" role="group" aria-label={t('Households by drive time', 'Ménages par durée du trajet')}>
          {totals.map(({ minutes, households }, i) => (
            <button key={minutes} aria-pressed={i === band} onClick={() => select(i)}>
              <span>{minutes} min</span>
              <strong>{num(households)}</strong>
              <i style={{ width: (100 * households) / totals.at(-1).households + '%' }} />
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function Panel(props) {
  const root = useRef(null)
  const expand = useExpanded(root)
  const Content = props.panel === 'land' ? Hillside : Decisions
  return (
    <div class={'relief guided decision-panel decision-' + props.panel} ref={root}>
      <Content {...props} root={root} expand={expand} />
    </div>
  )
}

export async function enhanceDecisions(article, reading) {
  const root = article.dataset.assets
  const cache = new Map()
  function load(file) {
    if (!cache.has(file))
      cache.set(
        file,
        fetch(root + file).then((response) => {
          if (!response.ok) throw new Error(file)
          return response.json()
        }),
      )
    return cache.get(file)
  }
  const data = await load('decisions.json')
  Object.assign(data, { root, reading })
  // A missing layer affects only its own panel. Preserve the local poster
  // until all geometry needed by that chapter has arrived.
  const files = {
    land: [],
    profile: [],
    reach: ['districts', 'times'],
    market: ['districts', 'shops', 'candidate', 'existing'],
    trace: ['stops', 'delivery'],
  }
  await Promise.allSettled(
    [...article.querySelectorAll('[data-panel]')].map(async (figure) => {
      const { panel } = figure.dataset
      const label = figure.querySelector('img').alt
      await Promise.all(files[panel].map(async (name) => (data[name] = await load(name + '.geojson'))))
      const chart = document.createElement('div')
      const host = document.createElement('div')
      figure.closest('.chapter').querySelector('.story-beat').append(chart)
      render(<Panel {...{ panel, data, chart, label }} />, host)
      figure.replaceChildren(host)
    }),
  )
}

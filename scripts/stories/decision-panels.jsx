import { render } from 'preact'
import { useRef, useState, useEffect, useLayoutEffect } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { Bars } from './compare'
import { MapTools, useExpanded } from './map'
import { usePanelZoom, useScene } from './use-scene'
import { DistrictMap, DeliveryMap } from './decision-maps'
import { dateLabel, kilograms, roadBudget, tonnes, travelReadings, tripMinutes } from './decision-model.mjs'

const revision = new URL(document.currentScript?.src || location.href).search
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
function useReading(stage, automatic = stage) {
  const [manual, set] = useState(null)
  useEffect(() => set(null), [stage])
  return [manual ?? automatic, set]
}

// Only the inputs change. All outputs come from the original survey and
// network bands. Carry the chosen values across the language handoff.
function useAssumption(data, key, base, min, max) {
  const saved = data.reading[key]
  const [value, set] = useState(Number.isFinite(saved) && saved >= min && saved <= max ? saved : base)
  return {
    value,
    base,
    min,
    max,
    change(n) {
      data.reading[key] = n
      set(n)
    },
  }
}

function Assumption({ control, label, format }) {
  const { value, base, min, max, change } = control
  return (
    <div class="assumption">
      <label>
        <span>
          {label}
          <strong>{format(value)}</strong>
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step="1"
          value={value}
          aria-label={label}
          aria-valuetext={format(value)}
          onInput={(e) => change(e.currentTarget.valueAsNumber)}
        />
      </label>
      <div>
        <span>{format(min)}</span>
        <button type="button" disabled={base === value} onClick={() => change(base)}>
          {t('Reset to ', 'Rétablir ')}
          {format(base)}
        </button>
        <span>{format(max)}</span>
      </div>
    </div>
  )
}

function Budget({ data }) {
  const { road } = data
  const rate = useAssumption(data, 'surfaceRate', Math.round(road.surfacing / road.surfaceVolume), 20, 80)
  const { surfacing, other, total, change } = roadBudget(road, rate.value)
  const delta =
    change === 0
      ? t('Original estimate', 'Estimation initiale')
      : price(Math.abs(change)) +
        (change > 0 ? t(' above the estimate', ' de plus que prévu') : t(' below the estimate', ' de moins que prévu'))
  return (
    <>
      <Assumption control={rate} label={t('Surface price per m³', 'Prix du revêtement par m³')} format={price} />
      <Bars
        rows={[
          { label: t('Surfacing', 'Revêtement'), amount: surfacing, display: price(surfacing) },
          { label: t('Other work', 'Autres travaux'), amount: other, display: price(other) },
        ]}
      />
      <div class="scenario-result" role="status">
        <strong>
          {t('Total', 'Total')} · {price(total)} CAD
        </strong>
        <span>{delta}</span>
      </div>
    </>
  )
}

function Weights({ data, day, selectDay }) {
  const { pounds } = data.recycling.sites.find((site) => site.id === 'south')
  const [rank, choose] = useState(0)
  const maximum = Math.max(...pounds.flat())
  const weights = pounds[day]
  const reading = num(kilograms(weights[rank])) + ' kg'
  const ranking = t('Load ', 'Chargement ') + (rank + 1) + t(' of ', ' sur ') + weights.length
  return (
    <div class="weigh-chart">
      <div class="weigh-heading">
        <strong>{t('South centre', 'Centre sud')}</strong>
        <span>{t('Tonnes received', 'Tonnes reçues')}</span>
      </div>
      <div class="day-summary">
        {pounds.map((list, i) => (
          <button type="button" key={i} onClick={() => selectDay(i)} aria-pressed={day === i}>
            {dateLabel(data.recycling.days[i], fr)}
            <strong>{num(tonnes(list), 2)} t</strong>
          </button>
        ))}
      </div>
      <div class="load-profile">
        {weights.map((lb, i) => (
          <i key={i} data-active={rank === i} style={{ height: (100 * lb) / maximum + '%' }} />
        ))}
        <input
          type="range"
          min="0"
          max={weights.length - 1}
          step="1"
          value={rank}
          onInput={(e) => choose(e.currentTarget.valueAsNumber)}
          aria-label={t(
            'Inspect loads from lightest to heaviest',
            'Examiner les chargements du plus léger au plus lourd',
          )}
          aria-valuetext={ranking + ' · ' + reading}
        />
      </div>
      <div class="weigh-reading" role="status">
        <span>{ranking}</span>
        <strong>{reading}</strong>
      </div>
      <p>
        {t(
          'Drag across the loads, from lightest to heaviest.',
          'Faites glisser le curseur du chargement le plus léger au plus lourd.',
        )}
      </p>
    </div>
  )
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
      {createPortal(<Budget data={data} />, chart)}
    </>
  )
}

function Delivery({ data, stage, label, expand, chart }) {
  const [day, selectDay] = useReading(Math.round(stage))
  return (
    <>
      <DeliveryMap {...{ data, label, day, selectDay, expand, stage, t }} />
      {createPortal(<Weights {...{ data, day, selectDay }} />, chart)}
    </>
  )
}

function Coverage({ panel, stage, data, expand, label, chart }) {
  const { totals, market } = data
  const [band, select] = useReading(Math.round(stage * 2))
  const approach = useAssumption(data, 'approach', data.newRoadMinutes, 1, 7)
  const [comparison, compare] = useReading(Math.round(stage), stage)
  const proposal = panel === 'market'
  const added = proposal && comparison >= 0.5
  const count = proposal ? market.unreached - (added ? market.gain : 0) : totals[band].households
  const time = (i) => tripMinutes(data, i, approach.value)
  useLayoutEffect(() => {
    if (proposal) return
    const readings = travelReadings(data, approach.value)
    for (const field of chart.closest('.chapter-copy').querySelectorAll('[data-reading]')) {
      field.textContent = readings[field.dataset.reading]
    }
  }, [approach.value, proposal, chart, data])
  return (
    <>
      <DistrictMap
        {...{ proposal, band, data, expand, t, num, label }}
        stage={proposal ? comparison : stage}
        approach={approach.value}
      >
        {!proposal && (
          <div
            class="reach-bands"
            role="group"
            aria-label={t('Households by drive time', 'Ménages par durée du trajet')}
          >
            {totals.map(({ minutes, households }, i) => (
              <button type="button" key={minutes} aria-pressed={i === band} onClick={() => select(i)}>
                <span>{time(i)} min</span>
                <strong>{num(households)}</strong>
                <i style={{ width: (100 * households) / totals.at(-1).households + '%' }} />
              </button>
            ))}
          </div>
        )}
      </DistrictMap>
      <div class="decision-stat">
        <span>
          {proposal
            ? t('Beyond 8 min', 'À plus de 8 min')
            : t('Households within', 'Ménages en') + ' ' + time(band) + ' min'}
        </span>
        <strong>
          {num(count)}
          {proposal && <small> {t('households', 'ménages')}</small>}
        </strong>
      </div>
      {proposal ? (
        createPortal(
          <>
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
            />
            <button class="compare-stores" type="button" onClick={() => compare(added ? 0 : 1)}>
              {added
                ? t('Show the five existing stores', 'Voir les cinq magasins actuels')
                : t('Add the proposed store', 'Ajouter le magasin proposé')}
            </button>
          </>,
          chart,
        )
      ) : (
        <>
          {createPortal(
            <>
              <Assumption
                control={approach}
                label={t('Time to the junction', 'Trajet jusqu’au carrefour')}
                format={(v) => v + ' min'}
              />
              <div class="scenario-result" role="status">
                <strong>
                  {time(band)} min · {num(count)} {t('households', 'ménages')}
                </strong>
                <span>
                  {approach.value}
                  {t(' min to the junction + ', ' min jusqu’au carrefour + ')}
                  {totals[band].minutes - data.newRoadMinutes}
                  {t(' min on existing roads', ' min sur les routes existantes')}
                </span>
              </div>
            </>,
            chart,
          )}
        </>
      )}
    </>
  )
}

function Decisions(props) {
  const { panel, root, expand, data } = props
  const stage = usePanelZoom(root, undefined, expand.expanded, data, panel + 'Progress')
  const Component = panel === 'profile' ? Profile : panel === 'trace' ? Delivery : Coverage
  return <Component {...props} stage={stage} />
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
        fetch(root + file + (file === 'decisions.json' ? revision : '')).then((response) => {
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
    trace: ['city', 'receivers', 'recycling'],
  }
  await Promise.allSettled(
    [...article.querySelectorAll('[data-panel]')].map(async (figure) => {
      const { panel } = figure.dataset
      const label = figure.querySelector('img').alt
      await Promise.all(
        files[panel].map(
          async (name) => (data[name] = await load(name + (name === 'recycling' ? '.json' : '.geojson'))),
        ),
      )
      const chart = document.createElement('div')
      const host = document.createElement('div')
      const beat = figure.closest('.chapter').querySelector('.story-beat')
      beat.insertBefore(chart, beat.querySelector('.next-decision'))
      render(<Panel {...{ panel, data, chart, label }} />, host)
      figure.replaceChildren(host)
    }),
  )
}

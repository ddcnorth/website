import { useRef, useMemo, useLayoutEffect, useState } from 'preact/hooks'
import { geoPath, geoTransform, select, zoom, zoomIdentity } from 'd3'
import { scaleBarFor } from '@pgmaps/geo-toolkit/map/map-scale'
import { ScaleMark } from '@pgmaps/geo-toolkit/map/ScaleMark'
import { MapTools, loadStoryMap } from './map'

// Keep the offline vector drawing operational while a live map loads.
// Release distant contexts so long stories also work on smaller devices.
function useLiveMap(props) {
  const host = useRef(null)
  const latest = useRef(props)
  const instance = useRef(null)
  const [ready, setReady] = useState(false)
  const [tools, setTools] = useState(null)
  useLayoutEffect(() => {
    latest.current = props
    instance.current?.update(props)
  }, [props.stage, props.band, props.expanded])
  useLayoutEffect(() => {
    if (!window.WebGL2RenderingContext) return
    let generation = 0
    function release() {
      generation++
      instance.current?.remove()
      instance.current = null
      setReady(false)
      setTools(null)
    }
    const observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return release()
        const token = ++generation
        try {
          const { mount } = await loadStoryMap()
          if (generation !== token) return
          const onError = () =>
            queueMicrotask(() => {
              if (generation === token) release()
            })
          instance.current = mount(host.current, { onError, onReady: setReady, onTools: setTools })
          instance.current.update(latest.current)
        } catch {
          if (generation === token) release()
        }
      },
      { rootMargin: '180px 0px' },
    )
    observer.observe(host.current)
    return () => {
      observer.disconnect()
      release()
    }
  }, [])
  return { host, ready, tools }
}

function MapHost({ live }) {
  return <div class="street-map" ref={live.host} data-ready={live.ready} aria-hidden={!live.ready} />
}

// Local equirectangular coordinates in metres. Fit the full area once and
// keep the same registration when the time band or proposed location changes.
function projection([lon, lat]) {
  const scale = 111195,
    xScale = scale * Math.cos((lat * Math.PI) / 180)
  const xy = ([x, y]) => [(x - lon) * xScale, (lat - y) * scale]
  const path = geoPath(
    geoTransform({
      point(x, y) {
        this.stream.point(...xy([x, y]))
      },
    }),
  ).digits(1)
  return { xy, path }
}

function useMap(expanded, bounds) {
  const ref = useRef(null),
    api = useRef(null)
  const [size, resize] = useState([320, 260])
  const [shift, move] = useState(zoomIdentity)
  useLayoutEffect(() => {
    const svg = ref.current
    const observer = new ResizeObserver(() => resize([svg.clientWidth, svg.clientHeight]))
    observer.observe(svg)
    const target = select(svg)
    const z = zoom()
      .scaleExtent([1, 8])
      .filter((e) => !e.button && (expanded || (e.type === 'wheel' ? e.ctrlKey || e.metaKey : !e.touches)))
      .on('zoom', (e) => move(e.transform))
    target.call(z).on('dblclick.zoom', null)
    api.current = {
      reset: () => target.call(z.transform, zoomIdentity),
      zoom: (dir) => target.call(z.scaleBy, 1.5 ** dir),
    }
    return () => {
      observer.disconnect()
      target.on('.zoom', null)
    }
  }, [expanded])
  const [w, h] = size
  const [[left, top], [right, bottom]] = bounds
  const k = 0.92 * Math.min(w / (right - left), h / (bottom - top))
  const transform = shift
    .translate(w / 2, h / 2)
    .scale(k)
    .translate(-(right + left) / 2, -(top + bottom) / 2)
  return {
    ref,
    transform,
    zoom: (dir) => api.current.zoom(dir),
    reset: (shift.k !== 1 || shift.x !== 0 || shift.y !== 0) && api.current.reset,
  }
}

function Tools({ map, expand, live }) {
  if (live.ready && live.tools) return <MapTools {...live.tools} expand={expand} />
  const bar = scaleBarFor(1 / map.transform.k, 55)
  return (
    <>
      <MapTools expand={expand} zoom={map.zoom} reset={map.reset} />
      {bar && (
        <div class="distance">
          <ScaleMark bar={bar} />
        </div>
      )}
    </>
  )
}

function neighbourhoods(data, proposal) {
  const { path, xy } = projection(data.start)
  const fits = {
    type: 'FeatureCollection',
    features: [...data.districts.features, ...(proposal ? [] : data.times.features)],
  }
  const dots = {}
  for (const [lng, lat, index] of data.dots) {
    const { band, gap } = data.districts.features[index].properties
    const group = proposal ? Number(gap) : band
    const [x, y] = xy([lng, lat])
    // Round line caps let thousands of household dots share a single path per group.
    dots[group] = (dots[group] || '') + 'M' + x.toFixed(1) + ',' + y.toFixed(1) + 'h0.1'
  }
  // Pull back from the first catchment as the allowed drive gets longer.
  // The store comparison stays fixed so the uncovered areas are easy to compare.
  const first = proposal ? null : data.times.features.find((f) => f.properties.minutes === data.totals[0].minutes)
  return {
    bounds: path.bounds(fits),
    initial: first && path.bounds(first),
    districts: path(data.districts),
    dots,
    site: xy(proposal ? data.market.location : data.start),
    stores: proposal ? data.shops.features.map((f) => xy(f.geometry.coordinates)) : [],
    areas: proposal
      ? [{ d: path(data.existing), current: true }, { d: path(data.candidate) }]
      : data.times.features.map((f) => ({ d: path(f), minutes: f.properties.minutes })),
  }
}

export function DistrictMap({ data, label, proposal, stage, band, expand, t, num }) {
  const live = useLiveMap({ data, label, panel: proposal ? 'market' : 'reach', stage, band, expanded: expand.expanded })
  const geo = useMemo(() => neighbourhoods(data, proposal), [data, proposal])
  const progress = band === Math.round(stage * 2) ? stage : band / 2
  const bounds = proposal
    ? geo.bounds
    : geo.bounds.map((corner, i) => corner.map((v, j) => v + (geo.initial[i][j] - v) * 0.52 * (1 - progress)))
  const map = useMap(expand.expanded, bounds)
  const { transform } = map
  const reveal = Math.max(0, Math.min(1, (stage - 0.2) / 0.55))
  const site = transform.apply(geo.site)
  const dotColour = (i) =>
    proposal ? (i === 1 ? 'var(--rust)' : 'var(--subtle)') : i >= 0 && i <= band ? 'var(--deep)' : 'var(--subtle)'
  return (
    <>
      <MapHost live={live} />
      <div class="city-map" hidden={live.ready}>
        <svg ref={map.ref} class="decision-map" role="img" aria-label={label}>
          <g transform={transform.toString()} fill-rule="evenodd">
            <path class="districts" d={geo.districts} />
            {geo.areas.map(({ d, minutes, current }) => {
              const visible = proposal ? (current ? 1 : reveal) : +(minutes <= data.totals[band].minutes)
              const color = proposal && current ? 'var(--subtle)' : 'var(--river)'
              return (
                <path
                  d={d}
                  fill={color}
                  fill-opacity={current ? 0.14 : 0.19}
                  stroke={color}
                  stroke-width={current ? 0.7 : 1.4}
                  opacity={visible}
                />
              )
            })}
            {Object.entries(geo.dots).map(([key, d]) => (
              <path
                d={d}
                fill="none"
                stroke={dotColour(+key)}
                stroke-linecap="round"
                stroke-width={Math.min(5, Math.max(1.6, transform.k * 145))}
              />
            ))}
          </g>
          {geo.stores.map((point) => {
            const [x, y] = transform.apply(point)
            return (
              <rect
                x={x - 4}
                y={y - 4}
                width="8"
                height="8"
                fill="var(--ink)"
                stroke="var(--canvas)"
                stroke-width="1.5"
              />
            )
          })}
          <g transform={'translate(' + site + ')'} opacity={proposal ? reveal : 1}>
            <circle r="13" stroke="var(--ink)" fill="var(--canvas)" stroke-width="1" fill-opacity=".83" />
            <circle r="7" fill={proposal ? 'var(--river)' : 'var(--rust)'} />
          </g>
        </svg>
      </div>
      <div class="decision-key">
        <span>
          <i style={{ background: proposal ? 'var(--rust)' : 'var(--deep)' }} />
          {proposal ? t('Outside existing coverage', 'Hors zone actuelle') : t('Within reach', 'À portée')}
        </span>
        <span>{t('1 dot ≈ ', '1 point ≈ ') + num(data.perDot) + t(' households', ' ménages')}</span>
        {proposal ? (
          <>
            <span>
              <i class="store-mark" />
              {t('Stores', 'Magasins')}
            </span>
            {reveal > 0 && (
              <span>
                <i style={{ background: 'var(--river)' }} />
                {t('Proposed site', 'Site proposé')}
              </span>
            )}
          </>
        ) : (
          <span>
            <i style={{ background: 'var(--rust)' }} />
            {t('Road junction', 'Jonction')}
          </span>
        )}
      </div>
      <Tools map={map} expand={expand} live={live} />
    </>
  )
}

function trip(data) {
  const { path, xy } = projection(data.stops.features[1].geometry.coordinates)
  const legs = data.delivery.features.map((f) => ({ d: path(f) }))
  return {
    bounds: path.bounds(data.delivery),
    stops: data.stops.features.map((f) => xy(f.geometry.coordinates)),
    roads: path({ type: 'MultiLineString', coordinates: data.background }),
    legs,
  }
}

export function DeliveryMap({ data, label, stage, expand, t, num, fr }) {
  const live = useLiveMap({ data, label, panel: 'trace', stage, expanded: expand.expanded })
  const geo = useMemo(() => trip(data), [data])
  const map = useMap(expand.expanded, geo.bounds)
  const { transform } = map
  const names = data.stops.features.map(({ properties: p }) => (fr ? p.nameFr ?? p.labelFr : p.name ?? p.label))
  const [pickup, , invoice, received] = data.records
  const weight = (n) => num(n) + ' kg'
  const labels = [weight(pickup.kg), t('No weigh-in', 'Pesée manquante'), weight(received.kg)]
  const progress = [1, stage]
  return (
    <>
      <MapHost live={live} />
      <div class="delivery-map" hidden={live.ready}>
        <svg ref={map.ref} class="decision-map" role="img" aria-label={label}>
          <g transform={transform.toString()} stroke-linejoin="round" stroke-linecap="round" fill="none">
            <path d={geo.roads} stroke="var(--subtle)" stroke-opacity=".42" stroke-width="1.5" />
            {geo.legs.map(({ d }, i) => {
              const done = progress[i]
              return (
                <>
                  <path d={d} stroke-width="5" stroke="var(--line)" />
                  <path
                    d={d}
                    stroke-width="5"
                    stroke={i ? 'var(--rust)' : 'var(--river)'}
                    pathLength="1"
                    stroke-dasharray={done + ' 2'}
                  />
                </>
              )
            })}
          </g>
        </svg>
        {geo.stops.map((stop, i) => {
          const [left, top] = transform.apply(stop)
          return (
            <div class={'delivery-stop stop-' + i} style={{ left, top }} data-reached={i < 2 || stage === 1}>
              <span>
                {names[i]}
                <strong>{labels[i]}</strong>
              </span>
            </div>
          )
        })}
      </div>
      <div class="decision-stat">
        <span>{t('Fictional shipment', 'Livraison fictive')}</span>
        <strong>{stage < 0.5 ? t('Glass', 'Verre') : weight(invoice.kg - received.kg)}</strong>
        {stage >= 0.5 && <span>{t('to reconcile', 'à expliquer')}</span>}
      </div>
      <div class="decision-key">
        <span>
          <i style={{ background: 'var(--river)' }} />
          {t('Collected', 'Collecte')} · {weight(pickup.kg)}
        </span>
        <span>
          <i style={{ background: 'var(--rust)' }} />
          {t('Invoiced', 'Facture')} · {weight(invoice.kg)}
        </span>
      </div>
      <Tools map={map} expand={expand} live={live} />
    </>
  )
}

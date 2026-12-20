// Lazy entry for the geographic chapters. Use the same Map, vector layers,
// markers, theme styles and camera helpers as the full project reader.
import { render } from 'preact'
import { useEffect, useRef, useMemo, useState, useLayoutEffect } from 'preact/hooks'
import { Map, MapMarker, MarkerContent, MapRoute, useMap } from '@pgmaps/geo-toolkit/map/map'
import { MapFillLayer } from '@pgmaps/geo-toolkit/map/layers/fill'
import { MapCircleLayer } from '@pgmaps/geo-toolkit/map/layers/circle'
import { pointBounds } from '@pgmaps/geo-toolkit/map/map-fit'
import { greatCircleMeters, scaleBarFor } from '@pgmaps/geo-toolkit/map/map-scale'
import { ScaleMark } from '@pgmaps/geo-toolkit/map/ScaleMark'

const fr = document.documentElement.lang === 'fr'
const t = (a, b) => (fr ? b : a)
const number = (n) => Number(n).toLocaleString(fr ? 'fr-CA' : 'en-CA')
const locale = fr
  ? {
      'CooperativeGesturesHandler.WindowsHelpText': 'Maintenez Ctrl et faites défiler pour zoomer',
      'CooperativeGesturesHandler.MacHelpText': 'Maintenez ⌘ et faites défiler pour zoomer',
      'CooperativeGesturesHandler.MobileHelpText': 'Déplacez la carte avec deux doigts',
      'AttributionControl.ToggleAttribution': 'Sources de la carte',
    }
  : {}
const bounds = (collection) => {
  const coords = []
  function add(p) {
    if (typeof p[0] === 'number') coords.push(p)
    else p.forEach(add)
  }
  collection.features.forEach((f) => add(f.geometry.coordinates))
  return pointBounds(coords, { pad: 0.05, minSpan: 0 })
}

function Camera({ data, panel, progress, expanded, onReady, onTools }) {
  const { map, isLoaded } = useMap()
  const view = useRef(null)
  const [bar, setBar] = useState()
  const range = useMemo(() => {
    if (panel === 'trace') return [bounds(data.delivery)]
    if (panel === 'market') return [bounds(data.districts)]
    // Fit the current catchment, then pull back to include the full census area.
    return [
      bounds({ features: [data.times.features.find((f) => f.properties.minutes === data.totals[0].minutes)] }),
      bounds({ features: [...data.districts.features, ...data.times.features] }),
    ]
  }, [data, panel])
  useLayoutEffect(() => {
    if (!map) return
    const motion = { current: progress }
    let manual = false
    function tools() {
      onTools({
        zoom: (dir) => {
          manual = true
          map.zoomTo(map.getZoom() + dir, { duration: 0 })
          tools()
        },
        reset: manual
          ? () => {
              manual = false
              fit()
              tools()
            }
          : null,
      })
    }
    function fit() {
      if (manual) return
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      if (!w || !h) return
      const mobile = h < 540
      const pad =
        panel === 'trace'
          ? { top: mobile ? 87 : 114, bottom: mobile ? 86 : 108, left: 70, right: 70 }
          : {
              top: mobile ? 41 : 64,
              bottom: (mobile ? 68 : 84) + (panel === 'reach' ? (mobile ? 62 : 82) : 0),
              left: 12,
              right: mobile ? 40 : 26,
            }
      // The camera always centres the useful map area between the overlays.
      const padding = { ...pad, top: Math.min(h * 0.28, pad.top), bottom: Math.min(h * 0.38, pad.bottom) }
      const [start, end] = range
      const box = end
        ? start.map((corner, i) => corner.map((v, j) => v + (end[i][j] - v) * (0.25 + 0.75 * motion.current)))
        : start
      const pose = map.cameraForBounds(box, { padding, maxZoom: 16 })
      if (pose) map.jumpTo({ center: pose.center, zoom: pose.zoom })
    }
    function scale() {
      const y = map.getContainer().clientHeight / 2
      const m = greatCircleMeters(map.unproject([0, y]), map.unproject([80, y])) / 80
      setBar(scaleBarFor(m, 53))
    }
    const move = (e) => {
      if (e.originalEvent && !manual) {
        manual = true
        tools()
      }
    }

    map.on('movestart', move)
    map.on('move', scale)
    map.on('resize', fit)
    tools()
    fit()
    scale()
    view.current = {
      seek(value) {
        motion.current = value
        fit()
      },
    }
    return () => {
      map.off('movestart', move)
      map.off('move', scale)
      map.off('resize', fit)
    }
  }, [map, range, panel])
  // Wait for the story layers as well as the basemap. The first style can
  // reach idle before the toolkit has attached the local sources.
  useEffect(() => {
    if (!isLoaded) return
    const loaded = () => onReady(true)
    map.once('idle', loaded)
    map.triggerRepaint()
    return () => map.off('idle', loaded)
  }, [map, isLoaded, onReady])
  useLayoutEffect(() => {
    view.current?.seek(progress)
  }, [progress])
  useEffect(() => {
    if (expanded) map.cooperativeGestures.disable()
    else map.cooperativeGestures.enable()
  }, [map, expanded])
  return (
    <>
      {isLoaded && bar && (
        <div class="distance">
          <ScaleMark bar={bar} />
        </div>
      )}
      <span class="keyboard-map" aria-hidden="true">
        {t('Arrow keys to pan', 'Flèches pour déplacer la carte')}
      </span>
    </>
  )
}

function Pin({ point, children }) {
  return (
    <MapMarker longitude={point[0]} latitude={point[1]}>
      <MarkerContent>{children}</MarkerContent>
    </MapMarker>
  )
}
function Districts({ data, panel, stage, band, colors }) {
  const proposal = panel === 'market'
  const [area, select] = useState()
  const dots = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: data.dots.map(([lng, lat, index], id) => {
        const { band, gap } = data.districts.features[index].properties
        return { type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { band, gap, id } }
      }),
    }),
    [data],
  )
  const active = proposal ? ['get', 'gap'] : ['all', ['>=', ['get', 'band'], 0], ['<=', ['get', 'band'], band]]
  const reveal = Math.min(1, Math.max(0, (stage - 0.2) / 0.55))
  const current = area && data.districts.features.find((f) => String(f.properties.id) === area)?.properties
  const minutes = current && data.totals[current.band]?.minutes
  const status = proposal
    ? current?.gap
      ? t('Over 8 min from existing stores', 'À plus de 8 min des magasins actuels')
      : t('Within 8 min of an existing store', 'À 8 min ou moins d’un magasin actuel')
    : minutes
      ? t('Within ', 'En ') + minutes + ' min'
      : t('Beyond 25 min', 'À plus de 25 min')
  return (
    <>
      <MapFillLayer
        data={data.districts}
        fillColor={colors.subtle}
        fillOpacity={0.07}
        lineColor={colors.subtle}
        lineOpacity={0.47}
        lineWidth={0.7}
        selectedId={area}
        selectionColor={colors.ink}
        selectionWidth={2}
        onFeatureClick={(id) => select(id)}
      />
      {proposal ? (
        <>
          <MapFillLayer
            data={data.existing}
            interactive={false}
            fillColor={colors.subtle}
            fillOpacity={0.1}
            lineColor={colors.subtle}
            lineOpacity={0.52}
          />
          <MapFillLayer
            data={data.candidate}
            interactive={false}
            fillColor={colors.river}
            fillOpacity={0.26 * reveal}
            lineColor={colors.river}
            lineWidth={2}
            lineOpacity={reveal}
            fadeMs={0}
          />
        </>
      ) : (
        <MapFillLayer
          data={data.times}
          interactive={false}
          fillColor={colors.river}
          fillOpacity={0.15}
          lineColor={colors.river}
          lineWidth={1.4}
          lineOpacity={0.92}
          filter={['<=', ['get', 'minutes'], data.totals[band].minutes]}
        />
      )}
      <MapCircleLayer
        data={dots}
        radius={['interpolate', ['linear'], ['zoom'], 8, 1, 11, 1.8, 14, 3.5]}
        strokeWidth={0}
        hoverEnabled={false}
        color={['case', active, proposal ? colors.rust : colors.deep, colors.subtle]}
        opacity={['case', active, 0.92, 0.55]}
      />
      {proposal &&
        data.shops.features.map(({ geometry, properties }) => (
          <Pin key={properties.id} point={geometry.coordinates}>
            <span class="shop-pin" />
          </Pin>
        ))}
      <Pin point={proposal ? data.market.location : data.start}>
        <span
          class="site-pin"
          style={{ background: proposal ? colors.river : colors.rust, opacity: proposal ? reveal : 1 }}
        />
      </Pin>
      {current && (
        <div class="area-reading">
          <span role="status">
            <strong>
              {number(current.households)} {t('households', 'ménages')}
            </strong>
            <br />
            {status}
          </span>
          <button
            type="button"
            onClick={() => select(null)}
            aria-label={t('Close area details', 'Fermer les détails du secteur')}
          >
            ×
          </button>
        </div>
      )}
    </>
  )
}

// Follow the road route by distance. A short segment at the end of
// the highlighted portion makes the position continuous when scrolling back.
function routeAt(points) {
  const lengths = [0]
  const ll = ([lng, lat]) => ({ lng, lat })
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + greatCircleMeters(ll(points[i - 1]), ll(points[i])))
  return (progress) => {
    if (progress >= 1) return points
    const d = lengths.at(-1) * progress
    const i = lengths.findIndex((x) => x > d)
    const f = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1])
    return [...points.slice(0, i), points[i].map((n, j) => points[i - 1][j] + (n - points[i - 1][j]) * f)]
  }
}
function Shipment({ data, stage, colors }) {
  const [first, second] = data.delivery.features.map((f) => f.geometry.coordinates)
  const slice = useMemo(() => routeAt(second), [second])
  const highlighted = useMemo(() => slice(stage), [slice, stage])
  const [pickup, , invoice, received] = data.records
  const weight = (record) => number(record.kg) + ' kg'
  const labels = [weight(pickup), t('No weigh-in', 'Pesée manquante'), weight(received)]
  return (
    <>
      <MapRoute coordinates={first} color={colors.canvas} width={8} opacity={1} interactive={false} />
      <MapRoute coordinates={second} color={colors.canvas} width={8} opacity={1} interactive={false} />
      <MapRoute coordinates={second} color={colors.subtle} width={3} dashArray={[1, 2]} interactive={false} />
      <MapRoute coordinates={first} color={colors.river} width={5} opacity={1} interactive={false} />
      <MapRoute
        coordinates={highlighted}
        color={colors.rust}
        width={5}
        opacity={stage ? 1 : 0}
        opacityTransitionMs={0}
        interactive={false}
      />
      {stage > 0 && stage < 1 && (
        <Pin point={highlighted.at(-1)}>
          <span class="shipment-pin" />
        </Pin>
      )}
      {data.stops.features.map(({ geometry, properties }, i) => (
        <Pin key={properties.id} point={geometry.coordinates}>
          <div class={'delivery-stop stop-' + i} data-reached={i < 2 || stage === 1}>
            <span>
              {fr ? properties.nameFr ?? properties.labelFr : properties.name ?? properties.label}
              <strong>{labels[i]}</strong>
              {i === 1 && stage >= 0.5 && (
                <small>
                  {t('Invoice', 'Facture')} · {weight(invoice)}
                </small>
              )}
            </span>
          </div>
        </Pin>
      ))}
    </>
  )
}

function LiveMap(props) {
  const { panel, host, data, stage, band, onError } = props
  const [theme, setTheme] = useState(document.documentElement.dataset.theme)
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  const colors = useMemo(() => {
    const style = getComputedStyle(host)
    return Object.fromEntries(
      ['river', 'deep', 'subtle', 'rust', 'ink', 'canvas'].map((c) => [c, style.getPropertyValue('--' + c).trim()]),
    )
  }, [theme])
  const trace = panel === 'trace'
  const progress = panel === 'reach' ? (band === Math.round(stage * 2) ? stage : band / 2) : 0
  function configure(map) {
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    const canvas = map.getCanvas()
    const failed = (e) => {
      if (!map.isStyleLoaded() && !e.sourceId) onError()
    }
    canvas.addEventListener('webglcontextlost', onError)
    map.on('error', failed)
    return () => {
      canvas.removeEventListener('webglcontextlost', onError)
      map.off('error', failed)
    }
  }
  return (
    <Map
      theme={theme}
      controls={null}
      showLoadingOverlay={false}
      rtlTextPlugin={false}
      locale={{ ...locale, 'Map.Title': props.label }}
      center={trace ? data.stops.features[1].geometry.coordinates : data.start}
      zoom={10}
      minZoom={6}
      maxZoom={18}
      cooperativeGestures
      dragRotate={false}
      maxPitch={0}
      pitchWithRotate={false}
      touchPitch={false}
      onMapCreate={configure}
      onCreateError={onError}
    >
      <Camera {...props} progress={progress} />
      {trace ? <Shipment {...props} colors={colors} /> : <Districts {...props} colors={colors} />}
    </Map>
  )
}

export function mount(host, options) {
  const update = (props) => render(<LiveMap {...props} {...options} host={host} />, host)
  return { update, remove: () => render(null, host) }
}

import { useEffect, useRef, useState } from 'preact/hooks'
import { Layers, names } from './layers'
import { examples } from './surface-grid.mjs'
import { Expand, SurveyMap, useExpanded } from './map'
import { MapSwipe } from '@pgmaps/geo-toolkit/ui/map-swipe'
import { RendererChoiceField, useStoredEnginePreference } from '@pgmaps/geo-toolkit/ui/renderer-choice'
import { rendererOrder } from '@pgmaps/geo-toolkit/rendererPreference'

const fr = document.documentElement.lang === 'fr'

// Both views use identical map coordinates. The overlay passes taps through
// to the lower map, so selection works on either side of the handle.
const engines = ['webgl']
const t = (en, french) => (fr ? french : en)
export function Compare({ left, right, leftLabel, rightLabel, square = false, scene, onPositionChange }) {
  const compareLabel = fr ? 'Comparer les vues « ' + leftLabel + ' » et « ' + rightLabel + ' »' : undefined
  return (
    <>
      <div class={square ? 'reveal square' : 'reveal'}>
        {scene}
        <MapSwipe {...{ left, right, leftLabel, rightLabel, compareLabel, onPositionChange }} />
      </div>
      <div class="art-bar reveal-key">
        <strong>{leftLabel}</strong>
        <span>{fr ? 'Faire glisser' : 'Drag to compare'}</span>
        <strong>{rightLabel}</strong>
      </div>
    </>
  )
}

export function Relief({ data, image, left, right, compare, alternate, alternateLabel }) {
  const [switched, toggle] = useState(false)
  const label = switched ? alternateLabel : right
  const [mode, show] = useState('forest')
  const [point, select] = useState(examples[0])
  const flatPose = useRef(null)
  const fromMap = useRef(null)
  const layers = mode === 'layers'
  const map = mode !== 'forest' && !layers
  function change(next) {
    if (next === mode) return
    fromMap.current = map ? flatPose.current : null
    const url = new URL(location.href)
    if (next === 'forest') url.searchParams.delete('view')
    else url.searchParams.set('view', next === 'layers' ? 'layers' : 'map')
    history.replaceState(history.state, '', url)
    setViewer(null)
    show(next)
  }
  useEffect(() => {
    if (!data) return
    const requested = new URL(location.href).searchParams.get('view')
    const initial = ['map', 'layers'].includes(requested) ? requested : 'forest'
    show(data.reading.mode ?? initial)
    select(data.reading.point ?? examples[0])
    toggle(data.reading.switched ?? false)
  }, [data])
  useEffect(() => {
    if (data) Object.assign(data.reading, { mode, point, switched })
  }, [data, mode, point, switched])
  const ref = useRef(null)
  const expand = useExpanded(ref)
  const host = useRef(null)
  const [preference, choose] = useStoredEnginePreference('ddc-forest-renderer', engines)
  const [viewer, setViewer] = useState(null)
  const [failed, setFailed] = useState(false)
  const [position, setPosition] = useState(50)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.25) {
          setNear(true)
          observer.disconnect()
        }
      },
      { threshold: 0.25 },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  const live = near && !map && !!data && rendererOrder(engines, preference).length > 0
  useEffect(() => {
    if (!live) return
    const abort = new AbortController()
    const fail = () => {
      if (abort.signal.aborted) return
      abort.abort()
      setViewer(null)
      setFailed(true)
    }
    setFailed(false)
    if (!window.WebGL2RenderingContext) fail()
    else {
      const module = new URL('../../story-map/forest-3d.js', new URL(data.root, location.href))
      import(module.href)
        .then((lib) => {
          if (abort.signal.aborted) return
          const build = layers ? lib.createSurfaces : lib.createForest
          const label = layers
            ? t(
                'Surface elevation, canopy height and bare ground',
                'Altitude de la surface, hauteur de la canopée et altitude du sol',
              )
            : image.alt
          return build(host.current, data, label, fail, abort.signal, fromMap.current, select)
        })
        .then((view) => {
          if (!abort.signal.aborted) setViewer(view)
        })
        .catch(fail)
    }
    return () => {
      abort.abort()
      setViewer(null)
      setFailed(false)
    }
  }, [live, data, layers])
  useEffect(
    () => viewer?.compare?.(position, switched, expand.expanded),
    [viewer, position, switched, expand.expanded],
  )
  const planImage = data && names[mode] ? data.root + mode + '-map.webp' : data?.plan
  // Reserve space before the camera starts moving. Adding this button later
  // can wrap the translated controls, resize the scene and stop the tilt.
  const replay = live && !failed && !matchMedia('(prefers-reduced-motion: reduce)').matches && (
    <button
      class="lift-replay"
      disabled={!viewer}
      style={{ visibility: viewer ? 'visible' : 'hidden' }}
      onClick={viewer?.replay}
      aria-label={t('Replay from above', 'Revoir depuis le dessus')}
      title={t('Replay from above', 'Revoir depuis le dessus')}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5.2 6.5A9 9 0 1 1 3 14M5 2v5h5" />
        <path class="play" d="m10 8 6 4-6 4z" />
      </svg>
    </button>
  )
  return (
    <div
      ref={ref}
      class={map ? 'relief-map' : 'relief' + (live && viewer ? ' live-3d' : '') + (layers ? ' stacked' : '')}
    >
      {data && (
        <div class="map-mode" role="group" aria-label={t('Survey view', 'Vue du relevé')}>
          <button aria-pressed={map} onClick={() => change('map')}>
            {t('Map', 'Carte')}
          </button>
          <button aria-pressed={mode === 'forest'} onClick={() => change('forest')}>
            3D
          </button>
          <button aria-pressed={layers} onClick={() => change('layers')}>
            {t('Layers', 'Couches')}
          </button>
        </div>
      )}
      {map ? (
        <SurveyMap
          key={mode}
          data={data}
          expansion={expand}
          planImage={planImage}
          flatPose={flatPose}
          pick={(x, y) => {
            select([Math.floor(x), Math.floor(y)])
            change('layers')
          }}
        >
          {(ready) => (
            <>
              {!ready && (
                <div class="plot">
                  <img src={planImage} alt={names[mode] || left} />
                </div>
              )}
              <div class="map-caption">
                <strong>{names[mode] || left}</strong>
                {ready && (
                  <span>{t('Pick a point to see its layers', 'Choisir un point pour voir ses couches')}</span>
                )}
              </div>
            </>
          )}
        </SurveyMap>
      ) : (
        <>
          <div class="map-tools">
            <Expand {...expand} />
            {viewer && !layers && (
              <>
                <button aria-label={t('Zoom in', 'Zoom avant')} onClick={() => viewer.zoom(1.4)}>
                  +
                </button>
                <button aria-label={t('Zoom out', 'Zoom arrière')} onClick={() => viewer.zoom(1 / 1.4)}>
                  −
                </button>
                <button aria-label={t('Reset view', 'Recentrer')} onClick={viewer.reset}>
                  ↺
                </button>
              </>
            )}
          </div>
          {layers ? (
            <Layers {...{ data, host, point, select, viewer, replay, pending: live && !failed }} open={change} />
          ) : (
            <Compare
              left={<img src={image.src} alt={image.alt} />}
              right={<img src={switched ? alternate : compare} alt={label} />}
              scene={<div ref={host} class="forest-scene" />}
              onPositionChange={setPosition}
              leftLabel={left}
              rightLabel={label}
            />
          )}
          {data && (
            <RendererChoiceField
              className="forest-engine"
              value={preference}
              onChange={choose}
              label={t('View', 'Vue')}
              automaticLabel={t('Automatic', 'Automatique')}
              engines={[{ id: engines[0], label: t('Interactive 3D', '3D interactive') }]}
              ownLabel={t('Static', 'Statique')}
              note={
                failed ? t('3D unavailable. Showing images.', '3D indisponible. Images affichées.') : undefined
              }
            />
          )}
          {!layers && alternate && (
            <div class="art-bar relief-options" role="group" aria-label={fr ? 'Vue de droite' : 'Right view'}>
              <span>{fr ? 'Comparer avec' : 'Compare with'}</span>
              <span class="cycle">
                <button aria-pressed={!switched} onClick={() => toggle(false)}>
                  {right}
                </button>
                <button aria-pressed={switched} onClick={() => toggle(true)}>
                  {alternateLabel}
                </button>
                {replay}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// The two bars in each comparison share a linear scale starting at zero.
export function Bars({ rows, caption }) {
  const max = Math.max(1, ...rows.map((row) => row.amount ?? 0))
  return (
    <div class="bar-comparison">
      {rows.map(({ label, amount, display }) => (
        <div class="bar-row" key={label}>
          <div>
            <span>{label}</span>
            <strong>{display}</strong>
          </div>
          <div class="bar-track" aria-hidden="true">
            <div style={{ width: (100 * (amount ?? 0)) / max + '%' }} />
          </div>
        </div>
      ))}
      {caption && <p>{caption}</p>}
    </div>
  )
}

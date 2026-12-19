import { useEffect, useRef, useState } from 'preact/hooks'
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
  const [map, show] = useState(false)
  useEffect(() => {
    if (!data) return
    show(data.reading.map ?? false)
    toggle(data.reading.switched ?? false)
  }, [data])
  useEffect(() => {
    if (data) Object.assign(data.reading, { map, switched })
  }, [data, map, switched])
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
        if (entry.isIntersecting) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin: '15% 0px' }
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
          return lib.createForest(host.current, data, image.alt, fail, abort.signal)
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
  }, [live, data])
  useEffect(
    () => viewer?.compare(position, switched, expand.expanded),
    [viewer, position, switched, expand.expanded]
  )
  const mode = data && (
    <button class="map-mode" onClick={() => show(!map)}>
      {map ? (fr ? 'Vue en relief' : 'Relief view') : fr ? 'Carte' : 'Map view'}
    </button>
  )
  return (
    <div ref={ref} class={map ? 'relief-map' : live && viewer ? 'relief live-3d' : 'relief'}>
      {map ? (
        <SurveyMap data={data} tools={mode} expansion={expand}>
          {(live) =>
            live ? null : (
              <div class="plot">
                <img src={data.plan} alt={left} />
              </div>
            )
          }
        </SurveyMap>
      ) : (
        <>
          {mode}
          <div class="map-tools">
            <Expand {...expand} />
            {viewer && (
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
          <Compare
            left={<img src={image.src} alt={image.alt} />}
            right={<img src={switched ? alternate : compare} alt={label} />}
            scene={<div ref={host} class="forest-scene" />}
            onPositionChange={setPosition}
            leftLabel={left}
            rightLabel={label}
          />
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
          {alternate && (
            <div class="art-bar relief-options" role="group" aria-label={fr ? 'Vue de droite' : 'Right view'}>
              <span>{fr ? 'Comparer avec' : 'Compare with'}</span>
              <span class="cycle">
                <button aria-pressed={!switched} onClick={() => toggle(false)}>
                  {right}
                </button>
                <button aria-pressed={switched} onClick={() => toggle(true)}>
                  {alternateLabel}
                </button>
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

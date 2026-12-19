import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Layers, names } from './layers'
import { ScaleMark } from '@pgmaps/geo-toolkit/map/ScaleMark'
import { scaleBarFor } from '@pgmaps/geo-toolkit/map/map-scale'
import { bindStoryScroll } from '@pgmaps/geo-toolkit/stories/scrollTrack'
import { groundTrack, viewAt } from './ground-scroll.mjs'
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
export function Compare({ left, right, leftLabel, rightLabel, square = false, onPositionChange }) {
  const compareLabel = fr ? 'Comparer les vues « ' + leftLabel + ' » et « ' + rightLabel + ' »' : undefined
  return (
    <>
      <div class={square ? 'reveal square' : 'reveal'}>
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

const views = ['map', 'forest', 'layers']
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const revision = new URL(document.currentScript?.src || location.href).search

export function Relief({ data, image, left, right, compare, alternate, alternateLabel, steps }) {
  const ref = useRef(null)
  const host = useRef(null)
  const [zoom, setZoom] = useState(0)
  const bar = zoom ? scaleBarFor(1 / zoom, 80) : null
  const track = useRef(null)
  const wasGuided = useRef(false)
  const progress = useRef(1)
  const current = useRef(null)
  const expand = useExpanded(ref)
  const [switched, toggle] = useState(false)
  const label = switched ? alternateLabel : right
  const [mode, show] = useState('forest')
  const [mapLayer, setMapLayer] = useState('map')
  const [point, select] = useState(examples[0])
  const [preference, choose] = useStoredEnginePreference('ddc-forest-renderer', engines)
  const [viewer, setViewer] = useState(null)
  const [failed, setFailed] = useState(false)
  const [position, setPosition] = useState(50)
  const [near, setNear] = useState(false)
  const [reduced, reduce] = useState(motion.matches)
  const webgl = !!window.WebGL2RenderingContext && rendererOrder(engines, preference).length > 0
  const guided = steps && webgl && !failed && !reduced
  const live = near && !!data && webgl
  const map = mode === 'map'
  const layers = mode === 'layers'
  const planImage = data && names[mapLayer] ? data.root + mapLayer + '-map.webp' : data?.plan

  function seek(value) {
    progress.current = value
    const next = viewAt(value)
    show(next)
    current.current?.seek(value)
    if (data) data.reading.mode = next
    const hash = '#' + ref.current.closest('.chapter').id
    if (
      Number.isInteger(value) &&
      (location.hash === hash || (!location.hash && value > 0 && track.current))
    ) {
      const url = new URL(location.href)
      const param = next === 'forest' ? '3d' : next
      if (url.searchParams.get('view') !== param && (value || url.searchParams.has('view'))) {
        url.hash = hash
        url.searchParams.set('view', param)
        history.replaceState(history.state, '', url)
      }
    }
  }
  function change(next) {
    const layer = names[next] ? next : 'map'
    if (names[next]) next = 'map'
    if (next === 'map') setMapLayer(layer)
    const chapter = ref.current.closest('.chapter')
    if (location.hash !== '#' + chapter.id) history.replaceState(history.state, '', '#' + chapter.id)
    const target = views.indexOf(next)
    if (track.current) track.current.go(target)
    else seek(target)
  }
  useEffect(() => {
    const onMotion = () => reduce(motion.matches)
    motion.addEventListener('change', onMotion)
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin: '35% 0px' },
    )
    observer.observe(ref.current)
    return () => {
      motion.removeEventListener('change', onMotion)
      observer.disconnect()
    }
  }, [])
  useLayoutEffect(() => {
    if (!data) return
    select(data.reading.point ?? examples[0])
    toggle(data.reading.switched ?? false)
    setMapLayer(data.reading.mapLayer ?? 'map')
  }, [data])
  useEffect(() => {
    if (data) Object.assign(data.reading, { point, switched, mapLayer })
  }, [data, point, switched, mapLayer])
  useLayoutEffect(() => {
    if (!data) return
    const requested = new URL(location.href).searchParams.get('view')
    const stored = data.reading.mode ?? (requested === '3d' ? 'forest' : requested)
    const index = views.indexOf(stored)
    const chapter = ref.current.closest('.chapter')
    const leaving = wasGuided.current && !guided
    wasGuided.current = guided
    if (!guided) {
      // When compact controls replace the scroll sequence, keep this chapter on screen.
      if (leaving && location.hash === '#' + chapter.id)
        chapter.scrollIntoView({ block: 'start', behavior: 'instant' })
      seek(index < 0 ? (steps ? 0 : 1) : index)
      return
    }
    const path = bindStoryScroll(groundTrack(ref.current, seek))
    track.current = path
    function restore() {
      if (location.hash === '#' + chapter.id && index >= 0) path.go(index, 'instant')
      else path.follow()
    }
    // Let the browser resolve the initial chapter fragment before a deep link.
    if (document.readyState === 'complete') restore()
    else window.addEventListener('load', restore, { once: true })
    return () => {
      window.removeEventListener('load', restore)
      path.dispose()
      track.current = null
    }
  }, [data, guided])
  useEffect(() => {
    if (!live) return
    const abort = new AbortController()
    const fail = () => {
      if (abort.signal.aborted) return
      abort.abort()
      current.current = null
      setViewer(null)
      setFailed(true)
    }
    setFailed(false)
    const module = new URL('../../story-map/forest-3d.js', new URL(data.root, location.href))
    module.search = revision
    import(module.href)
      .then((lib) => {
        abort.signal.throwIfAborted()
        return lib.createForest(host.current, data, image.alt, fail, abort.signal, {
          select,
          onScale: setZoom,
          inspect(point) {
            select(point)
            change('layers')
          },
        })
      })
      .then((view) => {
        if (abort.signal.aborted) return
        current.current = view
        view.seek(progress.current)
        setViewer(view)
      })
      .catch(fail)
    return () => {
      abort.abort()
      current.current = null
      setViewer(null)
      setFailed(false)
    }
  }, [live, data])
  useLayoutEffect(() => {
    viewer?.setMap(
      mapLayer,
      map ? names[mapLayer] || left : layers ? t('Survey layers', 'Couches du relevé') : image.alt,
    )
  }, [viewer, mapLayer, mode])
  useEffect(() => {
    viewer?.compare(position, switched, expand.expanded)
  }, [viewer, position, switched, expand.expanded])

  return (
    <div ref={ref} data-view={mode} class={'relief' + (guided ? ' guided' : '') + (viewer ? ' live-3d' : '')}>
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
      {data && map && !viewer && webgl && !failed && (
        <div class="plan-placeholder">
          <img src={planImage} alt={names[mapLayer] || left} />
        </div>
      )}
      {data && map && !viewer && (!webgl || failed) && (
        <div class="ground-plan" inert={!map}>
          <SurveyMap
            data={data}
            expansion={expand}
            planImage={planImage}
            pick={(x, y) => {
              select([Math.floor(x), Math.floor(y)])
              change('layers')
            }}
          >
            {(ready) => (
              <>
                {!ready && (
                  <div class="plot">
                    <img src={planImage} alt={names[mapLayer] || left} />
                  </div>
                )}
                <div class="map-caption">
                  <strong>{names[mapLayer] || left}</strong>
                  {ready && (
                    <span>
                      {t('Pick a point to see its layers', 'Choisir un point pour voir ses couches')}
                    </span>
                  )}
                </div>
              </>
            )}
          </SurveyMap>
        </div>
      )}
      <div class="forest-scene" ref={host} />
      {map && viewer && (
        <>
          {bar && (
            <span class="distance" aria-hidden="true">
              <ScaleMark bar={bar} />
            </span>
          )}
          <div class="map-caption">
            <strong>{names[mapLayer] || left}</strong>
            <span>{t('Pick a point to see its layers', 'Choisir un point pour voir ses couches')}</span>
          </div>
        </>
      )}
      {(!map || viewer) && (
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
      )}
      <div class="ground-forest" inert={mode !== 'forest'}>
        <Compare
          left={<img src={image.src} alt={image.alt} />}
          right={<img src={switched ? alternate : compare} alt={label} />}
          onPositionChange={setPosition}
          leftLabel={left}
          rightLabel={label}
        />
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
      </div>
      {data && (
        <div class="ground-layers" inert={!layers}>
          <Layers
            data={data}
            point={point}
            select={select}
            viewer={viewer}
            pending={live && !failed}
            open={change}
          />
        </div>
      )}
      {data && !map && (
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

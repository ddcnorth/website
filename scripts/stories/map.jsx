import { render } from 'preact'
import { ScaleMark } from '@pgmaps/geo-toolkit/map/ScaleMark'
import { useEffect, useRef, useState } from 'preact/hooks'
import { fitMapToPoints } from '@pgmaps/geo-toolkit/map/map-fit'
import { greatCircleMeters, scaleBarFor } from '@pgmaps/geo-toolkit/map/map-scale'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => fr ? french : en
const runtime = new URL('../../story-map/', new URL(document.querySelector('.story').dataset.assets, location.href))
let library
function loadMap() {
  if (!library) {
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = new URL('maplibre-gl.css', runtime)
    document.head.append(css)
    library = import(new URL('maplibre-gl.mjs', runtime).href)
  }
  return library
}

const locale = fr ? {
  'Map.Title': 'Carte interactive du relevé forestier',
  'CooperativeGesturesHandler.WindowsHelpText': 'Maintenez Ctrl et faites défiler pour zoomer',
  'CooperativeGesturesHandler.MacHelpText': 'Maintenez ⌘ et faites défiler pour zoomer',
  'CooperativeGesturesHandler.MobileHelpText': 'Déplacez la carte avec deux doigts',
} : { 'Map.Title': 'Interactive forest survey map' }

// The raster and all vector overlays share one camera. Project the survey's
// metre grid onto the same three anchors on every frame, including resize.
function createMap({ Map }, host, data, detail, onPick, onReady, camera, planImage, flatPose) {
  const container = host.querySelector('.basemap')
  const scale = host.querySelector('.distance')
  const { size, corners } = data
  const plan = new URL(planImage, location.href)
  const map = new Map({
    container, locale, center: corners[0], zoom: 16, maxZoom: 22, minZoom: 14,
    attributionControl: false, renderWorldCopies: false, cooperativeGestures: true,
    dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
    style: {
      version: 8,
      sources: { canopy: { type: 'image', url: plan.href, coordinates: corners } },
      layers: [{ id: 'canopy', type: 'raster', source: 'canopy', paint: { 'raster-fade-duration': 0 } }],
    },
  })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  const [nw, ne, , sw] = corners
  const toGeo = ([x,y]) => nw.map((v,i) => v + ((ne[i]-v)*x + (sw[i]-v)*y) / size)
  const target = detail ? data.plot.ring.map(toGeo) : corners
  let framing = false
  function home() {
    framing = true
    camera.current = null
    fitMapToPoints(map, target, { minSpan: 0, pad: detail ? .17 : .015, padding: 12, maxZoom: 21, duration: 0 })
    framing = false
  }
  let matrix
  function draw() {
    const [a,b,c] = [nw, ne, sw].map(p => map.project(p))
    matrix = new DOMMatrix([(b.x-a.x)/size,(b.y-a.y)/size,(c.x-a.x)/size,(c.y-a.y)/size,a.x,a.y])
    host.style.setProperty('--grid-transform', matrix.toString())
    if (flatPose) {
      const centre = matrix.inverse().transformPoint({x:container.clientWidth/2,y:container.clientHeight/2})
      flatPose.current = {
        centre: [centre.x, centre.y], angle: Math.atan2(matrix.b, matrix.a),
        zoom: Math.hypot(matrix.a, matrix.b), moved: !!camera.current,
      }
    }
    const y = container.clientHeight / 2
    const bar = scaleBarFor(greatCircleMeters(map.unproject([0,y]), map.unproject([80,y])) / 80, 80)
    if (bar) {
      render(<ScaleMark bar={bar} />, scale)
    }
  }
  map.on('move', draw)
  map.on('click', event => {
    if (!matrix) return
    const {x, y} = matrix.inverse().transformPoint(event.point)
    if (x >= 0 && x < size && y >= 0 && y < size) onPick.current?.(x,y)
  })
  map.on('moveend', () => {
    if (!framing) {
      camera.current = { center: map.getCenter().toArray(), zoom: map.getZoom() }
      if (flatPose?.current) flatPose.current.moved = true
    }
  })
  map.on('load', () => {
    if (camera.current) map.jumpTo(camera.current)
    else home()
    draw()
    onReady(true)
  })
  const resize = new ResizeObserver(() => {
    const width = container.clientWidth
    const height = container.clientHeight
    if (width && height) {
      framing = true
      map.resize()
      framing = false
      if (!camera.current) home()
    }
  })
  resize.observe(container)
  return { map, home, remove: () => { resize.disconnect(); map.remove() } }
}

export function Expand({ expanded, toggle }) {
  const label = expanded ? t('Return to story', 'Retour au récit') : t('Expand view', 'Agrandir la vue')
  return <button type="button" aria-label={label} title={label} aria-pressed={expanded} onClick={toggle}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={expanded ? 'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6' : 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5'} />
    </svg>
  </button>
}

// Enlarge within the story, keeping chapter navigation available. Leaving a
// chapter restores the normal layout, as does Escape.
export function useExpanded(ref) {
  const [expanded, set] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const chapter = ref.current.closest('.chapter')
    const { top, bottom } = chapter.getBoundingClientRect()
    if (top > document.querySelector('.chapters').offsetHeight || bottom < innerHeight) {
      chapter.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    chapter.classList.add('expanded')
    const escape = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) set(false) }
    const close = () => set(false)
    const nav = document.querySelector('.chapter-links')
    nav.addEventListener('click', close)
    window.addEventListener('keydown', escape)
    return () => {
      chapter.classList.remove('expanded')
      nav.removeEventListener('click', close)
      window.removeEventListener('keydown', escape)
    }
  }, [expanded])
  return { expanded, toggle: () => set(!expanded) }
}

// The static SVG remains usable before the module loads and on non-WebGL devices.
export function SurveyMap({ data, detail = false, view = 'ground', pick, children, tools, expansion, planImage = data.plan, flatPose }) {
  const ref = useRef(null)
  const onPick = useRef(pick)
  onPick.current = pick
  const instance = useRef(null)
  const [ready, setReady] = useState(false)
  const localExpansion = useExpanded(ref)
  const expand = expansion || localExpansion
  const camera = useRef(data.reading[view + 'Camera'] ?? null)
  useEffect(() => {
    const host = ref.current
    let near = false
    data.cameras[view] = camera
    function dispose() {
      instance.current?.remove()
      instance.current = null
      setReady(false)
    }
    if (!data.corners || !window.WebGL2RenderingContext) return
    const observer = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting
      if (!near) return dispose()
      loadMap().then(lib => {
        if (near && !instance.current) instance.current = createMap(lib, host, data, detail, onPick, setReady, camera, planImage, flatPose)
      }).catch(() => observer.disconnect())
    }, { rootMargin: '40% 0px' })
    observer.observe(host)
    return () => {
      near = false
      observer.disconnect()
      dispose()
    }
  }, [data, detail, planImage])
  useEffect(() => {
    const map = instance.current?.map
    if (!map) return
    if (expand.expanded) map.cooperativeGestures.disable()
    else map.cooperativeGestures.enable()
  }, [expand.expanded, ready])
  return <div ref={ref} style={{ '--grid-size': data.size + 'px' }} class={'survey-map' + (ready ? ' mapped' : '')}>
    <div class="map-frame">
      <div class="basemap" />
      <div class="map-tools">
        <Expand {...expand} />
        {ready && <>
          <button aria-label={t('Zoom in','Zoom avant')} onClick={() => instance.current.map.zoomIn({ duration: 0 })}>+</button>
          <button aria-label={t('Zoom out','Zoom arrière')} onClick={() => instance.current.map.zoomOut({ duration: 0 })}>−</button>
          <button aria-label={t('Reset view','Recentrer')} onClick={() => instance.current.home()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><path d="M12 2v6m0 8v6M2 12h6m8 0h6" /></svg>
          </button>
        </>}
      </div>
      {tools}
      <span class="distance" aria-hidden="true" />
      {children(ready)}
    </div>
  </div>
}

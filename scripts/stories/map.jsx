import { render } from 'preact'
import { Maximize, Minimize, Plus, Minus, RotateCcw } from 'lucide-react'
import { MapToolbarButton } from '@pgmaps/geo-toolkit/ui/map-panels'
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
function createMap({ Map }, host, data, detail, onPick, onReady, camera, planImage, onMoved) {
  const container = host.querySelector('.basemap')
  const scale = host.querySelector('.distance')
  const legend = host.querySelector('.survey-legend')
  const { size, corners } = data
  const map = new Map({
    container, locale, center: corners[0], zoom: 16, maxZoom: 22, minZoom: 14,
    attributionControl: false, renderWorldCopies: false, cooperativeGestures: true,
    dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
    bearingSnap: 0,
    style: detail ? { version: 8, sources: {}, layers: [] } : {
      version: 8,
      sources: { canopy: { type: 'image', url: new URL(planImage, location.href).href, coordinates: corners } },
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
    onMoved(false)
    // Keep the whole survey above the overlay at its default zoom.
    if (legend) map.setPadding({bottom: Math.min(legend.offsetHeight + 10, container.clientHeight / 3)})
    fitMapToPoints(map, target, { minSpan: 0, pad: detail ? .17 : .015, padding: 12, maxZoom: 21, duration: 0 })
    // Keep the survey axes horizontal, including after a reset or resize.
    const a = map.project(nw), b = map.project(ne)
    map.setBearing(map.getBearing() + Math.atan2(b.y-a.y, b.x-a.x) * 180 / Math.PI)
    framing = false
  }
  let matrix
  function draw() {
    const [a,b,c] = [nw, ne, sw].map(p => map.project(p))
    matrix = new DOMMatrix([(b.x-a.x)/size,(b.y-a.y)/size,(c.x-a.x)/size,(c.y-a.y)/size,a.x,a.y])
    host.style.setProperty('--grid-transform', matrix.toString())
    const y = container.clientHeight / 2
    const available = legend ? Math.min(80, Math.max(32, legend.offsetLeft - 36)) : 80
    const bar = scaleBarFor(greatCircleMeters(map.unproject([0,y]), map.unproject([80,y])) / 80, available)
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
      onMoved(true)
      camera.current = { center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing() }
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
  if (legend) resize.observe(legend)
  return { map, home, remove: () => { resize.disconnect(); map.remove() } }
}

export function MapTools({ expand, zoom, reset }) {
  const { expanded, toggle } = expand
  const screen = expanded ? t('Return to story', 'Retour au récit') : t('Expand view', 'Agrandir la vue')
  const zoomIn = t('Zoom in','Zoom avant')
  const zoomOut = t('Zoom out','Zoom arrière')
  const home = t('Reset view','Recentrer')
  return <div class="map-tools" role="group" aria-label={t('Map controls','Commandes de la carte')}>
    <MapToolbarButton aria-label={screen} title={screen} aria-pressed={expanded} onClick={toggle}>
      {expanded ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
    </MapToolbarButton>
    {zoom && <>
      <MapToolbarButton aria-label={zoomIn} title={zoomIn} onClick={()=>zoom(1)}><Plus aria-hidden="true" /></MapToolbarButton>
      <MapToolbarButton aria-label={zoomOut} title={zoomOut} onClick={()=>zoom(-1)}><Minus aria-hidden="true" /></MapToolbarButton>
      {reset && <MapToolbarButton aria-label={home} title={home} onClick={event=>{
        // Keep keyboard focus in the toolbar as the reset button disappears.
        if (event.detail===0) event.currentTarget.previousElementSibling.focus({preventScroll:true})
        reset()
      }}><RotateCcw aria-hidden="true" /></MapToolbarButton>}
    </>}
  </div>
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
export function SurveyMap({ data, detail = false, view = 'ground', pick, children, legend, expansion, planImage = data.plan }) {
  const ref = useRef(null)
  const onPick = useRef(pick)
  onPick.current = pick
  const instance = useRef(null)
  const [ready, setReady] = useState(false)
  const [moved, setMoved] = useState(false)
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
        if (near && !instance.current) instance.current = createMap(lib, host, data, detail, onPick, setReady, camera, planImage, setMoved)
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
      <MapTools expand={expand}
        zoom={ready && (delta => {
          const map = instance.current.map
          map.zoomTo(map.getZoom()+delta, {duration: 0})
        })}
        reset={moved && (() => instance.current.home())}
      />
      {legend}
      <span class="keyboard-map" aria-hidden="true">{t('Arrow keys to pan','Flèches pour déplacer la carte')}</span>
      {detail && <span class="keyboard-peaks" aria-hidden="true">{t('Arrow keys for treetops','Flèches pour parcourir les cimes')}</span>}
      <span class="distance" aria-hidden="true" />
      {children(ready)}
    </div>
  </div>
}

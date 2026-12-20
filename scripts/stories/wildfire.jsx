import { palette } from './fire-scan.mjs'
import sample from './wildfire-summary.json'
import { useEffect, useRef, useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { Bars, Compare, loadScene } from './compare'
import { MapTools, useExpanded } from './map'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => (fr ? french : en)
const label = t('LiDAR heights before and after a wildfire', 'Hauteurs LiDAR avant et après un feu de forêt')
const options = {
  raw: t('Raw points', 'Points bruts'),
  contours: t('5 m contours', 'Courbes de 5 m'),
}

// This comparison uses an independent survey. Keep it outside the inventory
// camera, selection and totals, loading the two point clouds only when near.
export function Wildfire({ data, chart, Legend }) {
  const root = useRef(null)
  const host = useRef(null)
  const expand = useExpanded(root)
  const [viewer, setViewer] = useState(null)
  const [moved, setMoved] = useState(false)
  const [position, slide] = useState(50)
  const [layers, setLayers] = useState(data.reading.fireLayers ?? { raw: false, contours: false })
  useEffect(() => {
    if (!window.WebGL2RenderingContext) return
    const task = new AbortController()
    const fail = () => {
      if (task.signal.aborted) return
      task.abort()
      setViewer(null)
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        loadScene(data.root)
          .then((lib) => {
            task.signal.throwIfAborted()
            return lib.createWildfire(host.current, data.root, label, fail, task.signal, setMoved)
          })
          .then((scene) => {
            if (!task.signal.aborted) setViewer(scene)
          })
          .catch(fail)
      },
      { rootMargin: '40% 0px' },
    )
    observer.observe(root.current)
    return () => {
      observer.disconnect()
      task.abort()
    }
  }, [data])
  useEffect(() => {
    data.reading.fireLayers = layers
    viewer?.compare(position, layers, expand.expanded)
  }, [viewer, position, layers, expand.expanded, data])
  return (
    <>
      {createPortal(
        <Bars
          rows={Object.entries(sample.detail).map(([year, { tall }]) => ({
            label: 'LiDAR ' + year,
            amount: tall,
            display: tall + ' m²',
          }))}
          caption={t('Area with returns at least 10 m high', 'Surface avec des retours à 10 m ou plus')}
        />,
        chart,
      )}
      <div class={'relief wildfire' + (viewer ? ' live-3d' : '')} ref={root}>
        <div class="forest-scene" ref={host} />
        <Compare
          left={
            <img
              src={data.root + 'fire-heights-2018.webp'}
              alt={t('LiDAR heights before the fire', 'Hauteurs LiDAR avant le feu')}
            />
          }
          right={
            <img
              src={data.root + 'fire-heights-2021.webp'}
              alt={t('LiDAR heights after the fire', 'Hauteurs LiDAR après le feu')}
            />
          }
          leftLabel={t('July 2018', 'Juillet 2018')}
          rightLabel={t('November 2021', 'Novembre 2021')}
          onPositionChange={slide}
        />
        {viewer && (
          <div class="fire-layers" role="group" aria-label={t('Map layers', 'Couches de la carte')}>
            {Object.entries(options).map(([key, name]) => (
              <button
                key={key}
                class={key === 'contours' ? 'terrain-toggle' : undefined}
                aria-pressed={layers[key]}
                onClick={() => setLayers({ ...layers, [key]: !layers[key] })}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <Legend title={t('Height', 'Hauteur')} unit="m" colors={palette} ticks={['0', '10', '20', '30+']} />
        <MapTools expand={expand} zoom={viewer?.zoom} reset={moved && viewer?.reset} />
      </div>
    </>
  )
}

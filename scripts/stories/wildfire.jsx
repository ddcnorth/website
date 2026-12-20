import sample from './wildfire-summary.json'
import { useEffect, useRef, useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { Bars, Compare, loadScene } from './compare'
import { MapTools, useExpanded } from './map'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => (fr ? french : en)
const label = t('Laser surveys before and after a wildfire', 'Relevés laser avant et après un feu de forêt')
const percent = new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

// This comparison uses an independent survey. Keep it outside the inventory
// camera, selection and totals, loading the two point clouds only when near.
export function Wildfire({ data, chart }) {
  const root = useRef(null)
  const host = useRef(null)
  const expand = useExpanded(root)
  const [viewer, setViewer] = useState(null)
  const [moved, setMoved] = useState(false)
  const [position, slide] = useState(50)
  const [lines, setLines] = useState(data.reading.fireContours ?? false)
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
    data.reading.fireContours = lines
    viewer?.compare(position, lines, expand.expanded)
  }, [viewer, position, lines, expand.expanded, data])
  const date = (year, photo) =>
    viewer ? 'LiDAR ' + year + (lines ? '' : ' · Photo ' + photo) : 'Photo ' + photo
  return (
    <>
      {createPortal(
        <Bars
          rows={[sample.before, sample.after].map((count, i) => ({
            label: 'LiDAR ' + (i ? 2021 : 2018),
            amount: count,
            display: percent.format(count / sample.paired),
          }))}
          caption={t(
            'Area with returns at least 10 m high',
            'Part de la surface avec des retours à 10 m ou plus',
          )}
        />,
        chart,
      )}
      <div class={'relief wildfire' + (viewer ? ' live-3d' : '')} ref={root}>
        <div class="forest-scene" ref={host} />
        <Compare
          left={
            <img
              src={data.root + 'wildfire-2018.webp'}
              alt={t('Forest before the fire', 'Forêt avant le feu')}
            />
          }
          right={
            <img
              src={data.root + 'wildfire-2021.webp'}
              alt={t('Forest after the fire', 'Forêt après le feu')}
            />
          }
          leftLabel={date(2018, 2018)}
          rightLabel={date(2021, 2022)}
          onPositionChange={slide}
        />
        {viewer && (
          <button class="terrain-toggle" aria-pressed={lines} onClick={() => setLines(!lines)}>
            {t('5 m contours', 'Courbes de 5 m')}
          </button>
        )}
        <MapTools expand={expand} zoom={viewer?.zoom} reset={moved && viewer?.reset} />
      </div>
    </>
  )
}

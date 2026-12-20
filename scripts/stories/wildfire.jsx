import { palette, landscapeColors } from './fire-scan.mjs'
import sample from './wildfire-summary.json'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { usePanelZoom, useScene } from './use-scene'
import { Bars, Compare } from './compare'
import { MapTools, useExpanded } from './map'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => (fr ? french : en)
const label = t('LiDAR heights before and after a wildfire', 'Hauteurs LiDAR avant et après un feu de forêt')
const compact = matchMedia('(max-width: 800px), (max-height: 660px)')
const share = new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { style: 'percent', maximumFractionDigits: 1 })

// This comparison uses an independent survey. Keep its measurements outside
// the inventory totals, with each chart beside the text about that area.
export function Wildfire({ data, chart, overview, Legend }) {
  const root = useRef(null)
  const host = useRef(null)
  const expand = useExpanded(root)
  const { viewer, moved } = useScene('createWildfire', root, host, data, label)
  const stage = usePanelZoom(root, viewer, expand.expanded, data, 'wildfireProgress')
  const [contours, setContours] = useState(data.reading.fireContours ?? false)
  useLayoutEffect(() => {
    data.reading.fireContours = contours
    viewer?.contours(contours)
  }, [viewer, contours, data])
  const detail = stage >= 0.5
  const interactive = stage === 0 || stage === 1
  const image = detail ? 'fire-heights-' : 'fire-landscape-'
  const flight = (year, alt) => (
    <>
      {year === 2021 && <canvas class="second-flight" aria-hidden="true" />}
      <canvas class="context-flight" hidden aria-hidden="true" />
      {!viewer && <img src={data.root + image + year + '.webp'} alt={alt} />}
    </>
  )
  return (
    <>
      {createPortal(
        <Bars
          rows={[sample.before, sample.after].map((count, i) => ({
            label: 'LiDAR ' + (i ? 2021 : 2018),
            amount: count,
            display: share.format(count / sample.paired),
          }))}
          caption={t('Returns at 10 m or more · 4 ha', 'Retours à 10 m ou plus · 4 ha')}
        />,
        overview,
      )}
      {createPortal(
        <Bars
          rows={Object.entries(sample.detail).map(([year, { tall }]) => ({
            label: 'LiDAR ' + year,
            amount: tall,
            display: tall + ' m²',
          }))}
          caption={t('Returns at 10 m or more · 20 m plot', 'Retours à 10 m ou plus · carré de 20 m')}
        />,
        chart,
      )}
      <div
        class={'relief wildfire guided' + (viewer ? ' live-3d' : '')}
        ref={root}
        data-stage={stage === 0 ? 'landscape' : stage === 1 ? 'plot' : 'zoom'}
      >
        <div class="forest-scene" ref={host}>
          <svg aria-hidden="true" class="gap-map">
            <polygon class="gap-boundary" fill="none" stroke="white" stroke-width="2" />
          </svg>
        </div>
        <Compare
          left={flight(2018, t('LiDAR heights before the fire', 'Hauteurs LiDAR avant le feu'))}
          right={flight(2021, t('LiDAR heights after the fire', 'Hauteurs LiDAR après le feu'))}
          leftLabel={t('July 2018', 'Juillet 2018')}
          rightLabel={t('November 2021', 'Novembre 2021')}
        />
        {viewer && (
          <button class="terrain-toggle" aria-pressed={contours} onClick={() => setContours(!contours)}>
            {t('5 m contours', 'Courbes 5 m')}
          </button>
        )}
        <Legend
          defaultCollapsed={compact.matches}
          title={t('Height', 'Hauteur')}
          unit="m"
          colors={detail ? palette : landscapeColors}
          ticks={['0', '10', '20', '30+']}
        />
        <MapTools
          expand={expand}
          zoom={interactive && viewer?.zoom}
          reset={interactive && moved && viewer?.reset}
        />
      </div>
    </>
  )
}

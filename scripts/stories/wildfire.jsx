import { palette, landscapeColors } from './fire-scan.mjs'
import sample from './wildfire-summary.json'
import { useEffect, useRef, useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { useScene } from './use-scene'
import { Bars, Compare } from './compare'
import { MapTools, useExpanded } from './map'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => (fr ? french : en)
const label = t('LiDAR heights before and after a wildfire', 'Hauteurs LiDAR avant et après un feu de forêt')
// This comparison uses an independent survey. Keep it outside the inventory
// camera, selection and totals, loading the two point clouds only when near.
export function Wildfire({ data, chart, Legend }) {
  const root = useRef(null)
  const host = useRef(null)
  const expand = useExpanded(root)
  const { viewer, moved } = useScene('createWildfire', root, host, data, label)
  const [layers, setLayers] = useState(data.reading.fireLayers ?? { detail: false, contours: false })
  useEffect(() => {
    data.reading.fireLayers = layers
    viewer?.compare(layers, expand.expanded)
  }, [viewer, layers, expand.expanded, data])
  const { detail, contours } = layers
  const image = detail ? 'fire-heights-' : 'fire-landscape-'
  const share = new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { style: 'percent', maximumFractionDigits: 1 })
  return (
    <>
      {createPortal(
        <Bars
          rows={
            !detail
              ? [sample.before, sample.after].map((count, i) => ({
                  label: 'LiDAR ' + (i ? 2021 : 2018),
                  amount: count,
                  display: share.format(count / sample.paired),
                }))
              : Object.entries(sample.detail).map(([year, { tall }]) => ({
                  label: 'LiDAR ' + year,
                  amount: tall,
                  display: tall + ' m²',
                }))
          }
          caption={
            detail
              ? t('Returns at 10 m or more · 20 m plot', 'Retours à 10 m ou plus · carré de 20 m')
              : t('Returns at 10 m or more · 4 ha', 'Retours à 10 m ou plus · 4 ha')
          }
        />,
        chart,
      )}
      <div class={'relief wildfire' + (viewer ? ' live-3d' : '')} ref={root}>
        <div class="forest-scene" ref={host}>
          <svg aria-hidden="true" class="gap-map" hidden={detail}>
            <polygon class="gap-boundary" fill="none" stroke="white" stroke-width="2" />
          </svg>
        </div>
        <Compare
          left={
            <img
              src={data.root + image + '2018.webp'}
              alt={t('LiDAR heights before the fire', 'Hauteurs LiDAR avant le feu')}
            />
          }
          right={
            <>
              <canvas class="second-flight" aria-hidden="true" />
              <img
                src={data.root + image + '2021.webp'}
                alt={t('LiDAR heights after the fire', 'Hauteurs LiDAR après le feu')}
              />
            </>
          }
          leftLabel={t('July 2018', 'Juillet 2018')}
          rightLabel={t('November 2021', 'Novembre 2021')}
        />
        <div class="scene-options" role="group" aria-label={t('Survey area', 'Zone du relevé')}>
          <button aria-pressed={!detail} onClick={() => setLayers({ ...layers, detail: false })}>
            {t('Landscape', 'Paysage')}
          </button>
          <button aria-pressed={detail} onClick={() => setLayers({ ...layers, detail: true })}>
            {t('20 m plot', 'Carré de 20 m')}
          </button>
          {viewer && (
            <button
              class="terrain-toggle"
              aria-pressed={contours}
              onClick={() => setLayers({ ...layers, contours: !contours })}
            >
              {t('5 m contours', 'Courbes 5 m')}
            </button>
          )}
        </div>
        <Legend
          title={t('Height', 'Hauteur')}
          unit="m"
          colors={detail ? palette : landscapeColors}
          ticks={['0', '10', '20', '30+']}
        />
        <MapTools expand={expand} zoom={viewer?.zoom} reset={moved && viewer?.reset} />
      </div>
    </>
  )
}

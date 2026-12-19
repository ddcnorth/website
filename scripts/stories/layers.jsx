import { useState, useEffect } from 'preact/hooks'
import { surfaces, examples, level, projectSample, stackWidth, stackSpacing } from './surface-grid.mjs'

const fr = document.documentElement.lang === 'fr'
const t = (en, french) => (fr ? french : en)
export const names = {
  surface: t('Surface elevation', 'Altitude de la surface'),
  height: t('Canopy height', 'Hauteur de la canopée'),
  ground: t('Ground elevation', 'Altitude du sol'),
}
const metres = new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// Locate the example on the static render using the same metre projection.
function marker(name, point, value, n) {
  const x = point[0] + 0.5 - n / 2,
    z = point[1] + 0.5 - n / 2
  const [u, v] = projectSample(x, level(name, value / 100), z)
  return { left: 50 + (100 * u) / stackWidth + '%', top: 50 + (100 * v) / stackSpacing + '%' }
}

export function Layers({ data, viewer, host, open, point, select, replay, pending }) {
  const index = examples.findIndex(([x, y]) => point[0] === x && point[1] === y)
  const [result, update] = useState(null)
  useEffect(() => {
    if (viewer?.mark) {
      update({ point, values: viewer.mark(point) })
      return
    }
    if (index >= 0 || pending) return
    // A map tap may come from the static renderer or a restored reading.
    // Fetch just the two survey arrays, without loading the 3D module.
    const abort = new AbortController()
    const i = point[1] * data.size + point[0]
    async function cm(name) {
      const response = await fetch(data.root + name + '.bin', { signal: abort.signal })
      if (!response.ok) throw new Error(name)
      return new DataView(await response.arrayBuffer()).getUint16(i * 2, true)
    }
    Promise.all([cm('terrain'), cm('height')])
      .then(([base, height]) => {
        const ground = base + 90000
        if (!abort.signal.aborted) update({ point, values: { ground, height, surface: ground + height } })
      })
      .catch(() => {
        if (!abort.signal.aborted) update({ point, error: true })
      })
    return () => abort.abort()
  }, [viewer, point, index, data, pending])
  const values = index >= 0 ? data.samples[index] : result?.point === point ? result.values : null
  const sample = point
  const reading = (name) => (values ? metres.format(values[name] / 100) + ' m' : '—')
  return (
    <>
      <div class="surface-stage">
        <div class="surface-labels" aria-live="polite" aria-atomic="true">
          {surfaces.map((name) => (
            <button key={name} onClick={() => open(name)} title={t('Open map', 'Ouvrir la carte')}>
              <span>
                {names[name]} <span aria-hidden="true">↗</span>
              </span>
              <strong>{reading(name)}</strong>
            </button>
          ))}
        </div>
        <div ref={host} class="surface-canvas">
          {surfaces.map((name) => (
            <i class="sample-marker" key={name} hidden aria-hidden="true" />
          ))}
          {!viewer && (
            <div class="surface-images">
              {surfaces.map((name) => (
                <div key={name}>
                  <img src={data.root + name + '-layer.webp'} alt={names[name]} />
                  {values && (
                    <i
                      class="sample-marker"
                      aria-hidden="true"
                      style={marker(name, sample, values[name], data.size)}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div class="art-bar sample-actions">
        <span>
          {!values && result?.error
            ? t('Point unavailable', 'Point indisponible')
            : viewer
              ? t('Pick a point on any layer', 'Choisir un point sur une couche')
              : t('Same point on each layer', 'Même point sur chaque couche')}
        </span>
        <button onClick={() => select(examples[(index + 1) % examples.length])}>
          {t('Next point', 'Point suivant')}
        </button>
        {replay}
      </div>
    </>
  )
}

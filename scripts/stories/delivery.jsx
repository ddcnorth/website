import { tonnes } from './decision-model.mjs'

const fr = document.documentElement.lang === 'fr'
export function Receiver({ site, day, position }) {
  const north = site.id === 'north'
  const values = site.pounds[day]
  const name = fr ? (north ? 'Centre nord' : 'Centre sud') : north ? 'North centre' : 'South centre'
  const mass = tonnes(values).toLocaleString(fr ? 'fr-CA' : 'en-CA', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })
  return (
    <div class={'receipt-pin ' + site.id} style={position}>
      <span>
        {name}
        <strong>{mass} t</strong>
        {values.length} {fr ? 'livraisons' : 'loads'}
      </span>
    </div>
  )
}

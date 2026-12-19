import { render } from 'preact'
import { createSceneStoryState, reduceSceneStory } from './vendor/sceneController'
import { MapSwipe } from './vendor/map-swipe'
import { enhanceSurvey } from './survey-panels'

const article = document.querySelector('.story')
// Without dialog support the same credits remain available in a closed disclosure.
const dialog = article.querySelector('#story-info')
if (dialog.showModal) {
  const open = article.querySelector('.info-open')
  const fallback = article.querySelector('.info-fallback')
  dialog.append(fallback.querySelector('.info-body'))
  fallback.remove()
  open.hidden = false
  open.addEventListener('click', () => dialog.showModal())
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close()
  })
}

const chapters = [...article.querySelectorAll('.chapter')]
const links = [...article.querySelectorAll('.chapters a')]
const scenes = chapters.map(chapter => ({ visibleLayerIds: chapter.dataset.layers.split(' ').filter(Boolean) }))
let state = createSceneStoryState(scenes)

// Keep the whole article in reading order. Scrolling and ordinary fragment links
// drive the same GeoToolkit scene state, without trapping scroll or keyboard focus.
function follow() {
  const boundary = Math.max(90, innerHeight * .4)
  let index = 0
  while (index + 1 < chapters.length && chapters[index + 1].getBoundingClientRect().top <= boundary) index++
  if (index === state.activeSceneIndex && links[index].hasAttribute('aria-current')) return
  links[state.activeSceneIndex].removeAttribute('aria-current')
  state = reduceSceneStory(state, { type: 'scene', index }, scenes)
  const current = links[state.activeSceneIndex]
  current.setAttribute('aria-current', 'location')
  const bar = current.parentElement
  if (bar.scrollWidth > bar.clientWidth) {
    bar.scrollLeft = current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2
  }
}
follow()
addEventListener('scroll', follow, { passive: true })
addEventListener('resize', follow)

const fr = document.documentElement.lang === 'fr'
for (const figure of article.querySelectorAll('[data-compare]')) {
  const { left, right, compare } = figure.dataset
  const image = figure.querySelector('img')
  const host = document.createElement('div')
  render(<>
    <div class="reveal">
      <MapSwipe left={<img src={image.src} alt={image.alt} />} right={<img src={compare} alt={right} />}
        leftLabel={left} rightLabel={right} />
    </div>
    <div class="art-bar"><strong>{left}</strong><span>{fr ? 'Faire glisser' : 'Drag to compare'}</span><strong>{right}</strong></div>
  </>, host)
  if (fr) host.querySelector('[role=slider]').setAttribute('aria-label', 'Comparer les vues')
  figure.replaceChildren(host)
}

if (article.querySelector('[data-panel]')) {
  enhanceSurvey(article, scenes).catch(() => {
    // The article and static maps are complete even if the data request fails.
  })
}

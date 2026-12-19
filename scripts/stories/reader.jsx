import { render } from 'preact'
import { createSceneStoryState, reduceSceneStory } from './vendor/sceneController'
import { Relief } from './compare'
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
const languageLink = article.querySelector('.chapter-language')
const nav = article.querySelector('.chapters')
new ResizeObserver(() => {
  article.style.setProperty('--story-bar', nav.offsetHeight + 'px')
}).observe(nav)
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
  languageLink.hash = current.hash
  const bar = current.parentElement
  if (bar.scrollWidth > bar.clientWidth) {
    bar.scrollLeft = current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2
  }
}
follow()
addEventListener('scroll', follow, { passive: true })
addEventListener('resize', follow)

const reliefs = []
for (const figure of article.querySelectorAll('[data-compare]')) {
  const image = figure.querySelector('img')
  const host = document.createElement('div')
  const draw = data => render(<Relief image={image} data={data} {...figure.dataset} />, host)
  reliefs.push(draw)
  draw()
  figure.replaceChildren(host)
}

if (article.querySelector('[data-panel]')) {
  enhanceSurvey(article, scenes).then(data => {
    if (data) reliefs.forEach(draw => draw(data))
  }).catch(() => {
    // The article and static maps are complete even if the data request fails.
  })
}

import { render } from 'preact'
import { createSceneStoryState, reduceSceneStory } from '@pgmaps/geo-toolkit/stories/sceneController'
import { Relief } from './compare'
import { enhanceDecisions } from './decision-panels'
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
// Preserve old bookmarks to the closing chapter of this story.
if (location.hash === '#carbon' && !document.getElementById('carbon') && article.querySelector('#timber [data-panel="timber"]')) {
  history.replaceState(history.state, '', '#timber')
}
// Chart insertion and web fonts can move the initial fragment by a full
// paragraph on small screens. Ground manages its own three scroll positions.
const linkedPanel = chapters.find(c => '#' + c.id === location.hash && c.querySelector('[data-panel]'))
const languageLinks = [...document.querySelectorAll('.chapter-language, .language-options a')]
const projectLink = article.querySelector('.chapter-project')
const project = projectLink && new URL(projectLink.href)
const reading = {}
try {
  const saved = JSON.parse(sessionStorage.getItem('ddc-reading'))
  sessionStorage.removeItem('ddc-reading')
  if (saved?.path === location.pathname && saved.hash === location.hash) Object.assign(reading, saved.reading)
} catch { /* Reading links still work without storage. */ }
const cameras = {}
for (const link of languageLinks) link.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  for (const [key, camera] of Object.entries(cameras)) reading[key + 'Camera'] = camera.current
  try {
    sessionStorage.setItem('ddc-reading', JSON.stringify({path:link.pathname, hash:link.hash, reading}))
  } catch { /* Use the chapter URL alone. */ }
})
const nav = article.querySelector('.chapters')
new ResizeObserver(() => {
  article.style.setProperty('--story-bar', nav.offsetHeight + 'px')
}).observe(nav)
const links = [...article.querySelectorAll('.chapter-links a')]
const scenes = chapters.map(chapter => ({ visibleLayerIds: chapter.dataset.layers.split(' ').filter(Boolean) }))
let state = createSceneStoryState(scenes)

// Keep the whole article in reading order. Scrolling and ordinary fragment links
// drive the same GeoToolkit scene state, without trapping scroll or keyboard focus.
function follow() {
  const boundary = Math.max(90, innerHeight * .4)
  let index = 0
  while (index + 1 < chapters.length && chapters[index + 1].getBoundingClientRect().top <= boundary) index++
  if (index === state.activeSceneIndex && links[index].hasAttribute('aria-current') && languageLinks.every(link => link.hash === links[index].hash)) return
  links[state.activeSceneIndex].removeAttribute('aria-current')
  state = reduceSceneStory(state, { type: 'scene', index }, scenes)
  const current = links[state.activeSceneIndex]
  current.setAttribute('aria-current', 'location')
  for (const link of languageLinks) link.hash = current.hash
  if (project) {
    project.searchParams.set('scene', current.hash.slice(1))
    projectLink.href = project.href
  }
  if (chapters[0].getBoundingClientRect().top <= boundary && location.hash !== current.hash) {
    history.replaceState(history.state, '', current.hash)
  }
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
  const steps = !!figure.closest('.chapter').querySelector('.story-beat')
  const draw = data => render(<Relief steps={steps} image={image} data={data} {...figure.dataset} />, host)
  reliefs.push(draw)
  draw()
  figure.replaceChildren(host)
}

if (article.querySelector('[data-panel]')) {
  const panel = linkedPanel?.querySelector('[data-panel]')?.dataset.panel
  const restoreDetail = panel && reading[panel + 'Progress'] >= .5
  const enhance = article.dataset.reader === 'decisions' ? enhanceDecisions : enhanceSurvey
  const enhanced = enhance(article, reading, cameras).then(data => {
    if (data) reliefs.forEach(draw => draw(data))
  }).catch(() => {
    // The article and static maps are complete even if the data request fails.
  })
  if (linkedPanel && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
    // Respect any navigation or reading gesture while the survey loads.
    const pending = new AbortController()
    for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown', 'hashchange']) {
      addEventListener(event, () => pending.abort(), { signal: pending.signal, passive: true })
    }
    const loaded = document.readyState === 'complete' ? null :
      new Promise(resolve => addEventListener('load', resolve, { once: true }))
    Promise.all([loaded, enhanced, document.fonts.ready]).then(() => requestAnimationFrame(() => {
      if (pending.signal.aborted) return
      pending.abort()
      linkedPanel.scrollIntoView({ block: restoreDetail ? 'end' : 'start', behavior: 'instant' })
      follow()
    }))
  }
}

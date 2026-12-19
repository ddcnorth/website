// The chapter is one reversible camera path. Leave reading room at each stop
// so a small scroll while using the swipe or sampling a point keeps it still.
export function ease(t) {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

export function progressAt(y, [start, middle, end]) {
  if (y < middle) return ease(((y - start) / (middle - start) - 0.08) / 0.68)
  return 1 + ease(((y - middle) / (end - middle) - 0.22) / 0.6)
}

// The first part of the path dissolves the map into the forest. The grids
// start separating once the comparison has revealed the entire ground.
export const mapEnd = 0.22
export const liftStart = 1.2
export function viewAt(value) {
  return value <= mapEnd ? 'map' : value <= liftStart ? 'forest' : 'layers'
}

// Measure the sticky interval, including the reading space below a phone map.
// Buttons go to the same locations as normal scrolling. No wheel interception.
export function followGround(root, update) {
  const chapter = root.closest('.chapter')
  const nav = document.querySelector('.chapters')
  const copy = chapter.querySelector('.chapter-copy')
  const middle = copy.querySelector('.story-beat')
  function stops() {
    const bounds = chapter.getBoundingClientRect()
    const top = nav.offsetHeight
    const start = window.scrollY + bounds.top - top
    const length = Math.max(1, bounds.height - (innerHeight - top))
    const below = copy.getBoundingClientRect().top - bounds.top
    const text = middle.getBoundingClientRect()
    const centre = text.top - bounds.top + text.height / 2 - (innerHeight - top + below) / 2
    return [start, start + Math.max(length * 0.3, Math.min(length * 0.7, centre)), start + length]
  }
  let last
  function follow() {
    const value = progressAt(scrollY, stops())
    if (value === last) return
    last = value
    update(value)
  }
  const resize = new ResizeObserver(follow)
  for (const el of [nav, chapter, copy]) resize.observe(el)
  window.addEventListener('scroll', follow, { passive: true })
  window.addEventListener('resize', follow)
  return {
    follow,
    go(index, behavior = 'smooth') {
      window.scrollTo({ top: stops()[index], behavior })
      if (behavior === 'instant') follow()
    },
    dispose() {
      resize.disconnect()
      window.removeEventListener('resize', follow)
      window.removeEventListener('scroll', follow)
    },
  }
}

export function ease(t) {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

// The plan and the trees use the same terrain and orthographic camera.
export const mapEnd = 0.22
export const liftStart = 1.2
export function viewAt(value) {
  return value <= mapEnd ? 'map' : value <= liftStart ? 'forest' : 'layers'
}

// Measure the sticky interval, including the reading space below a phone map.
// Buttons go to the same locations as normal scrolling. No wheel interception.
export function groundTrack(root, update) {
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
  return {
    measure: stops,
    observe: [nav, chapter, copy, middle],
    transitions: [
      [0.08, 0.76],
      [0.22, 0.82],
    ],
    update,
  }
}

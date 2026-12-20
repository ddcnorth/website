export function ease(t) {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

// The plan and the trees use the same terrain and orthographic camera.
export const mapEnd = 0.22
const liftStart = 1.25
export function viewAt(value) {
  return value <= mapEnd ? 'map' : value <= liftStart ? 'forest' : 'layers'
}

// The toolkit has already eased the camera from 1 (comparison) to 2 (layers).
// Build relief where the trees stand, then give the three surfaces room.
export function layerTransition(value) {
  const t = Math.max(0, Math.min(1, value - 1))
  const canopy = ease(t / (liftStart - 1))
  // Keep the treetops registered with the crowns while both are visible.
  const spread = Math.max(0, (t - 0.13) / 0.87)
  return {
    comparison: 1 - canopy,
    canopy,
    height: ease((t - 0.25) / 0.22),
    separation: spread * spread * (2 - spread),
    labels: ease((t - 0.72) / 0.24),
  }
}

// Measure the sticky interval, including the reading space below a phone map.
// Layer links and map taps go to the same positions as normal scrolling.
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
      [0.04, 0.94],
    ],
    update,
  }
}

// Keep the locator, plot renderer and project layers on the same two cells.
export function timberPlots({ cells, trees }) {
  return ['H024', 'H066'].map((id) => {
    const cell = cells.find((c) => c.id === id)
    const peaks = trees.flatMap((tree, i) => (tree.cell === id ? [i] : []))
    const corners = cell.ring.slice(1)
    const mean = (axis) => corners.reduce((sum, p) => sum + p[axis], 0) / corners.length
    return {
      id,
      ring: cell.ring,
      x: mean(0),
      z: mean(1),
      peaks,
      volume: cell.net * cell.ha,
      height: peaks.reduce((sum, i) => sum + trees[i].height, 0) / peaks.length,
    }
  })
}

// The map is sticky below the same chapter bar on phones and desktops.
// Hold both endpoints while the corresponding paragraph is being read.
export function timberTrack(root, update) {
  const chapter = root.closest('.chapter')
  const copy = chapter.querySelector('.chapter-copy')
  const nav = document.querySelector('.chapters')
  return {
    observe: [chapter, copy, nav],
    measure() {
      const rect = chapter.getBoundingClientRect()
      const start = scrollY + rect.top - nav.offsetHeight
      return [start, start + Math.max(1, rect.height - innerHeight + nav.offsetHeight)]
    },
    transitions: [[0.1, 0.8]],
    update,
  }
}

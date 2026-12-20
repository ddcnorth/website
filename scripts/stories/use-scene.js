import { bindStoryScroll } from '@pgmaps/geo-toolkit/stories/scrollTrack'
import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { loadScene } from './compare'

export function useScene(name, root, host, data, label) {
  const [viewer, setViewer] = useState(null)
  const [moved, setMoved] = useState(false)
  useEffect(() => {
    if (!window.WebGL2RenderingContext) return
    const task = new AbortController()
    const fail = () => {
      if (task.signal.aborted) return
      task.abort()
      setViewer(null)
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        loadScene(data.root)
          .then((lib) => {
            task.signal.throwIfAborted()
            return lib[name](host.current, data.root, label, fail, task.signal, setMoved, data)
          })
          .then((scene) => {
            if (!task.signal.aborted) setViewer(scene)
          })
          .catch(fail)
      },
      // The previous chapter may still be behind the sticky bar on direct
      // links. Skip its point clouds and preload the next scene on descent.
      { rootMargin: '-64px 0px 100px 0px' },
    )
    observer.observe(root.current)
    return () => {
      observer.disconnect()
      task.abort()
    }
  }, [data, name, label])
  return { viewer, moved }
}

// The map is sticky below the same chapter bar on phones and desktops.
// Hold both endpoints while the corresponding paragraph is being read.
function panelTrack(root, update) {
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

// A chapter with two stops uses the same camera track in both directions.
// Expanded maps remain interactive even when opened partway through a zoom.
export function usePanelZoom(root, viewer, expanded, data, panel) {
  const [progress, seek] = useState(0)
  const [reduce, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const path = bindStoryScroll(panelTrack(root.current, seek))
    path.follow()
    const update = () => setReduced(motion.matches)
    motion.addEventListener('change', update)
    return () => {
      motion.removeEventListener('change', update)
      path.dispose()
    }
  }, [])
  // SVG panels have no external viewer. Only a pending WebGL scene (null)
  // needs the two discrete poster frames during loading.
  const stage = viewer === null || reduce || expanded ? Math.round(progress) : progress
  useLayoutEffect(() => {
    viewer?.seek(stage)
    data.reading[panel] = progress
  }, [viewer, stage, data, progress, panel])
  useLayoutEffect(() => viewer?.update(expanded), [viewer, expanded])
  return stage
}

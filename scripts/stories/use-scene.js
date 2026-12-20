import { useEffect, useState } from 'preact/hooks'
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

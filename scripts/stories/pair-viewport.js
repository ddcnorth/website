import { MOUSE, TOUCH, Vector3 } from 'three'
import { createLocalScene } from '@pgmaps/geo-toolkit/local-scene'

// One camera serves both sides. Embedded maps leave vertical scrolling to the page.
export function pairViewport(host, label, lost, signal, onMoved, { framing, render, dispose }) {
  const view = createLocalScene({ label, onChange: queue, maxTilt: 1.34 })
  const { canvas, camera, controls } = view
  let frame = 0,
    expanded = false,
    home,
    ratio = 1
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw() {
    frame = 0
    if (!home) return
    onMoved(
      Math.abs(home.zoom - camera.zoom) > 0.001 ||
        controls.target.distanceTo(home.target) > 0.01 ||
        Math.abs(controls.getPolarAngle() - home.tilt) > 0.001 ||
        Math.abs(controls.getAzimuthalAngle() - home.azimuth) > 0.001,
    )
    render(view, ratio)
  }
  let previousWidth = 0,
    previousHeight = 0
  function size(reset = false) {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h || (!reset && previousWidth === w && previousHeight === h)) return
    previousWidth = w
    previousHeight = h
    ratio = Math.min(2, devicePixelRatio || 1)
    view.resize(w, h, ratio)
    const saved = !reset &&
      home && {
        target: controls.target.clone(),
        azimuth: controls.getAzimuthalAngle(),
        tilt: controls.getPolarAngle(),
        scale: camera.zoom / home.zoom,
      }
    controls.minZoom = 0
    controls.maxZoom = Infinity
    const { geometry, width, height, offset, shift = 0, scale = 0.91 } = framing(w, h)
    const fit =
      view.frame(geometry, { width: Math.max(1, width), height: Math.max(1, height), offset }) * scale
    home = {
      target: controls.target.clone().add(new Vector3(0, shift, 0)),
      zoom: fit,
      tilt: controls.getPolarAngle(),
      azimuth: controls.getAzimuthalAngle(),
    }
    controls.minZoom = fit * 0.65
    controls.maxZoom = fit * 6
    view.move(saved ? { ...saved, zoom: saved.scale * fit } : home, 0)
  }
  controls.mouseButtons.LEFT = MOUSE.ROTATE
  controls.mouseButtons.RIGHT = MOUSE.PAN
  controls.touches.TWO = TOUCH.DOLLY_PAN
  function gesture() {
    controls.touches.ONE = expanded ? TOUCH.ROTATE : -1
    canvas.style.touchAction = expanded ? 'none' : 'pan-y'
  }
  function wheel(e) {
    if (!expanded && !e.ctrlKey && !e.metaKey) e.stopImmediatePropagation()
  }
  canvas.addEventListener('wheel', wheel, { capture: true, signal })
  canvas.addEventListener('webglcontextlost', lost, { signal })
  const resize = new ResizeObserver(() => size())
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      dispose()
      view.dispose()
    },
    { once: true },
  )
  host.append(canvas)
  resize.observe(host)
  gesture()
  size()
  return {
    zoom: (delta) =>
      view.focus(
        controls.target.clone(),
        Math.min(controls.maxZoom, Math.max(controls.minZoom, camera.zoom * 1.4 ** delta)),
      ),
    reset: () => view.move(home, 0),
    update(full = expanded, refit = false) {
      expanded = full
      if (refit) size(true)
      gesture()
      queue()
    },
  }
}

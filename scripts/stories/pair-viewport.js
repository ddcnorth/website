import { MOUSE, TOUCH, Vector3 } from 'three'
import { createLocalScene } from '@pgmaps/geo-toolkit/local-scene'

// One camera serves both sides. Embedded maps leave vertical scrolling to the page.
export function pairViewport(host, label, lost, signal, onMoved, { framing, render, dispose, pose }) {
  const view = createLocalScene({ label, onChange: queue, maxTilt: 1.34 })
  const { canvas, camera, controls } = view
  let frame = 0,
    expanded = false,
    home,
    fitPose,
    destination,
    progress = pose ? 0 : 1,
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
    render(view, ratio, progress)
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
    // The locator locks the camera overhead. Release that lock before
    // measuring the oblique endpoint again on a resize or orientation change.
    if (pose && !controls.enableRotate) view.setPlan(false)
    const start = framing(w, h)
    destination = start.destination && fit(start.destination)
    fitPose = fit(start)
    apply(saved)
  }
  function fit({ geometry, width, height, offset, shift = 0, scale = 0.91 }) {
    const zoom =
      view.frame(geometry, { width: Math.max(1, width), height: Math.max(1, height), offset }) * scale
    return {
      target: controls.target.clone().add(new Vector3(0, shift, 0)),
      zoom,
      tilt: controls.getPolarAngle(),
      azimuth: controls.getAzimuthalAngle(),
      cx: previousWidth / 2,
      cy: previousHeight / 2,
    }
  }
  function apply(saved) {
    if (!fitPose) return
    home = pose ? pose(progress, fitPose, previousWidth, previousHeight, destination) : fitPose
    controls.enabled = progress === 0 || progress === 1
    controls.mouseButtons.LEFT = home.tilt === 0 ? MOUSE.PAN : MOUSE.ROTATE
    controls.minZoom = home.zoom * 0.65
    controls.maxZoom = home.zoom * 6
    view.move(saved ? { ...saved, zoom: saved.scale * home.zoom } : home, 0)
    gesture()
  }
  controls.mouseButtons.RIGHT = MOUSE.PAN
  controls.touches.TWO = TOUCH.DOLLY_PAN
  function gesture() {
    controls.touches.ONE = expanded ? (home?.tilt === 0 ? TOUCH.PAN : TOUCH.ROTATE) : -1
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
    seek(value) {
      if (value === progress || !pose) return
      progress = value
      apply()
    },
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

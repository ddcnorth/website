import { render } from 'preact';
import { GlobeMap } from '@pgmaps/geo-toolkit/globe';
import { createCanvasMap } from './canvas.mjs';
import { samples } from './points.mjs';

const art = document.querySelector('.hero-art');
const button = art.querySelector('button');
const stage = art.querySelector('.map-stage');
const mount = art.querySelector('.map-renderer');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const labels = [button.getAttribute('aria-label'), button.dataset.globe];
const themeObserver = new MutationObserver(draw);
const initial = art.dataset.view === 'flat' ? 1 : 0;
const pixelRatio = Math.max(1.5, Math.min(window.devicePixelRatio, 2));
let progress = initial;
let target = initial;
let last;
let active = false;
let canvasMap;
let pending = 0;

// The static map and WebGL share the same six-digit CSS colours.
function rgb(hex) {
  return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255);
}

function describe() {
  button.setAttribute('aria-label', labels[target]);
  art.classList.toggle('flat', !!target);
}

// The toolkit stops drawing when paused or offscreen. Share one continuous
// position across reversals so a second click never jumps back to an endpoint.
function frame(seconds) {
  if (active) {
    const step = Math.min(0.1, Math.max(0, seconds - (last ?? seconds))) / 1.15;
    progress = reduce.matches
      ? target
      : target
        ? Math.min(1, progress + step)
        : Math.max(0, progress - step);
    if (progress === target) {
      active = false;
      if (!canvasMap) queueMicrotask(draw);
    }
  }
  last = active ? seconds : undefined;
  const t = progress * progress * (3 - 2 * progress);
  stage.style.setProperty('--flat', t);
  return projection(t);
}

function projection(t) {
  // COBE's zero longitude faces -90°. Centre western Canada, then ease
  // toward Greenwich so the flat map has a natural seam at the date line.
  return {
    flatten: t,
    phi: ((5 - 95 * (1 - (1 - t) ** 2)) * Math.PI) / 180,
    theta: ((1 - t) * 33 * Math.PI) / 180,
    scale: 1.05 + 0.15 * t,
    mapBrightness: 3.5 + 1.1 * t,
  };
}

function fallback() {
  art.classList.remove('webgl');
  render(null, mount);
  last = undefined;
  canvasMap = createCanvasMap(mount, pixelRatio);
  if (canvasMap) {
    art.classList.add('canvas-map');
    new ResizeObserver(() => {
      canvasMap.resize();
      draw();
    }).observe(mount);
    draw();
  } else {
    themeObserver.disconnect();
    art.classList.add('static-map');
    stage.style.removeProperty('--flat');
  }
}

function draw() {
  if (art.classList.contains('static-map')) return;
  const style = getComputedStyle(art);
  const ink = style.getPropertyValue('--action').trim();
  const ember = style.getPropertyValue('--ember').trim();
  if (canvasMap) {
    cancelAnimationFrame(pending);
    function tick(now) {
      canvasMap.paint(frame(now / 1000), ink, ember);
      if (active) pending = requestAnimationFrame(tick);
    }
    pending = requestAnimationFrame(tick);
    return;
  }
  render(
    <GlobeMap
      label={button.dataset.location}
      interactive={false}
      autoRotate={false}
      paused={!active}
      onFrame={frame}
      style={{ width: '100%', height: '100%', aspectRatio: 'auto' }}
      mapSamples={samples}
      diffuse={0.7}
      baseColor={rgb(ink)}
      glowColor={rgb(ember)}
      {...projection(initial)}
      devicePixelRatio={pixelRatio}
      fallback={null}
    />,
    mount,
  );
}

stage.style.setProperty('--flat', initial);
describe();
try {
  // COBE wraps the canvas only when it has a working rendering context.
  const ready = new MutationObserver(() => {
    const canvas = mount.querySelector('canvas');
    if (canvas) {
      ready.disconnect();
      canvas.addEventListener('webglcontextlost', fallback, { once: true });
      art.classList.add('webgl');
    } else if (mount.querySelector('[role="status"]')) {
      ready.disconnect();
      fallback();
    }
  });
  ready.observe(mount, { subtree: true, childList: true });
  themeObserver.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  draw();
} catch {
  fallback();
}
button.addEventListener('click', () => {
  target = 1 - target;
  describe();
  active = true;
  draw();
});
button.hidden = false;

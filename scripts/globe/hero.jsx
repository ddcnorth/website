import { render } from 'preact';
import { GlobeMap } from '@pgmaps/geo-toolkit/globe';

const art = document.querySelector('.hero-art');
const button = art.querySelector('button');
const stage = art.querySelector('.map-stage');
const mount = art.querySelector('.map-renderer');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const labels = [button.getAttribute('aria-label'), button.dataset.globe];
const themeObserver = new MutationObserver(draw);
const initial = art.dataset.view === 'flat' ? 1 : 0;
let progress = initial;
let target = initial;
let last = 0;
let active = false;

// The static map and WebGL share the same six-digit CSS colours.
function rgb(token) {
  const hex = getComputedStyle(art).getPropertyValue(token).trim();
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
    const step = Math.min(0.1, Math.max(0, seconds - last)) / 1.15;
    progress = reduce.matches
      ? target
      : target
        ? Math.min(1, progress + step)
        : Math.max(0, progress - step);
    if (progress === target) {
      active = false;
      queueMicrotask(draw);
    }
  }
  last = seconds;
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
  themeObserver.disconnect();
  art.classList.remove('webgl');
  art.classList.add('static-map');
  stage.style.removeProperty('--flat');
  render(null, mount);
}

function draw() {
  if (art.classList.contains('static-map')) return;
  render(
    <GlobeMap
      label={button.dataset.location}
      interactive={false}
      autoRotate={false}
      paused={!active}
      onFrame={frame}
      style={{ width: '100%', height: '100%', aspectRatio: 'auto' }}
      mapSamples={7100}
      diffuse={0.7}
      baseColor={rgb('--action')}
      glowColor={rgb('--ember')}
      {...projection(initial)}
      devicePixelRatio={Math.max(1.5, Math.min(window.devicePixelRatio, 2))}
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

import { point, samples } from './points.mjs';

// Project the same dots onto a sphere of increasing radius as it unrolls.
// The camera, easing and CSS framing are shared with the WebGL view.
export function createCanvasMap(mount, pixelRatio) {
  const canvas = document.createElement('canvas');
  let ctx;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  const land = atob(LAND_BITS);
  const dots = [];
  for (let i = 0; i < samples; i++) {
    if (i !== BC_SAMPLE && (land.charCodeAt(i >> 3) & (1 << (i & 7)))) dots.push(point(i));
  }
  const home = point(BC_SAMPLE);
  mount.replaceChildren(canvas);

  function resize() {
    const width = Math.round(mount.clientWidth * pixelRatio);
    if (width && canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round(width / 2);
    }
  }
  resize();

  function paint({ flatten, phi, theta, scale }, ink, ember) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Match COBE's minimum curvature so the radius stays finite at the flat end.
    const curve = Math.max(.01, 1 - flatten);
    const radius = canvas.height * .4 * scale / Math.sin(curve * Math.PI / 2);
    const size = radius * curve * .013;
    const tilt = theta * curve;
    const sin = Math.sin(tilt);
    const cos = Math.cos(tilt);

    function project({ lon, lat }) {
      let angle = lon + phi + Math.PI / 2;
      if (angle > Math.PI) angle -= 2 * Math.PI;
      const belt = Math.cos(lat * curve);
      const x = belt * Math.sin(angle * curve);
      const y = Math.sin(lat * curve);
      const z = belt * Math.cos(angle * curve);
      const depth = sin * y + cos * z;
      if (depth <= 0) return;
      const top = sin * z - cos * y;
      const px = canvas.width / 2 + radius * x;
      const py = canvas.height / 2 + radius * (top - sin * (1 - curve));
      ctx.moveTo(px, py);
      ctx.ellipse(px, py, size * depth, size, Math.atan2(top, x), 0, 2 * Math.PI);
    }

    ctx.beginPath();
    for (const dot of dots) project(dot);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.beginPath();
    project(home);
    ctx.fillStyle = ember;
    ctx.fill();
  }
  return { paint, resize };
}

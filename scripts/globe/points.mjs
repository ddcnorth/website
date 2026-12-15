// The same Fibonacci sphere and BC coordinates feed both renderers.
export const samples = 7100;
export const latitude = 53.9171 * Math.PI / 180;
export const west = 122.7497 * Math.PI / 180;

const goldenAngle = (3 - Math.sqrt(5)) * Math.PI;
export function point(index) {
  const lon = (index * goldenAngle + Math.PI) % (2 * Math.PI) - Math.PI;
  const lat = Math.asin(1 - 2 * index / samples);
  return { lon, lat };
}

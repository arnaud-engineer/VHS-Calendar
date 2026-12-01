export const add = (a, b) => a.map((x, i) => x + b[i]);
export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const mul = (v, k) => v.map((x) => x * k);
export const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (v) => mul(v, 1 / Math.hypot(...v));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = (t) => t * t * (3 - 2 * t);
export const segment = (t, a, b) => smooth(clamp((t - a) / (b - a), 0, 1));
export const lerp = (from, to, t) => from + (to - from) * t;
export const transform = (basis, v) =>
  add(add(mul(basis.slice(0, 3), v[0]), mul(basis.slice(3, 6), v[1])), mul(basis.slice(6, 9), v[2]));
export const inverseTransform = (basis, v) => [
  dot(basis.slice(0, 3), v),
  dot(basis.slice(3, 6), v),
  dot(basis.slice(6, 9), v),
];
export const blendPoint = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export function viewingBasis(from, to, t) {
  const x = unit(blendPoint(from.slice(0, 3), to.slice(0, 3), t));
  const y0 = blendPoint(from.slice(3, 6), to.slice(3, 6), t);
  const y = unit(sub(y0, mul(x, dot(x, y0))));
  return [...x, ...y, ...cross(x, y)];
}

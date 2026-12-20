// Directed half-section coordinates [radius, elevation] in mm.
export function assert(condition, reason) { if (!condition) throw new Error(reason); }
export const TOL = 1e-6;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, n) => [a[0] * n, a[1] * n];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const length = a => Math.hypot(...a);
export const area = poly => poly.reduce((sum, p, i) => sum + cross(p, poly[(i + 1) % poly.length]), 0) / 2;
export const ccw = poly => area(poly) < 0 ? [...poly].reverse() : poly;
export const contours = section => section.toPolygons().map(poly => poly.map(p => [...p]));
export const edgesOf = polys => polys.flatMap(poly => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]));

export function segmentIntersection(a, b, c, d) {
  const v = sub(b, a), w = sub(d, c), q = sub(c, a);
  const den = cross(v, w);
  if (Math.abs(den) <= 1e-12) {
    if (Math.abs(cross(q, v)) > TOL * length(v)) return false;
    const l2 = dot(v, v);
    const t1 = dot(q, v) / l2, t2 = dot(sub(d, a), v) / l2;
    return Math.max(Math.min(t1, t2), 0) <= Math.min(Math.max(t1, t2), 1) + TOL / length(v);
  }
  const t = cross(q, w) / den, u = cross(q, v) / den;
  return t >= -TOL / length(v) && t <= 1 + TOL / length(v) && u >= -TOL / length(w) && u <= 1 + TOL / length(w);
}

export function check(condition, stage, message) {
  if (!condition) throw Object.assign(new Error(message), { stage });
}
export const unit = v => mul(v, 1 / length(v));
export const left = v => [-v[1], v[0]];

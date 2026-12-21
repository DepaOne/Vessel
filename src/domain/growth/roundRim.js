// Fillets on the verified CCW material ring, in mm. No construction-mask
// segment can supply either a contact or a clearance witness.
import { add, sub, mul, cross, dot, length, unit, left } from './growthPlane';
import { signedArea, boundaryError } from './growthContract';

const EPS = 1e-9;
const SAGITTA = 0.00005;
const xy = p => [p.x, p.y];
const point = ([x, y]) => ({ x, y });
const at = (p, v, t) => add(p, mul(v, t));
const reject = reason => ({ reason: 'rim-radius-' + reason });

// Walk from the cap, staying on the terminal span. Intersect the inward
// offsets of the wall and cap. Several convex facets may constrain the
// same disc. Keep the most restrictive one, then verify the whole disc.
function contact({ edges, vertices }, cap, start, r, direction) {
  const outer = direction < 0;
  let best = null;
  for (let i = outer ? cap.index - 1 : cap.index + 1; ; i += direction) {
    const edge = edges[i];
    if (outer ? i < start : edge.role !== 'interior') break;
    if (!outer && !(edge.contributors ?? [edge]).some(e =>
      e.sourceSegmentIndex >= start || e.cornerIndex > start)) break;
    const a = xy(vertices[outer ? i + 1 : i]), b = xy(vertices[outer ? i : i + 1]);
    const delta = sub(b, a), span = length(delta), wall = unit(delta);
    const sine = cross(cap.v, wall);
    if (sine <= EPS || cross(cap.v, sub(a, cap.a)) > 2 * r) break;
    const normal = mul(left(wall), direction);
    const distance = (r - cross(cap.v, sub(at(a, normal, r), cap.a))) / sine;
    // On a split, the next support owns the tangent at distance zero.
    if (distance >= span - EPS) continue;
    const p = Math.abs(distance) <= EPS ? a : at(a, wall, distance);
    // At a concave sample join the two offset lines leave a gap. Continue
    // the surviving tangent into the cut, only within the preceding facet
    // and strictly on its material side. Keep the original join as a vertex.
    const lead = distance < -EPS;
    if (lead) {
      if (best || Math.abs(i - cap.index) === 1) break;
      const prev = xy(vertices[outer ? i + 2 : i - 1]);
      if (cross(cap.v, sub(p, prev)) < 0 || direction * cross(sub(a, prev), sub(p, prev)) < 0) break;
    }
    const center = at(p, normal, r);
    const along = dot(sub(center, cap.a), cap.v);
    if (!best || direction * (along - best.along) < 0) {
      best = { index: i, p, lead: lead ? a : null, center, along, q: at(cap.a, cap.v, along) };
    }
  }
  return best;
}

// A rolling disc must fit in the *original* material. This also catches
// remote walls, sharp turns and a collision between sampled arc vertices.
function fits(vertices, center, r) {
  for (let i = 0; i < vertices.length; i++) {
    const a = xy(vertices[i]), b = xy(vertices[(i + 1) % vertices.length]);
    const d = sub(b, a), v = sub(center, a);
    const t = Math.max(0, Math.min(1, dot(v, d) / dot(d, d)));
    if (length(sub(v, mul(d, t))) < r - EPS) return false;
  }
  return true;
}

// Force each swept coordinate extremum into the sampled ring. In particular
// use the exact horizontal cap height and a single vertex at a shared crown.
const quadrant = Math.PI / 2;
const axes = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function appendArc(points, center, r, from, to) {
  const a = sub(from, center), b = sub(to, center);
  const sweep = Math.atan2(cross(a, b), dot(a, b));
  if (!(sweep > 0)) return false;
  let angle = Math.atan2(a[1], a[0]);
  const end = angle + sweep;
  const step = 2 * Math.acos(1 - Math.min(0.01, SAGITTA / r));
  if (!(sweep / step <= 4096)) return false;
  function append(stop, endpoint) {
    const n = Math.max(1, Math.ceil((stop - angle) / step));
    for (let j = 1; j < n; j++) {
      const theta = angle + (stop - angle) * (j / n);
      points.push(point(at(center, [Math.cos(theta), Math.sin(theta)], r)));
    }
    points.push(point(endpoint));
    angle = stop;
  }
  for (let i = Math.floor(angle / quadrant) + 1; i * quadrant < end; i++) {
    const p = at(center, axes[(i + 4) % 4], r);
    if (length(sub(p, from)) > EPS && length(sub(p, to)) > EPS) append(i * quadrant, p);
  }
  append(end, to);
  return true;
}

export function roundRim(sharp, terminalStart, radius, options) {
  const index = sharp.edges.findIndex(e => e.role === 'rim-closure');
  const a = xy(sharp.vertices[index]), delta = sub(xy(sharp.vertices[index + 1]), a);
  const cap = { index, a, v: unit(delta), length: length(delta) };
  const outer = contact(sharp, cap, terminalStart, radius, -1);
  const inner = contact(sharp, cap, terminalStart, radius, 1);
  if (!outer || !inner) return reject('wall-limit');
  const flat = inner.along - outer.along;
  if (outer.along < 0 || inner.along > cap.length || flat < -EPS) return reject('cap-limit');
  if (flat <= EPS) inner.q = outer.q;
  if (!fits(sharp.vertices, outer.center, radius) || !fits(sharp.vertices, inner.center, radius)) {
    return reject('collision');
  }

  const rim = [point(outer.p)];
  if (outer.lead) rim.unshift(point(outer.lead));
  if (!appendArc(rim, outer.center, radius, outer.p, outer.q)) return reject('unsupported');
  const outerCap = rim.length - 1;
  if (flat > EPS) rim.push(point(inner.q));
  const innerCap = rim.length - 1;
  if (!appendArc(rim, inner.center, radius, inner.q, inner.p)) return reject('unsupported');
  if (inner.lead) rim.push(point(inner.lead));
  const first = outer.index + 1, last = first + rim.length - 1;
  const vertices = [...sharp.vertices.slice(0, first), ...rim, ...sharp.vertices.slice(inner.index + 1)];
  const edges = vertices.map((_, i) => ({
    ...sharp.edges[i < first ? i : i < last ? index : inner.index + i - last],
    from: i, to: (i + 1) % vertices.length
  }));
  const area = signedArea(vertices);
  if (rim.some(p => p.x <= 1e-8) || !(area > 0 && area < sharp.signedArea) || boundaryError(vertices, options)) {
    return reject('collision');
  }
  const rounding = { radius, first, last, outerCap: first + outerCap, innerCap: first + innerCap,
    outerTangent: first + Number(!!outer.lead), innerTangent: last - Number(!!inner.lead),
    outerCenter: point(outer.center), innerCenter: point(inner.center), maxSagittaMm: SAGITTA };
  return { boundary: { ...sharp, vertices, edges, signedArea: area, rounding } };
}

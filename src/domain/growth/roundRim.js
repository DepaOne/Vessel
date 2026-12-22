// Fillets on the verified CCW material ring, in mm. No construction-mask
// segment can supply either a contact or a clearance witness.
import { add, sub, mul, cross, dot, length, unit, left } from './growthPlane';
import { signedArea, boundaryError } from './growthContract';
import { OFFSET_SEGMENT_EPSILON } from '../../utils/orderedContourOffset';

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
    // A nearly level Custom face can put a tangent at the same extremal
    // coordinate as the quadrant. Do not emit a degenerate extra edge.
    if (length(sub(p, from)) > OFFSET_SEGMENT_EPSILON &&
        length(sub(p, to)) > OFFSET_SEGMENT_EPSILON) append(i * quadrant, p);
  }
  append(end, to);
  return true;
}

function rimFace(sharp) {
  const index = sharp.edges.findIndex(e => e.role === 'rim-closure');
  const a = xy(sharp.vertices[index]), delta = sub(xy(sharp.vertices[index + 1]), a);
  return { index, a, v: unit(delta), length: length(delta) };
}

function contacts(sharp, terminalStart, cap, radius) {
  const outer = contact(sharp, cap, terminalStart, radius, -1);
  const inner = contact(sharp, cap, terminalStart, radius, 1);
  if (!outer || !inner) return reject('wall-limit');
  const flat = inner.along - outer.along;
  if (outer.along < 0 || inner.along > cap.length || flat < -EPS) return reject('cap-limit');
  if (flat <= EPS) inner.q = outer.q;
  return { outer, inner, flat };
}

export function roundRim(sharp, terminalStart, radius, options) {
  const cap = rimFace(sharp);
  return finishRim(sharp, cap.index, radius, contacts(sharp, terminalStart, cap, radius), options);
}

function finishRim(sharp, index, radius, { outer, inner, flat, reason }, options) {
  if (reason) return { reason };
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

// The selected face passes through the outward tangent of the outer
// circle. Seat that circle against the terminal normal first. Tilting the
// remaining flat then changes only the run to the inner contact. In
// particular a vanished flat has no orientation and cannot lower the lip.
function seat(sharp, start, normal, slope, r) {
  const outer = contact(sharp, normal, start, r, -1);
  if (!outer) return reject('wall-limit');
  const v = unit(add(normal.v, mul(left(normal.v), slope)));
  const a = at(outer.center, left(v), -r);
  const inner = contact(sharp, { index: normal.index, v, a }, start, r, 1);
  if (!inner) return reject('wall-limit');
  return { outer: { ...outer, q: a }, inner, flat: inner.along };
}

// On a curved terminal span both offsets can move across sampled facets.
// Locate their meeting point, independently of floor clearance and remote
// collisions. A finite wall ending early does not define a new 100%.
export function fullRimRadius(sharp, start, tangent, thickness) {
  const normal = { ...rimFace(sharp), v: left(tangent) };
  let r = thickness / 2;
  for (let i = 0; i < 12; i++) {
    const { flat } = seat(sharp, start, normal, 0, r);
    if (!Number.isFinite(flat)) break;
    if (Math.abs(flat) < EPS / 10) return r;
    r += flat / 2;
    if (!(r > 0 && r <= thickness)) break;
  }
  // The ideal parallel-wall value remains the reference for a truncated
  // run. The final contact test below must still prove a common centre.
  return thickness / 2;
}

function percentageContacts(sharp, start, normal, slope, radius, full) {
  const result = seat(sharp, start, normal, full ? 0 : slope, radius);
  const { outer, inner, flat, reason } = result;
  if (reason) return result;
  if (full) {
    if (length(sub(outer.center, inner.center)) > EPS) return reject('cap-limit');
    inner.center = outer.center;
    inner.q = outer.q;
    result.flat = 0;
  } else if (flat <= EPS) return reject('cap-limit');
  return result;
}

export function roundByPercentage(support, percentage, options) {
  const { sharpBoundary: sharp, terminalStart, tangent, slope, fullRimRadius: full } = support;
  const radius = full * (percentage / 100);
  const cap = rimFace(sharp);
  const normal = { ...cap, v: left(tangent) };
  const result = percentageContacts(sharp, terminalStart, normal, slope, radius, percentage === 100);
  return finishRim(sharp, cap.index, radius, result, options);
}

export function percentageLimit(support, options, accepted = 0) {
  const valid = p => !!roundByPercentage(support, p, options).boundary;
  if (accepted === 100 || valid(100)) return 100;
  const { sharpBoundary: sharp, terminalStart, tangent, slope, fullRimRadius: full } = support;
  const normal = { ...rimFace(sharp), v: left(tangent) };
  const fit = p => !percentageContacts(sharp, terminalStart, normal, slope, full * (p / 100), false).reason;
  return pointerLimit(100 * ticks - 1, accepted, fit, valid);
}

// Search the same five-decimal grid used by pointer input. Keep a more
// precise accepted value intact even if it falls between the last two ticks.
const ticks = 100000;
function pointerLimit(maximumTick, accepted, fit, valid) {
  function lastTick(hi, feasible) {
    let lo = Math.floor(accepted * ticks);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (feasible(mid / ticks)) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  // Probe the actual face and adjacent runs before tessellating a ring.
  // Typically the two contacts meet and only one full check is needed.
  // A more restrictive collision or topology limit needs a verified search.
  const top = lastTick(maximumTick, fit);
  if (top / ticks <= accepted) return accepted;
  if (valid(top / ticks)) return top / ticks;
  return Math.max(accepted, lastTick(top - 1, valid) / ticks);
}

export function rimLimit(sharp, terminalStart, options, acceptedRadius = 0) {
  const cap = rimFace(sharp);
  const fit = r => !contacts(sharp, terminalStart, cap, r).reason;
  const valid = r => !!roundRim(sharp, terminalStart, r, options).boundary;
  return pointerLimit(10 * ticks, acceptedRadius, fit, valid);
}

export function orderedRimLimit(geometry, options) {
  const { sharpBoundary, terminalStart } = geometry.growth ?? {};
  if (!sharpBoundary) return null;
  return rimLimit(sharpBoundary, terminalStart, options?.material, geometry.material.boundary?.rounding?.radius);
}

// Drawing coordinates throughout. A cubic uses the starting anchor's c2 and
// the ending anchor's c1. A missing pair means a straight segment.
const xy = p => ({ x: p.x, y: p.y });
const scale = (v, k) => ({ x: v.x * k, y: v.y * k });
const offset = (p, v, k = 1) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
const diff = (p, q) => offset(p, q, -1);
const mix = (p, q, t) => offset(p, diff(q, p), t);
const length = v => Math.hypot(v.x, v.y);
const dot = (p, q) => p.x * q.x + p.y * q.y;
const opposite = side => side === 'c1' ? 'c2' : 'c1';
const linked = p => p.behavior === 'smooth' || p.behavior === 'symmetrical';

// Isolate roots on monotone intervals. The squared distance to a cubic has
// degree six, so this needs at most five levels, even at a loop or cusp.
function rootsInside(coefficients) {
  const n = coefficients.length - 1;
  if (!coefficients[n]) return n ? rootsInside(coefficients.slice(0, n)) : [];
  if (n === 1) {
    const root = -coefficients[0] / coefficients[1];
    return root > 0 && root < 1 ? [root] : [];
  }
  const at = t => coefficients.reduceRight((result, c) => result * t + c);
  const critical = rootsInside(coefficients.slice(1).map((c, i) => c * (i + 1)));
  const roots = [];
  let start = 0;
  for (const end of [...critical, 1]) {
    const first = at(start), last = at(end);
    if (start > 0 && first === 0) roots.push(start);
    if (first * last < 0) {
      let lo = start, hi = end;
      for (let j = 0; j < 50; j++) {
        const mid = (lo + hi) / 2;
        if (at(mid) * first > 0) lo = mid;
        else hi = mid;
      }
      roots.push((lo + hi) / 2);
    }
    start = end;
  }
  return roots;
}

// Candidate minima are endpoints and roots of (B(t) - point) · B'(t).
function cubicCandidates(a, b, c, d, point) {
  // Starting at the closer endpoint limits cancellation in the polynomial
  // near a retracted handle, where several derivatives can vanish together.
  if (length(diff(d, point)) < length(diff(a, point))) {
    return cubicCandidates(d, c, b, a, point).map(t => 1 - t);
  }
  const u = diff(a, point), v = diff(b, a), w = diff(c, b), z = diff(d, c);
  const p = scale(v, 3), q = scale(diff(w, v), 3), r = diff(diff(z, w), diff(w, v));
  return [0, 1, ...rootsInside([
    dot(u, p), dot(p, p) + 2 * dot(u, q), 3 * (dot(u, r) + dot(p, q)),
    4 * dot(p, r) + 2 * dot(q, q), 5 * dot(q, r), 3 * dot(r, r)
  ])];
}

function subdivide(a, b, c, d, t) {
  const ab = mix(a, b, t), bc = mix(b, c, t), cd = mix(c, d, t);
  const left = mix(ab, bc, t), right = mix(bc, cd, t);
  return { ab, left, point: mix(left, right, t), right, cd };
}

export function nearestSegment(anchors, point, maxDistance = Infinity) {
  let best = null;
  for (let i = 0; i + 1 < anchors.length; i++) {
    const a = anchors[i], d = anchors[i + 1], cubic = a.c2 && d.c1;
    const b = cubic ? a.c2 : a, c = cubic ? d.c1 : d;
    if (point.x < Math.min(a.x, b.x, c.x, d.x) - maxDistance ||
        point.x > Math.max(a.x, b.x, c.x, d.x) + maxDistance ||
        point.y < Math.min(a.y, b.y, c.y, d.y) - maxDistance ||
        point.y > Math.max(a.y, b.y, c.y, d.y) + maxDistance) continue;
    const v = diff(d, a);
    const parameters = cubic ? cubicCandidates(a, b, c, d, point)
      : [Math.max(0, Math.min(1, dot(diff(point, a), v) / (dot(v, v) || 1)))];
    for (const t of parameters) {
      const p = cubic ? subdivide(a, b, c, d, t).point : mix(a, d, t);
      const dist = length(diff(point, p));
      if (dist < maxDistance || (!best && dist === maxDistance)) {
        best = { i, t, x: p.x, y: p.y, dist };
        maxDistance = dist;
      }
    }
  }
  return best;
}

export function splitSegment(anchors, i, t, id) {
  const a = anchors[i], b = anchors[i + 1];
  if (!a || !b || !(t > 0 && t < 1)) return anchors;
  const next = anchors.slice();
  if (a.c2 && b.c1) {
    const part = subdivide(a, a.c2, b.c1, b, t);
    // Subdivision shortens endpoint controls. Keep neighbouring shapes exact
    // and retain tangent linkage without claiming the lengths still match.
    const shortened = p => p.behavior === 'symmetrical' && p.c1 && p.c2 ? { ...p, behavior: 'smooth' } : p;
    next.splice(i, 2, { ...shortened(a), c2: part.ab },
      { id, ...part.point, c1: part.left, c2: part.right, behavior: 'smooth' },
      { ...shortened(b), c1: part.cd });
  } else {
    next.splice(i + 1, 0, { id, ...mix(a, b, t) });
  }
  return next;
}

// When adding one control to a line, complete its pair without changing
// the adjacent segment. A linked join gets its direction from the other side.
function defaultControl(p, side, neighbour) {
  const other = p[opposite(side)];
  if (linked(p) && other && length(diff(p, other))) {
    const ratio = p.behavior === 'symmetrical' ? 1 : length(diff(p, neighbour)) / (3 * length(diff(p, other)));
    return offset(p, diff(p, other), ratio);
  }
  return mix(p, neighbour, 1 / 3);
}

function completePair(next, i, side) {
  const j = side === 'c1' ? i - 1 : i + 1;
  const neighbour = next[j], key = opposite(side);
  if (neighbour && !neighbour[key]) {
    next[j] = { ...neighbour, [key]: defaultControl(neighbour, key, next[i]) };
  }
}

export function setSegmentType(anchors, i, type) {
  const a = anchors[i], b = anchors[i + 1];
  if (!a || !b || Boolean(a.c2 && b.c1) === (type === 'curve')) return anchors;
  const next = anchors.slice();
  if (type === 'curve') {
    completePair(next, i, 'c2');
    completePair(next, i + 1, 'c1');
  } else {
    next[i] = { ...a, c2: null };
    next[i + 1] = { ...b, c1: null };
  }
  return next;
}

function withHandle(p, side, point, breakContinuity = false) {
  const result = { ...p, [side]: xy(point) };
  if (breakContinuity) result.behavior = 'corner';
  const key = opposite(side), tangent = diff(p, point);
  if (linked(result) && p[key] && (p.behavior === 'symmetrical' || length(tangent))) {
    const ratio = p.behavior === 'symmetrical' ? 1 : length(diff(p[key], p)) / length(tangent);
    result[key] = offset(p, tangent, ratio);
  }
  return result;
}

export function moveHandle(anchors, i, side, point, breakContinuity = false) {
  const next = anchors.slice();
  next[i] = withHandle(anchors[i], side, point, breakContinuity);
  completePair(next, i, side);
  return next;
}

export function retractHandle(anchors, i, side) {
  const p = anchors[i];
  if (!p?.[side]) return anchors;
  const next = anchors.slice();
  const j = side === 'c1' ? i - 1 : i + 1, q = anchors[j], key = opposite(side);
  // A zero-length control keeps its partner active. Two zero controls can
  // be represented as a line without changing the shape.
  const paired = q?.[key] && length(diff(q[key], q)) > 0;
  next[i] = { ...p, [side]: paired ? xy(p) : null, behavior: 'corner' };
  if (!paired && q?.[key]) next[j] = { ...q, [key]: null };
  return next;
}

// Solve B1 * dc2 + B2 * dc1 = delta for minimum squared control motion.
// A line starts at the one-third points so the grab parameter stays exact.
export function bendSegment(anchors, i, t, delta) {
  const a = anchors[i], b = anchors[i + 1];
  if (!a || !b || !(t > 0 && t < 1) || !length(delta)) return anchors;
  const cubic = a.c2 && b.c1;
  const u = 3 * t * (1 - t) ** 2, v = 3 * t * t * (1 - t);
  const norm = u * u + v * v;
  const next = anchors.slice();
  next[i] = withHandle(a, 'c2', offset(cubic ? a.c2 : mix(a, b, 1 / 3), delta, u / norm));
  next[i + 1] = withHandle(b, 'c1', offset(cubic ? b.c1 : mix(a, b, 2 / 3), delta, v / norm));
  return next;
}

export function appendAnchor(anchors, anchor) {
  const last = anchors[anchors.length - 1];
  return [...anchors, last?.c2 ? { ...anchor, c1: mix(anchor, last, 1 / 3) } : anchor];
}

export function placeHandles(anchors, i, delta) {
  const next = anchors.slice(), p = anchors[i];
  next[i] = { ...p, behavior: 'symmetrical', c2: offset(p, delta) };
  if (i > 0) next[i].c1 = offset(p, delta, -1);
  completePair(next, i, 'c1');
  completePair(next, i, 'c2');
  return next;
}

export function setBehavior(anchors, i, behavior) {
  const p = anchors[i], prev = anchors[i - 1], after = anchors[i + 1];
  if (!p || ((p.behavior || 'corner') === behavior &&
    (behavior === 'corner' || ((!prev || p.c1) && (!after || p.c2))))) return anchors;
  const next = anchors.slice();
  const result = { ...p, behavior };
  next[i] = result;
  if (behavior === 'corner') return next;
  const incoming = p.c1 && length(diff(p, p.c1)), outgoing = p.c2 && length(diff(p, p.c2));
  const left = prev ? length(diff(p, prev)) / 3 : Infinity;
  const right = after ? length(diff(p, after)) / 3 : Infinity;
  const common = outgoing || incoming || Math.min(left, right);
  const direction = outgoing ? diff(p.c2, p) : incoming ? diff(p, p.c1) : diff(after || p, prev || p);
  if (!length(direction)) return next;
  if (prev) {
    const size = behavior === 'symmetrical' ? common : incoming || left;
    result.c1 = offset(p, direction, -size / length(direction));
    completePair(next, i, 'c1');
  }
  if (after || p.c2) {
    const size = behavior === 'symmetrical' ? common : outgoing || (after ? right : common);
    result.c2 = offset(p, direction, size / length(direction));
    completePair(next, i, 'c2');
  }
  return next;
}

// Centripetal Catmull–Rom derivative at p, expressed as two cubic controls.
// Knot intervals are the square roots of the adjacent chord lengths.
function interpolatingControls(prev, p, after) {
  const incoming = diff(p, prev), outgoing = diff(after, p);
  const a = Math.sqrt(length(incoming)), b = Math.sqrt(length(outgoing));
  if (!a || !b) return { c1: mix(p, prev, 1 / 3), c2: mix(p, after, 1 / 3) };
  const tangent = offset(scale(incoming, b / a), outgoing, a / b);
  return { c1: offset(p, tangent, -a / (3 * (a + b))), c2: offset(p, tangent, b / (3 * (a + b))) };
}

export function smoothSelection(anchors, indices) {
  const sorted = [...new Set(indices)].sort((a, b) => a - b);
  const first = sorted[0], last = sorted[sorted.length - 1];
  if (sorted.length < 2 || last - first !== sorted.length - 1 || !anchors[first] || !anchors[last]) return anchors;
  const next = anchors.slice();
  for (let i = first; i <= last; i++) {
    const p = anchors[i], prev = anchors[i - 1], after = anchors[i + 1];
    if (i === first || i === last) {
      const side = i === first ? 'c2' : 'c1';
      // A two-point run can borrow direction from neighbouring chords.
      // Linked boundary handles take priority and stay untouched outside.
      const control = sorted.length === 2 && prev && after && !linked(p)
        ? interpolatingControls(prev, p, after)[side]
        : defaultControl(p, side, i === first ? after : prev);
      next[i] = { ...p, [side]: control };
    } else {
      next[i] = { ...p, ...interpolatingControls(prev, p, after), behavior: 'smooth' };
    }
  }
  return next;
}

export function deleteAnchors(anchors, indices) {
  const selected = new Set(indices);
  if (!selected.size) return anchors;
  const next = [];
  anchors.forEach((p, i) => {
    if (selected.has(i)) return;
    // Drop handles pointing at removed anchors. New gaps start as lines.
    let keep = p;
    if (selected.has(i - 1) && p.c1) keep = { ...keep, c1: null };
    if (selected.has(i + 1) && p.c2) keep = { ...keep, c2: null };
    next.push(keep);
  });
  return next;
}

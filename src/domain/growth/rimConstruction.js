import { TOL, add, sub, mul, cross, dot, length, left, unit, ccw, check, segmentIntersection } from './growthPlane';

const requireRim = (condition, message) => check(condition, 'terminal cap', message);

// At a cubic endpoint the last noncoincident control supplies the analytic
// tangent. The sampler's last chord can be on either side of that tangent.
export function authoredEnds(anchors) {
  if (!anchors || anchors.length < 2) return {};
  const [a, b] = anchors;
  const p = anchors.at(-2), q = anchors.at(-1);
  const vector = (from, to) => [to.x - from.x, from.y - to.y];
  const first = a.c2 && b.c1 ? [a.c2, b.c1, b].map(c => vector(a, c)).find(v => length(v)) : null;
  const last = p.c2 && q.c1 ? [q.c1, p.c2, p].map(c => vector(c, q)).find(v => length(v)) : null;
  return { first, last, span: vector(p, q) };
}

// Intersect a single terminal growth patch with the material side of the
// requested line. Its intersections locate the actual return on a curved wall.
function trimPatch(patch, side) {
  const kept = [], hits = [];
  for (let i = 0; i < patch.length; i++) {
    const p = patch[i], q = patch[(i + 1) % patch.length];
    const a = side(p), b = side(q);
    if (a >= 0) kept.push(p);
    if (a === 0) hits.push(p);
    if (a * b < 0) {
      const cut = add(p, mul(sub(q, p), a / (a - b)));
      kept.push(cut);
      hits.push(cut);
    }
  }
  return { kept, hits };
}

function terminalRun(source, authored) {
  const end = source.at(-1);
  const start = authored.span ? sub(end, authored.span) : source.at(-2);
  let i = source.length - 2, distance = 0;
  for (; i >= 0; i--) {
    distance += length(sub(source[i + 1], source[i]));
    if (length(sub(source[i], start)) <= TOL) break;
  }
  requireRim(i >= 0, 'Terminal span unavailable');
  // Splitting a straight wall into collinear segments must not shorten its run.
  const last = unit(sub(end, source.at(-2)));
  while (i > 0 && dot(unit(sub(source[i], source[i - 1])), last) > 1 - 1e-12) {
    distance += length(sub(source[i], source[i - 1]));
    i--;
  }
  return { start: i, distance };
}

export function terminate(source, thickness, rim, authored, patches, groups) {
  const end = source.at(-1);
  const chord = unit(sub(end, source.at(-2)));
  const tangent = authored.last ? unit(authored.last) : chord;
  const normal = left(tangent);
  const mode = rim.mode ?? 'normal';
  const angle = mode === 'custom' ? rim.angle ?? 0 : 0;
  requireRim(['normal', 'horizontal', 'custom'].includes(mode), 'Unknown rim mode');
  requireRim(Number.isFinite(angle) && Math.abs(angle) <= 70, 'Custom angle must be within ±70°');
  const run = terminalRun(source, authored);
  const horizontal = mode === 'horizontal';
  requireRim(!horizontal || Math.abs(tangent[1]) > 1e-8, 'Horizontal face parallel to terminal wall');
  const slope = horizontal ? tangent[0] / tangent[1] : Math.tan(angle * Math.PI / 180);
  const displacement = thickness * slope;
  if (horizontal) requireRim(Math.abs(displacement) <= run.distance + TOL,
    'Horizontal face exceeds the local wall run');
  const delta = horizontal ? [-thickness / tangent[1], 0] : sub(mul(normal, thickness), mul(tangent, displacement));
  const direction = unit(delta);
  const side = p => {
    const v = cross(direction, sub(p, end));
    return Math.abs(v) < 1e-10 ? 0 : v;
  };
  const tip = add(end, mul(left(chord), thickness));
  requireRim(side(source.at(-2)) > 0, 'Face runs outside the terminal segment');
  let full = add(end, delta);
  if (side(tip) < 0) {
    // Walk only the contiguous end of the authored span. A remote patch at
    // the same elevation (e.g. the central crown) cannot be trimmed here.
    let reach = 0;
    for (let i = groups.length - 1; i >= run.start; i--) {
      const active = groups[i].filter(j => patches[j].some(p => side(p) < 0));
      if (!active.length) break;
      requireRim(side(source[i]) >= 0, 'Face crosses the terminal exterior');
      if (i === run.start) {
        requireRim(side(patches[groups[i][0]].at(-1)) >= 0, 'Trim exceeds the local wall run');
      }
      for (const j of active) {
        const { kept, hits } = trimPatch(patches[j], side);
        requireRim(kept.length >= 3 && hits.length, 'Trim removes a complete wall patch');
        for (const hit of hits) reach = Math.max(reach, dot(sub(hit, end), direction));
        patches[j] = kept;
      }
    }
    requireRim(reach > TOL, 'Face misses the local derived wall');
    full = add(end, mul(direction, reach));
  } else if (side(tip) > 0) {
    // Extension is the local wedge between the old end and the new end.
    // Never extrude an artificial opening or the closure on the axis.
    // At a curved end the chord normal and authored normal can differ.
    // Keep the same face and intersect their supporting tangents so the
    // return from the physical face never cuts inside the terminal radius.
    const n = left(chord);
    const join = dot(n, delta) < thickness - 1e-10 && dot(n, normal) > 0 ?
      [add(end, mul(add(n, normal), thickness / (1 + dot(n, normal))))] : [];
    patches.push(ccw([end, full, ...join, tip]));
  }
  const fraction = full[0] < 0 ? end[0] / (end[0] - full[0]) : 1;
  const cap = fraction < 1 ? [0, end[1] + fraction * (full[1] - end[1])] : full;
  requireRim(length(sub(cap, end)) > TOL, 'Face has no radial material');
  for (let i = 1; i < source.length - 1; i++) {
    requireRim(!segmentIntersection(end, cap, source[i - 1], source[i]),
      'Face intersects exterior segment ' + i);
  }
  // A tangential contact can leave the whole face visible in a Boolean
  // boundary. Reject it explicitly before a route could hide the contact.
  for (let i = 0; i < run.start; i++) {
    for (const j of groups[i]) {
      const patch = patches[j];
      requireRim(!patch.some((p, k) => segmentIntersection(end, cap, p, patch[(k + 1) % patch.length])),
        'Face touches another material region');
    }
  }
  return { cap, capClippedAtAxis: fraction < 1, tangent, terminalStart: run.start };
}

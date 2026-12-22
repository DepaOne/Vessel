// Selection indices are local to an immutable snapshot. Topology edits
// explicitly select their result or clear the selection.
export const emptySelection = { indices: [] };
export const allIndices = anchors => anchors.map((_, i) => i);
export const delta = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
export const plus = (p, d) => ({ x: p.x + d.x, y: p.y + d.y });

export function selectInside(anchors, start, end, initial = []) {
  const selected = new Set(initial);
  anchors.forEach((p, i) => {
    if (p.x >= Math.min(start.x, end.x) && p.x <= Math.max(start.x, end.x) &&
        p.y >= Math.min(start.y, end.y) && p.y <= Math.max(start.y, end.y)) selected.add(i);
  });
  return [...selected].sort((a, b) => a - b);
}

export function constrainAngle(d) {
  const length = Math.hypot(d.x, d.y);
  const increment = Math.PI / 4;
  const theta = Math.round(Math.atan2(d.y, d.x) / increment) * increment;
  const project = factor => Math.abs(factor) < 1e-12 ? 0 : length * factor;
  return { x: project(Math.cos(theta)), y: project(Math.sin(theta)) };
}

// Clamp the delta once for the entire group. The axis point never slides
// sideways, including with the right-side drawing preference switched off.
export function translate(anchors, indices, movement, radialLocked, lockRight) {
  let x = radialLocked ? 0 : movement.x;
  if (lockRight && x < 0) {
    for (const i of indices) x = Math.max(x, -Math.max(0, anchors[i].x));
  }
  const d = { x, y: movement.y };
  if (!indices.length || (!d.x && !d.y)) return anchors;
  const next = anchors.slice();
  for (const i of indices) {
    const p = anchors[i];
    next[i] = { ...p, ...plus(p, d) };
    if (p.c1) next[i].c1 = plus(p.c1, d);
    if (p.c2) next[i].c2 = plus(p.c2, d);
  }
  return next;
}

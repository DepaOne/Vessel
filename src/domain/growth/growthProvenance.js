// Attribute exposed return segments only to the directed growth patches
// BEFORE union. Neither the route nor the temporary exit is in this index.
// Per-axis bins keep the usual curved case local. Check support over each
// complete segment, including collinear runs split or joined by the Boolean.
const EPS = 1e-9;

export function traceReturn({ patches, groups }, source, bounds) {
  const width = bounds.maxX, height = bounds.maxY - bounds.minY;
  const axis = width > height ? 0 : 1;
  const origin = axis ? bounds.minY : 0;
  const bins = Array.from({ length: Math.ceil(Math.sqrt(patches.length)) }, () => []);
  const step = Math.max(width, height) / bins.length;
  const bin = value => Math.max(0, Math.min(bins.length - 1, Math.floor((value - origin) / step)));
  const corner = new Map();
  groups.forEach((group, i) => { if (group.length > 1) corner.set(group[1], i); });
  const seen = new Set();
  let visits = 0;
  patches.forEach((poly, index) => {
    for (let j = 0; j < poly.length; j++) {
      const p = poly[j], q = poly[(j + 1) % poly.length];
      // Directed strip sides touching an authored point cannot support
      // a positive-length return at full clearance.
      if (index < groups.length && (j === 0 || j === 1 || j === poly.length - 1)) continue;
      if (corner.has(index) && (j === poly.length - 2 || j === poly.length - 1)) continue;
      const entry = { p, q, index, visited: null };
      const last = bin(Math.max(p[axis], q[axis]) + EPS);
      for (let k = bin(Math.min(p[axis], q[axis]) - EPS); k <= last; k++) bins[k].push(entry);
    }
  });
  function match(a, b) {
    const x = b.x - a.x, y = b.y - a.y, length = Math.hypot(x, y);
    const project = p => ((p[0] - a.x) * x + (p[1] - a.y) * y) / length;
    const onLine = p => Math.abs((p[0] - a.x) * y - (p[1] - a.y) * x) <= EPS * length;
    const [u, v] = axis ? [a.y, b.y] : [a.x, b.x];
    const last = bin(Math.max(u, v));
    const spans = [];
    for (let k = bin(Math.min(u, v)); k <= last; k++) {
      for (const entry of bins[k]) {
        if (++visits > 4000000) return null;
        if (entry.visited === a) continue;
        entry.visited = a;
        const { p, q, index } = entry;
        if (!onLine(p) || !onLine(q)) continue;
        const from = Math.max(0, project(p)), to = Math.min(length, project(q));
        if (to - from > EPS) spans.push({ index, from, to });
      }
    }
    let end = 0;
    const contributors = [];
    for (const { index, from, to } of spans.sort((a, b) => a.from - b.from)) {
      if (from > end + EPS) return null;
      if (to <= end) continue;
      end = to;
      const cornerIndex = corner.get(index);
      if (cornerIndex !== undefined) {
        contributors.push({ cornerIndex, sources: source.slice(Math.max(0, cornerIndex - 1), cornerIndex + 1) });
      } else {
        const i = Math.min(index, source.length - 1);
        seen.add(i);
        contributors.push({ sourceSegmentIndex: i, authoredSource: source[i] });
      }
    }
    if (!contributors.length || end < length - EPS) return null;
    return contributors.length === 1 ? contributors[0] : { contributors };
  }
  return { match, solidified: () => source.map((_, i) => i).filter(i => !seen.has(i)) };
}

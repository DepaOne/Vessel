// Domain contours are in mm, radius x, construction y up. No sorting or
// tolerance grouping: extremal ties are exact in the represented geometry.
export function profileBounds(points) {
  if (!points?.length) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p.y)) return null;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY };
}

// 1c has already checked topology, clearance and signed area. Require its
// exact one-ring indexing contract before using vertex indices as evidence.
export function coversMaterial(boundary, exterior) {
  const { vertices, edges, rounding } = boundary || {};
  const n = exterior?.length;
  if (boundary?.closed !== true || boundary.orientation !== 'counterclockwise' ||
      boundary.units !== 'mm' || (boundary.rings && boundary.rings.length !== 1) ||
      !Number.isFinite(boundary.signedArea) || boundary.signedArea <= 0 ||
      !Array.isArray(vertices) || !Array.isArray(edges) || edges.length !== vertices.length ||
      !(n >= 3)) return false;
  const first = rounding ? rounding.first : n - 1;
  const last = rounding ? rounding.last : n;
  if (!Number.isInteger(first) || first < 1 || first >= n ||
      !Number.isInteger(last) || last <= first || last > vertices.length - 2) return false;
  if (rounding) {
    // Only the end of the verified exterior may have been cut back. The
    // surviving last edge must still lie on its recorded source segment.
    const a = exterior[first - 1], b = exterior[first], p = vertices[first];
    if (!p || !a || !b) return false;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / length;
    if (!(rounding.radius > 0 && first < rounding.outerCap && rounding.outerCap <= rounding.innerCap &&
        rounding.innerCap < last && t > 0 && t <= length + 1e-9) ||
        Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) > 1e-9 * length) return false;
  }
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i], e = edges[i];
    if (!Number.isFinite(p?.x) || p.x < 0 || !Number.isFinite(p.y) ||
        e?.from !== i || e.to !== (i + 1) % vertices.length) return false;
    if (i < (rounding ? first : n) && (p.x !== exterior[i].x || p.y !== exterior[i].y)) return false;
    const role = i < first ? 'exterior' : i < last ? 'rim-closure' :
      i === vertices.length - 1 ? 'axis-closure' : 'interior';
    if (e.role !== role) return false;
  }
  return vertices[0].x === 0 && vertices[vertices.length - 1].x === 0;
}

const position = (p, standingY) => ({ radius: p.x, y: p.y, z: standingY === null ? null : p.y - standingY });

// The two incident edges identify a join. Closures retain their own role
// and null source, adjacent authored edges retain their actual provenance.
function supportEdge(contour, index) {
  const { points, closed, edges, sources } = contour;
  if (!closed && (index < 0 || index >= points.length - 1)) return null;
  const edgeIndex = (index + points.length) % points.length;
  const edge = edges?.[edgeIndex];
  const authored = edge?.authoredSource ?? sources?.[edgeIndex];
  // The verified default generator traverses the exterior base and wall,
  // the cap, the inner wall and floor, then implicitly closes on the axis.
  const generatedRole = edgeIndex < 2 ? 'exterior' : edgeIndex < points.length - 3 ? 'rim-closure' :
    edgeIndex === points.length - 1 ? 'axis-closure' : 'interior';
  return {
    edgeIndex, role: edge?.role ?? (closed ? generatedRole : 'exterior'),
    sourceSegmentIndex: edge ? edge.sourceSegmentIndex : authored?.sourceSegmentIndex ?? null,
    authoredSource: authored ? { ...authored,
      ...(authored.sourcePointIndices && { sourcePointIndices: [...authored.sourcePointIndices] }) } : null
  };
}

export function vertexWitness(contour, vertexIndex) {
  return {
    ...position(contour.points[vertexIndex], contour.standingY), component: 0, vertexIndex,
    incoming: supportEdge(contour, vertexIndex - 1), outgoing: supportEdge(contour, vertexIndex)
  };
}

// An inclusive pair of indices describes every vertex and intervening edge,
// including the seam. A run starting at the seam remains first for labelling.
function runs(contour, coordinate, extreme, compact) {
  const { points, closed, standingY } = contour;
  const n = points.length, matched = i => points[i][coordinate] === extreme;
  const result = [];
  let limit = n;
  if (closed && matched(0)) while (limit > 1 && matched(limit - 1)) limit--;
  for (let i = 0; i < limit; i++) {
    if (!matched(i)) continue;
    const start = i === 0 && limit < n ? limit : i;
    while (i + 1 < limit && matched(i + 1)) i++;
    const a = points[start], b = points[i];
    const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    const run = { start, end: i, minY, maxY };
    if (compact) return [run];
    result.push({
      ...run, kind: start === i ? 'point' : 'run', wraps: start > i,
      minZ: standingY === null ? null : minY - standingY,
      maxZ: standingY === null ? null : maxY - standingY,
      first: vertexWitness(contour, start), last: vertexWitness(contour, i)
    });
  }
  return result;
}

export function measureExtrema(contour, bounds, compact) {
  const lowest = runs(contour, 'y', bounds.minY, compact);
  const highest = runs(contour, 'y', bounds.maxY, compact);
  const widest = runs(contour, 'x', bounds.maxX, compact);
  const { minY, maxY } = widest[0];
  const widestY = minY + (maxY - minY) / 2;
  return {
    support: { lowest: lowest[0].start, highest: highest[0].start, widest: widest[0].start },
    widestY, widestZ: contour.standingY === null ? null : widestY - contour.standingY,
    ...(!compact && { extrema: { lowest, highest, widest } })
  };
}

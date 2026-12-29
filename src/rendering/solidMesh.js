// Only verified open material has a known inside. Returns, narrow necks and
// ambiguous openings need less of the shader's approximate depth shading.
export function cavityStrength(m) {
  if (!m.material.available) return 0;
  if (m.interpretation === 'default') return 1;
  return !m.opening.available || m.diagnostics.annular || m.terminal.y < m.exterior.bounds.maxY ||
    m.opening.radius < m.material.bounds.maxX / 2 ? 0.45 : 1;
}

// Meridian indices, including any crease twins. The outgoing side of the
// inner shoulder belongs to the wall, the incoming side is still the rim.
// Boundary traversal and creasePath preserve vertex object identities.
export function insideSpan(path, boundary, cavity) {
  if (!cavity) return null;
  if (boundary) {
    const { vertices, edges, rounding } = boundary;
    const start = edges.find(edge => edge.role === 'interior')?.from;
    const end = edges.find(edge => edge.role === 'axis-closure')?.from;
    if (start === undefined || end === undefined) return null;
    const first = path.lastIndexOf(vertices[start]);
    const rim = rounding ? path.lastIndexOf(vertices[rounding.innerCap]) : first;
    return { rim, first, last: path.indexOf(vertices[end]), cavity };
  }
  // The verified default generator ends with inner shoulder, wall and
  // floor. Blend only on the descending inner half of a rounded cap.
  const last = path.length - 1, first = last - 2;
  let rim = first;
  while (rim > Math.ceil((first + 2) / 2) && path[rim - 1].y > path[rim].y) rim--;
  return { rim, first, last, cavity };
}

export function validInsideSpan(p, m) {
  const expected = cavityStrength(m);
  if (!expected) return p.solidSpan === null;
  const { rim, first, last, cavity } = p.solidSpan;
  const count = p.meshRings[0];
  if (cavity !== expected || ![rim, first, last].every(Number.isInteger) ||
      rim < 2 || rim > first || first >= last || (!m.rim.radiusMm && rim !== first)) return false;
  if (!p.ordered) return last === count - 1 && first === last - 2;
  if (last !== count - 2 && last !== count - 3) return false;
  if (p.roughness) return true;
  // The opening records cap edges in reverse traversal. Where known, its
  // last forward edge must end at this same inner shoulder after creasing.
  const edge = m.opening.closureEdgeIndices?.[0];
  const k = 2 * (edge + 1);
  return p.position[3 * last + 2] === 0 && (edge === undefined ||
    (p.position[3 * first + 2] === Math.fround(p.profile[k]) &&
      p.position[3 * first + 1] === Math.fround(Math.fround(p.profile[k + 1]) - p.frame.centerY)));
}

export function insideWeights(count, stride, span) {
  const weights = new Float32Array(count);
  if (span) {
    const { rim, first, last } = span;
    for (let i = rim; i < first; i++) weights[i] = (i - rim) / (first - rim);
    weights.fill(1, first, last + 1);
    for (let offset = stride; offset < count; offset += stride) weights.copyWithin(offset, 0, stride);
  }
  return weights;
}

// The lathe stores complete meridians side by side, including the seam.
// At azimuth zero the Z coordinate is radius. Integrate each independent
// contour once. Crease twins have zero length and descending edges add
// their true travel. Negative values disable marks on uncertain paths.
export function meridianLengths(positions, strides, sectors) {
  const lengths = new Float32Array(positions.length / 3);
  if (!strides || !Number.isInteger(sectors) || sectors < 3 ||
      strides.some(n => !Number.isInteger(n) || n < 2) ||
      strides.reduce((sum, n) => sum + n, 0) * (sectors + 1) !== lengths.length) {
    return lengths.fill(-1);
  }
  let start = 0;
  for (const stride of strides) {
    let distance = 0;
    for (let i = 1; i < stride; i++) {
      const k = (start + i) * 3;
      distance += Math.hypot(positions[k + 2] - positions[k - 1], positions[k + 1] - positions[k - 2]);
      lengths[start + i] = distance;
    }
    const end = start + (sectors + 1) * stride;
    for (let offset = start + stride; offset < end; offset += stride) {
      lengths.copyWithin(offset, start, start + stride);
    }
    start = end;
  }
  return lengths;
}

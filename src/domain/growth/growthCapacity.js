import { classifyOrderedCavity } from '../../utils/orderedCavityClassification';
import { calculateOrderedCavityCapacity } from '../../utils/orderedCavityCapacity';

// The solver fixes one sampled source. Identify a directed wet path and its
// crest by SOURCE features, never Boolean vertex or edge numbers. Multiple
// facets on a join and cuts splitting a strip are one feature. Losing a wet
// feature (e.g. the bottom of a closing foot channel) changes the branch.
function appendFeatures(tokens, edge, firstOnly = false) {
  const parts = edge.contributors ?? [edge];
  // The provenance walk is in material direction. The wet path reverses
  // both its edges and the contributors within a merged collinear edge.
  for (let i = parts.length - 1; i >= 0; i--) {
    const { cornerIndex, sourceSegmentIndex } = parts[i];
    const token = edge.role === 'rim-closure' ? 'rim' :
      Number.isInteger(cornerIndex) ? 'c' + cornerIndex :
        Number.isInteger(sourceSegmentIndex) ? (edge.role === 'interior' ? 'i' : 'e') + sourceSegmentIndex : null;
    if (token === null) return false;
    if (tokens.at(-1) !== token) tokens.push(token);
    if (firstOnly) break;
  }
  return parts.length > 0;
}

export function growthBranch(boundary, cavity, spill, sharp) {
  // Identify the *measured* end of the wet walk by its underlying source.
  // Fillets can consume several facets or meet at a single point. Neither
  // event changes the source branch. Keep every unrelated wet feature,
  // including a crest elsewhere on a returning lip.
  if (boundary.rounding && sharp) {
    const { first, last } = boundary.rounding;
    let stop = cavity.materialBoundaryEdgeIndices.at(-1);
    if (stop > last) stop += sharp.edges.length - boundary.edges.length;
    else if (stop >= first) {
      const cap = sharp.edges.findIndex(edge => edge.role === 'rim-closure');
      stop = sharp.vertices[cap].y > sharp.vertices[cap + 1].y ? cap : cap + 1;
    }
    const indices = [];
    for (let i = sharp.edges.length - 2; i >= stop; i--) indices.push(i);
    return growthBranch(sharp, { materialBoundaryEdgeIndices: indices }, { height: sharp.vertices[stop].y });
  }
  const { edges, vertices } = boundary;
  const wet = [], crest = [];
  // Tilting the same terminal face can move the crest between its ends.
  // That face still bounds the same liquid basin. Retain every wet wall
  // feature and the adjacent dry source, including those on returning lips.
  const cap = edges.findIndex(e => e.role === 'rim-closure');
  const stop = cavity.materialBoundaryEdgeIndices.at(-1);
  const onRim = cap > 0 && (stop === cap || stop === cap + 1);
  for (const i of cavity.materialBoundaryEdgeIndices) {
    if (onRim && i === cap) break;
    if (!appendFeatures(wet, edges[i])) return null;
  }
  if (onRim) {
    const dry = [];
    if (!appendFeatures(dry, edges[cap - 1], true)) return null;
    return 'axis/' + wet.join(',') + '/rim/' + dry[0];
  }
  // Continue the same reverse traversal from the opening. Include the
  // complete level run and the first dry edge, even across the ring seam.
  let cursor = edges[cavity.materialBoundaryEdgeIndices.at(-1)].from;
  for (let count = 0; count < edges.length; count++) {
    const edge = edges[(cursor + edges.length - 1) % edges.length];
    if (vertices[edge.from].y !== spill.height) {
      const dry = [];
      if (!appendFeatures(dry, edge, true)) return null;
      return 'axis/' + wet.join(',') + '/' + crest.join(',') + '/' + dry[0];
    }
    if (!appendFeatures(crest, edge)) return null;
    cursor = edge.from;
  }
  return null;
}

// Independent diagnostic only. In this restricted section the entire upper
// face walks radially outwards through one valley, then to the first crest
// of the rim. All exterior points before the rim are below that
// level. Revolving gives an annular spill surface with an obstructed centre,
// not the axis-to-crest disc required by 1d and 1e.
function annularEvidence({ vertices, edges, rounding }, tolerance) {
  const axis = edges.find(e => e.role === 'axis-closure');
  const cap = edges.find(e => e.role === 'rim-closure');
  if (!cap || !axis) return null;
  const axisY = vertices[axis.from].y;
  let stop = cap.to;
  if (rounding) {
    stop = rounding.last;
    for (let i = stop - 1; i >= rounding.first; i--) {
      if (vertices[i].y > vertices[stop].y) stop = i;
    }
  }
  const a = vertices[cap.from], b = vertices[stop];
  const spillY = Math.max(a.y, b.y);
  if (axisY - spillY <= tolerance || a.x - b.x <= tolerance ||
      (a.y !== b.y && Math.abs(a.y - b.y) <= tolerance)) return null;
  let standing = Infinity;
  for (const edge of edges) {
    const p = vertices[edge.from];
    standing = Math.min(standing, p.y);
    if (edge.role === 'exterior' && (p.x > a.x || spillY - p.y <= tolerance)) return null;
  }
  const outerRadius = a.y > b.y ? a.x : b.x;
  let cursor = axis.from, innerRadius = null, rising = false;
  while (cursor !== stop) {
    const edge = edges[(cursor + edges.length - 1) % edges.length];
    if (edge.role !== 'interior' && !(rounding && edge.role === 'rim-closure')) return null;
    const p = vertices[cursor], q = vertices[edge.from];
    if (q.x < p.x || (rising && q.y < p.y)) return null;
    if (q.y > p.y) rising = true;
    if (edge.from !== stop && Math.abs(q.y - spillY) <= tolerance) return null;
    if (p.y > spillY && q.y < spillY) {
      innerRadius = p.x + (q.x - p.x) * ((p.y - spillY) / (p.y - q.y));
    }
    cursor = edge.from;
  }
  if (!(innerRadius > tolerance && outerRadius - innerRadius > tolerance)) return null;
  return { spillY, spillZ: spillY - standing, axisY, axisZ: axisY - standing, innerRadius, outerRadius };
}

// Only the validated physical section enters these stages. In particular
// neither the construction envelope nor a provisional exit supplies a crest.
export function classifyGrowth(result, options = {}, sharp) {
  const { material, exterior, growth } = result;
  const topology = growth?.topology;
  const refusal = material.status !== 'supported' ? 'validated-material-required' :
    topology?.sealed ? 'sealed-opening' : topology?.holes ? 'multiple-material-rings' :
      topology?.axisEdges !== 1 ? 'multiple-or-missing-axis-attachments' : null;
  const classification = classifyOrderedCavity({
    status: refusal ? 'unsupported' : 'supported',
    section: { material: { ...material, state: material.status }, exterior }
  }, options.classification);
  const { cavity, opening, spill } = classification.section;
  const reason = refusal ?? classification.diagnostics.reason;
  const details = { ...classification.diagnostics, reason, stats: classification.stats,
    surroundingSpace: classification.surroundingSpace };
  const output = {
    cavity: { ...cavity, status: classification.status, reason },
    opening: { ...opening, status: opening.state, reason },
    spill: { ...spill, status: spill.state, reason },
    capacity: { status: 'unavailable', reason, brimMl: null, usableMl: null },
    fill: { status: 'unavailable', height: null, volumeMl: null },
    branch: null, diagnostics: { classification: details }
  };
  if (classification.status !== 'resolved') {
    if (reason === 'no-positive-axis-accessible-basin') {
      details.annulus = annularEvidence(material.boundary, options.classification?.lengthTolerance ?? 1e-8);
    }
    return output;
  }

  output.branch = growthBranch(material.boundary, cavity, spill, sharp);
  output.cavity.boundary = { ...cavity.boundary, edges: cavity.boundary.edges.map(edge => {
    const source = material.boundary.edges[edge.materialEdgeIndex];
    return { ...edge, authoredSource: source?.authoredSource ?? null, cornerIndex: source?.cornerIndex ?? null,
      ...(source?.sources && { sources: source.sources }),
      ...(source?.contributors && { contributors: source.contributors }) };
  }) };
  if (options.capacity !== undefined && (!options.capacity ||
      typeof options.capacity !== 'object' || Array.isArray(options.capacity))) {
    output.capacity = { ...output.capacity, status: 'invalid-input', reason: 'invalid-capacity-options' };
    return output;
  }
  const integrated = calculateOrderedCavityCapacity(classification, options.capacity);
  output.diagnostics.capacity = { ...integrated.diagnostics, stats: integrated.stats };
  output.capacity = { status: integrated.status, ...integrated.section.capacity };
  output.cavity.capacityAvailable = integrated.status === 'resolved';
  output.fill = { status: integrated.fill.state, ...integrated.fill };
  return output;
}

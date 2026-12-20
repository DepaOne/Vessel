// Synthetic Stage 2C.2b.3a inputs. Physical radii and elevations in millimetres.
export function underside(z, waist = false) {
  const wall = waist ? [[32, 12], [26, 30], [32, 48]] : [];
  return [[0, z], [32, 0], ...wall, [32, 60]].map(([x, y]) => ({ x, y: y - Math.min(0, z) }));
}

export function inward(z, q) {
  return [[0, z], [32, 0], [32, 60], [20, 60 + q]].map(([x, y]) => ({ x, y }));
}

export function sampleDesign(points) {
  return {
    id: 'test',
    profile: { kind: 'sampled', sectionKind: 'complete-exterior', points },
    dimensions: {
      height: Math.max(...points.map(p => p.y)), diameter: 64,
      thickness: 3, rimRadius: 0, fillLevel: 90, volume: 100, volumeMode: 'usable'
    }
  };
}

export function editableDesign(points) {
  const { id, dimensions, profile: { sectionKind } } = sampleDesign(points);
  const anchors = points.map(({ x, y }, i) => ({ id: 'a' + i, x, y: dimensions.height - y }));
  const segments = anchors.slice(1).map((anchor, i) => ({
    id: 's' + i, from: anchors[i].id, to: anchor.id, type: 'line'
  }));
  const editor = { anchors, segments, sectionKind, mirror: true, lockRight: true };
  return { id, dimensions, profile: { kind: 'bezier', editor, sectionKind } };
}

export function smoothWaist(z) {
  const design = editableDesign(underside(z, true));
  const { anchors, segments } = design.profile.editor;
  anchors[2].c2 = { x: 32, y: 42 };
  anchors[3].c1 = { x: 26, y: 36 };
  anchors[3].c2 = { x: 26, y: 24 };
  anchors[4].c1 = { x: 32, y: 18 };
  segments[2].type = segments[3].type = 'cubic';
  return design;
}

// Independent check on a classified CCW polygon. Descending edges subtract.
export function signedVolumeMl({ vertices, edges }) {
  return Math.PI / 3000 * edges.reduce((sum, { from, to }) => {
    const a = vertices[from], b = vertices[to];
    return sum + (b.y - a.y) * (a.x ** 2 + a.x * b.x + b.x ** 2);
  }, 0);
}

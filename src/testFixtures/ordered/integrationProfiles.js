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

// Stage 3a.5 physical bounds controls. Keep the authored coordinates independent
// of the dimensions used to construct each instance.
const shoulder = [[0, 0], [20, 0], [20, 60], [40, 60]];
const measurementProfiles = {
  flare: [[0, 0], [32, 0], [40, 60]],
  downWall: [...shoulder, [40, 20]],
  lowerReturn: [...shoulder, [40, 0], [30, 0]],
  slopingReturn: [...shoulder, [30, 0]],
  shelf: [...shoulder, [40, 3], [30, 3]],
  wideFoot: [[0, 0], [43, 0], [43, 10], [20, 10], [20, 60], [40, 60], [40, 25]],
  twoCrests: [[0, 0], [10, 0], [10, 60], [20, 60], [30, 40], [40, 57], [50, 40]]
};

export function measurementDesign(name, dimensions = {}, editable = false) {
  const points = measurementProfiles[name].map(([x, y]) => ({ x, y }));
  const design = editable ? editableDesign(points) : sampleDesign(points);
  design.dimensions = { ...design.dimensions, diameter: 2 * Math.max(...points.map(p => p.x)), ...dimensions };
  return design;
}

export function bowlDesign(count, editable = false) {
  const points = Array.from({ length: count }, (_, i) => {
    const u = i / (count - 1);
    return { x: 40 * u, y: 40 * u * u };
  });
  const design = editable ? editableDesign(points) : sampleDesign(points);
  design.dimensions = { ...design.dimensions, diameter: 80, thickness: 2 };
  return design;
}

// The original drawing was unavailable. This synthetic curved wall has
// 192 points and a short upright rim. Its foot width was chosen to match
// the reported working volume at the reported finished dimensions.
export function volumeBranchVessel(rim) {
  const height = 276.53571, diameter = 193.69124, foot = 0.4763148812;
  const points = [{ x: 0, y: 0 }];
  for (let i = 0; i < 190; i++) {
    const t = i / 189;
    const x = diameter / 2 * (foot + (1 - foot) * Math.sin(Math.PI * t));
    points.push({ x, y: (height - 10) * t });
  }
  points.push({ x: points.at(-1).x, y: height });
  const { id, profile } = sampleDesign(points);
  return { id, profile, preferences: { preserveProfileProportions: true },
    dimensions: { height, diameter, thickness: 10, fillLevel: 90, volume: 1000, volumeMode: 'usable', ...rim } };
}

// Independent check on a classified CCW polygon. Descending edges subtract.
export function signedVolumeMl({ vertices, edges }) {
  return Math.PI / 3000 * edges.reduce((sum, { from, to }) => {
    const a = vertices[from], b = vertices[to];
    return sum + (b.y - a.y) * (a.x ** 2 + a.x * b.x + b.x ** 2);
  }, 0);
}

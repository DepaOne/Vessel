import { exteriorMeasurements, sampleOrderedEditorPoints } from '../../utils/orderedExternalProfile';
import { editableDesign, inward, smoothWaist, underside } from './integrationProfiles';
import { curvedRecessEditor } from './profiles';

// Reuse the integration fixtures' conversion from physical mm to drawing mm.
const editor = points => editableDesign(points).profile.editor;
const outline = pairs => editor(pairs.map(([x, y]) => ({ x, y })));

// These presets already include handles in the editor's y-down coordinates.
function drawing(points) {
  const anchors = points.map((point, i) => ({ ...point, id: 'a' + i }));
  const segments = anchors.slice(1).map((anchor, i) => ({
    id: 's' + i, from: anchors[i].id, to: anchor.id,
    type: anchors[i].c2 && anchor.c1 ? 'cubic' : 'line'
  }));
  return { anchors, segments, sectionKind: 'complete-exterior', mirror: true, lockRight: true };
}

// Identical plate faces, with an 8 mm projection under a 6 mm wide root.
const plate = foot => outline([[0, 8], [36, 8], ...foot, [42, 8], [60, 8], [77, 11], [92, 18]]);

function roundedPlate() {
  const { anchors } = plate([[36, 3], [39, 0], [42, 3]]);
  // Two editable quarter-circle cubics, tangent to the sides at y = 3 mm.
  const handle = 4 * (Math.SQRT2 - 1); // 4/3 × 3 mm × tan(π/8)
  anchors[2].c2 = { x: 36, y: anchors[2].y + handle };
  anchors[3].c1 = { x: 39 - handle, y: anchors[3].y };
  anchors[3].c2 = { x: 39 + handle, y: anchors[3].y };
  anchors[4].c1 = { x: 42, y: anchors[4].y + handle };
  return drawing(anchors);
}

// Drawing coordinates reconstructed from the profile grid and handles in the
// two review screenshots. The lip's incoming handle is to the right of its tip.
export const examples = [
  { id: 'rolled-lip', name: 'A · Rolled returning lip', defaultThickness: 4.3, model: drawing([
    { x: 0, y: 75.83 }, { x: 32, y: 75.83 },
    { x: 32, y: 15.83, c2: { x: 16, y: 9.63 } },
    { x: 37.26, y: 0, c1: { x: 47.36, y: -15.595 } }
  ]) },
  { id: 'deep-crown', name: 'B · Deep central recess', defaultThickness: 10, model: drawing([
    { x: 0, y: 3.6, c2: { x: 12, y: 3.6 } },
    { x: 30, y: 59, c1: { x: 24, y: 59 } },
    { x: 36, y: 59, c2: { x: 43, y: 59 } },
    { x: 46, y: 51, c1: { x: 46, y: 56 } }, { x: 46, y: 0 }
  ]) },
  { id: 'outward-return', name: 'Outward & downward tip', defaultThickness: 4.3, model: drawing([
    { x: 0, y: 75.83 }, { x: 32, y: 75.83 },
    { x: 32, y: 15.83, c2: { x: 16, y: 9.63 } },
    { x: 42, y: 0, c1: { x: 37, y: -15.595 } }
  ]) },
  { id: 'rim-collision', name: 'Returning lip · wall collision', defaultThickness: 4.5,
    model: outline([[0, 0], [32, 0], [32, 60], [24, 60], [24, 40]]) },
  { id: 'cylinder', name: 'Straight cylinder', model: editor(underside(0)) },
  { id: 'beaker', name: 'Tapered beaker', model: outline([[0, 0], [32, 0], [40, 60]]) },
  { id: 'recess', name: 'Recessed foot', model: editor(underside(6)) },
  { id: 'projection', name: 'Projecting convex base', model: editor(underside(-6)) },
  { id: 'bowl', name: 'Shallow bowl', model: drawing([
    { x: 0, y: 26 }, { x: 16, y: 26, c2: { x: 39, y: 26 } },
    { x: 62, y: 0, c1: { x: 54, y: 16 } }
  ]) },
  { id: 'plate', name: 'Plate with foot ring', model: outline([
    [0, 4], [34, 4], [37, 0], [45, 0], [48, 4], [64, 6], [85, 14]
  ]) },
  { id: 'waist', name: 'Waisted vessel', model: smoothWaist(0).profile.editor },
  // The bulbous vessel from orderedCavityClassification.test.js.
  { id: 'vase', name: 'Narrow-neck vase', model: outline([
    [0, 0], [25, 0], [40, 20], [40, 45], [12, 70], [12, 80]
  ]) },
  { id: 'ascending', name: 'Ascending inward rim', model: editor(inward(0, 8)) },
  { id: 'horizontal', name: 'Horizontal inward rim', model: editor(inward(0, 0)) },
  { id: 'descending', name: 'Descending inward rim', model: editor(inward(0, -8)) },
  // The 3a.4 control has material both above and below the authored exterior.
  { id: 'return', name: 'Lower returning outer wall', model: outline([
    [0, 0], [20, 0], [20, 60], [40, 60], [40, 0], [30, 0]
  ]) },
  { id: 'sharp', name: 'Smooth cubic from a sharp foot', model: drawing([
    { x: 0, y: 60 }, { x: 32, y: 60, c2: { x: 24, y: 40 } },
    { x: 32, y: 0, c1: { x: 24, y: 20 } }
  ]) },
  { id: 'curved', name: 'Curved recessed base', model: drawing(curvedRecessEditor.anchors) },
  { id: 'plate-rect', name: 'Plate · rectangular foot 6 × 8 mm', defaultThickness: 3, foot: ['a1', 'a4'], model: plate([[36, 0], [42, 0]]) },
  { id: 'plate-taper', name: 'Plate · tapered foot', defaultThickness: 3, foot: ['a1', 'a4'], model: plate([[37, 0], [41, 0]]) },
  { id: 'plate-round', name: 'Plate · rounded foot', defaultThickness: 3, foot: ['a1', 'a5'], model: roundedPlate() },
  // Narrow neck and collapsing cavity from the directed growth study.
  { id: 'growth-neck', name: 'Narrow opening · 2 mm radius', defaultThickness: 3, model: outline([
    [0, 0], [20, 0], [20, 40], [2, 60], [2, 80]
  ]) },
  { id: 'growth-collapse', name: 'Constricted waist · 3 mm radius', defaultThickness: 3, model: outline([
    [0, 0], [30, 0], [30, 20], [3, 30], [30, 40], [30, 60]
  ]) }
];

export function growthDesign(id, thickness) {
  const { model: editor, defaultThickness } = examples.find(example => example.id === id);
  const { relative, diameter } = exteriorMeasurements(sampleOrderedEditorPoints(editor.anchors));
  return {
    id: 'test', profile: { kind: 'bezier', sectionKind: 'complete-exterior', editor },
    dimensions: { height: relative.absoluteHeight, diameter, thickness: thickness ?? defaultThickness ?? 3,
      rimRadius: 0, fillLevel: 90, volumeMode: 'usable', volume: 100 }
  };
}

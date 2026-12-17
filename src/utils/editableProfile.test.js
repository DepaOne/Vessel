import { createEditorModel, sampleEditorProfile } from './editableProfile';
import { getProfileBounds } from './profileDimensions';

test('fits saved curves to changed dimensions without losing handles', () => {
  const original = { anchors: [{ x: 0, y: 0, c2: { x: 10, y: 20 } }, { x: 50, y: 100, c1: { x: 40, y: 80 } }], mirror: true, lockRight: false };
  const fitted = createEditorModel(null, original, 200, 200);
  expect(fitted.anchors[0].c2).toEqual({ x: 20, y: 40 });
  expect(fitted.anchors[1].c1).toEqual({ x: 80, y: 160 });
  expect(fitted.lockRight).toBe(false);
  expect(original.anchors[0].c2).toEqual({ x: 10, y: 20 });
});

test('legacy sampled profiles reopen without changing their shape', () => {
  const points = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 30, y: 100 }];
  const model = createEditorModel(points, null, 100, 80);
  expect(sampleEditorProfile(model.anchors)).toEqual(points);
});

test('default profile is editable and degenerate drafts are rejected', () => {
  const model = createEditorModel(null, null, 100, 80);
  expect(getProfileBounds(sampleEditorProfile(model.anchors))).toEqual({ minX: 0, minY: 0, width: 40, height: 100 });
  expect(sampleEditorProfile([])).toBeNull();
  expect(sampleEditorProfile([{ x: 0, y: 0 }, { x: 0, y: 100 }])).toBeNull();
});

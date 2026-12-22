/** @jest-environment node */
import { createEditHost } from './editHost';
import { readProject } from '../utils/wareDocument';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import defaultFile from '../testFixtures/step0/default.json';

beforeAll(installTestGrowth);
function project(kind, changes = {}) {
  const doc = readProject(defaultFile).document;
  const active = doc.designs[doc.placements[0].designId];
  const { dimensions, profile } = growthDesign('cylinder', 6);
  if (kind !== 'default') active.profile = profile;
  active.dimensions = { ...dimensions, rimRadius: 1.5, ...changes };
  doc.version = 'rimMode' in changes ? 2 : 1;
  if ('rimRoundness' in changes) {
    doc.version = 3;
    delete active.dimensions.rimRadius;
  }
  const host = createEditHost({ document: doc });
  host.measure();
  return { host, active };
}

test.each(['default', 'ordered'])('%s legacy radius becomes an equivalent percentage and survives Save, Undo and reopen', async kind => {
  for (const changes of [{}, { rimMode: 'horizontal' }]) {
    const { host, active } = project(kind, changes);
    const previous = deriveDesignGeometry(active);
    const initial = host.getSnapshot();
    expect(initial).toMatchObject({ undoCount: 0, error: null, design: { profile: active.profile,
      dimensions: { rimRoundness: 50 } } });
    expect(initial.design.dimensions).not.toHaveProperty('rimRadius');
    expect(active.dimensions.rimRadius).toBe(1.5);
    const after = deriveDesignGeometry(initial.design);
    expect(after.material.profile ?? after.material.contours).toEqual(previous.material.profile ?? previous.material.contours);
    expect(after.capacity.brimMl).toBe(previous.capacity.brimMl);
    host.edit('wallThickness', 10);
    expect(host.getSnapshot().measurements.rim.radiusMm).toBe(2.5);
    host.edit('rimRoundness', 100);
    expect(host.getSnapshot().measurements.rim.radiusMm).toBe(5);
    host.edit('wallThickness', 6);
    expect(host.getSnapshot().measurements.rim.radiusMm).toBe(3);
    host.undo();
    expect(host.getSnapshot().measurements.rim.radiusMm).toBe(5);
    host.redo();
    expect(host.getSnapshot().measurements.rim.radiusMm).toBe(3);
    host.edit('rimRoundness', 33.123456789);
    const { document } = await host.saveSnapshot();
    expect(document.version).toBe(3);
    const saved = JSON.parse(JSON.stringify(document));
    expect(saved.designs[active.id].dimensions).not.toHaveProperty('rimRadius');
    expect(host.beginOpen().complete(saved)).toBe(true);
    host.measure();
    expect(host.getSnapshot().design.dimensions.rimRoundness).toBe(33.123456789);
    host.edit('wallThickness', 4);
    expect(host.getSnapshot().measurements.rim.radiusMm).toBeCloseTo(2 * 33.123456789 / 100, 12);
    host.dispose();
  }
});

test.each(['default', 'ordered'])('%s preserves the old angled rim until an explicit wall edit', kind => {
  const { host, active } = project(kind, { rimMode: 'custom', rimAngle: 60, rimRadius: 3 });
  const previous = host.getSnapshot();
  expect(previous.design).toEqual(active);
  expect(previous.measurements.material.height).toBeCloseTo(51.80385, 5);
  host.edit('wallThickness', 10);
  expect(host.getSnapshot()).toMatchObject({ error: null, design: { dimensions: { rimRoundness: 100 } },
    measurements: { material: { height: 60 }, rim: { radiusMm: 5 } } });
  host.undo();
  expect(host.getSnapshot().design).toEqual(active);
  host.dispose();
});

test.each(['default', 'ordered'])('%s scrubbing a steep cut stops above zero if a longer flat would hit the floor', kind => {
  const { host } = project(kind, { height: 10, rimMode: 'custom', rimAngle: 60, rimRoundness: 100 });
  const drag = host.beginGesture('rimRoundness', true);
  drag.input(0);
  drag.end();
  const { design, error, undoCount } = host.getSnapshot();
  expect(error).toBeNull();
  const limit = design.dimensions.rimRoundness;
  expect(limit).toBeGreaterThan(80);
  expect(limit).toBeLessThan(95);
  expect(undoCount).toBe(1);
  host.edit('rimRoundness', limit - 0.00001);
  expect(host.getSnapshot().error).toBeTruthy();
  expect(host.getSnapshot().design).toBe(design);
  host.undo();
  const quick = host.beginGesture('rimRoundness', true);
  quick.input(0);
  quick.input(0.5);
  quick.end();
  expect(host.getSnapshot().design.dimensions.rimRoundness).toBeCloseTo(limit + 0.5, 7);
  host.dispose();
});

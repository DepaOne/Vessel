import { loadManifold } from '../../src/execution/loadManifold';
import { solvePhysicalSize } from '../../src/domain/dimensionSolve';
import { applyProfileResize, editPhysicalDesign, previewProfileResize } from '../../src/domain/physicalParameterEditing';
import { equalSnapshot } from '../../src/domain/geometryOwnership';
import { ownDesign } from '../../src/execution/protocol';
import { createWorkerTransport } from '../../src/execution/workerTransport';
import { createEditHost } from '../../src/execution/editHost';
import { bowlDesign, measurementDesign, sampleDesign, smoothWaist, underside }
  from '../../src/testFixtures/ordered/integrationProfiles';
import { parity } from './parity';
import { delay, instrument, now, summary } from './timing';

const assert = (passed, message) => { if (!passed) throw new Error(message); };
const fixtures = {
  straight: sampleDesign(underside(0)), flare: measurementDesign('flare'), curved: smoothWaist(6),
  bowl257: bowlDesign(257), bowl1025: bowlDesign(1025), bowl4999: bowlDesign(4999)
};
const solve = (workingMl, sourceRevision = 1) => ({
  context: 'candidate', operation: 'solve', intent: { workingMl }, sourceRevision
});
const heap = () => {
  window.gc?.();
  return performance.memory?.usedJSHeapSize;
};

async function lifetime() {
  const samples = [], retained = [heap()];
  let starts = 0, retirements = 0;
  for (let i = 0; i < 20; i++) {
    const host = instrument();
    try {
      const { result, startup } = await host.execute(fixtures.curved, solve(225));
      assert(result.ok, result.reason);
      samples.push({ startup });
    } finally { host.dispose(); }
    const stats = host.stats();
    starts += stats.starts;
    retirements += stats.retirements;
    assert(starts === retirements && stats.disposed && !stats.running, 'Unbalanced lifetime');
    await delay(10);
    if (i === 0 || i === 9 || i === 19) retained.push(heap());
  }
  return { starts, retirements, retained, forcedGC: !!window.gc,
    firstReady: samples[0].startup, subsequent: summary(samples.slice(1)) };
}

async function solveCosts(host) {
  const table = {};
  let revision = 0;
  await host.execute(fixtures.flare, { operation: 'measure' });
  for (const [name, fixture] of Object.entries(fixtures)) {
    const count = name === 'bowl4999' ? 5 : name === 'bowl1025' ? 10 : 30;
    const design = ownDesign(fixture);
    const cold = await host.execute(design, solve(224, ++revision));
    assert(cold.sourceSent && cold.result.ok, name + ' first source');
    const samples = [], synchronous = [];
    for (let i = -2; i < count; i++) {
      const options = solve(225 + i / 20, revision);
      const answer = await host.execute(design, options);
      assert(!answer.sourceSent && answer.result.ok && answer.result.stats.preparations === 0,
        name + ' resident request');
      if (i >= 0) samples.push(answer.times);
    }
    // Time the original domain operation separately in the same browser.
    for (let i = -2; i < count; i++) {
      const input = { workingMl: 225 + i / 20 };
      const start = now();
      const result = solvePhysicalSize(design, input);
      const elapsed = now() - start;
      assert(result.ok, result.reason);
      if (i >= 0) synchronous.push({ elapsed });
    }
    table[name] = { firstSource: cold.times, resident: summary(samples), synchronous: summary(synchronous) };
  }
  return table;
}

async function manualCosts(host) {
  const draft = ownDesign(fixtures.curved);
  const previews = [], applies = [], domain = [];
  for (let i = -2; i < 30; i++) {
    const options = { context: 'draft', sourceRevision: 100, lockedWorkingMl: 135 + i / 20 };
    const preview = await host.execute(draft, { ...options, operation: 'draft', phase: 'preview' });
    const { height, diameter } = preview.result.patch.dimensions;
    const applied = await host.execute(draft, { ...options, operation: 'apply', intent: { proposedSize: { height, diameter } } });
    const start = now();
    const direct = previewProfileResize(draft, options);
    const mid = now();
    const accepted = applyProfileResize(draft, direct, options);
    const end = now();
    assert(accepted.ok && applied.result.ok && equalSnapshot(accepted.design.dimensions, applied.result.patch.dimensions) &&
      equalSnapshot(direct.measurements, preview.result.measurements) &&
      equalSnapshot(accepted.measurements, applied.result.measurements), 'Manual verification mismatch');
    if (i >= 0) {
      previews.push(preview.times);
      applies.push(applied.times);
      domain.push({ preview: mid - start, apply: end - mid });
    }
  }
  return { previews: summary(previews), applies: summary(applies), synchronous: summary(domain) };
}

async function contention() {
  const rows = {};
  for (const [name, fixture, heavy, graceMs, count] of [
    ['drain', fixtures.bowl4999, false, 5000, 5],
    ['retire', fixtures.bowl4999, true, 16, 5],
    ['grace', fixtures.curved, false, 16, 10],
    ['immediate', fixtures.curved, false, 0, 10]
  ]) {
    const samples = [];
    let preemptions = 0;
    for (let i = 0; i < count; i++) {
      const host = instrument(graceMs);
      try {
        await host.execute(fixture, solve(220));
        await host.block(fixture, heavy);
        const final = await host.execute(fixtures.curved, solve(225, 2));
        const direct = solvePhysicalSize(fixtures.curved, { workingMl: 225 });
        assert(final.result.ok && equalSnapshot(final.result.measurements, direct.measurements) &&
          host.stats().obsoleteDeliveries === 0, 'Protected final mismatch');
        preemptions += host.stats().preemptions;
        samples.push({ queueToStart: final.times.submitToPost + final.times.postToStarted,
          execution: final.times.worker, releaseToVerified: final.times.elapsed });
      } finally { host.dispose(); }
    }
    rows[name] = { preemptions, ...summary(samples) };
  }
  return rows;
}

// Time actual host acceptance, including the default 120 ms draft timer.
// Repeated changes stay in one local draft until the explicitly approved Apply.
async function hostChecks() {
  const design = fixtures.curved;
  let settled, lastStats;
  const host = createEditHost({ design, createTransport: () => createWorkerTransport({
    observe: message => { if (message.type === 'reply') lastStats = message.result.stats; }
  }),
    onChange: state => { if (!state.pending) settled?.(state); } });
  function perform(action) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Host timeout')), 5000);
      settled = state => {
        clearTimeout(timer);
        settled = null;
        if (state.error) reject(new Error(state.error));
        else resolve(state);
      };
      action();
    });
  }
  try {
    const expected = editPhysicalDesign(design, { type: 'set-parameter', designId: design.id,
      parameter: 'height', value: 100 });
    const actual = await perform(() => {
      const gesture = host.beginGesture('height');
      for (let value = 65; value < 100; value++) gesture.input(value);
      gesture.end(100);
    });
    assert(actual.undoCount === 1 && equalSnapshot(actual.design, expected.design) &&
      equalSnapshot(actual.measurements, expected.measurements), 'Gesture verification');
    await perform(() => host.undo());
    const locked = await perform(() => host.edit('lockVolume', true));
    const draft = host.beginDraft();
    const samples = [];
    let preview;
    for (let i = 1; i <= 30; i++) {
      const model = smoothWaist(6 + i / 25);
      const start = now();
      const state = await perform(() => draft.change(model));
      samples.push({ elapsed: now() - start });
      preview = state.preview;
      assert(preview?.freshness === 'current' && equalSnapshot(state.draft, model), 'Free draft mismatch');
    }
    const start = now();
    const accepted = await perform(() => draft.apply(preview));
    const elapsed = now() - start;
    assert(accepted.undoCount === 1 && accepted.lockedWorkingMl === locked.lockedWorkingMl &&
      equalSnapshot(accepted.measurements, preview.measurements), 'Compensation approval mismatch');
    const read = await perform(() => host.measure());
    assert(lastStats.preparations === 0 && lastStats.derivations === 0 &&
      equalSnapshot(accepted.measurements, read.measurements), 'Apply cache acknowledgement');
    return { gestureHeight: actual.measurements.material.height, draft: summary(samples), apply: elapsed,
      readAfterApply: lastStats };
  } finally { host.dispose(); }
}

// Simulate a native worker disappearing without sending an error event.
async function recovery() {
  let interrupted = false;
  const host = createEditHost({ design: fixtures.curved, timeoutMs: 1000,
    createTransport() {
      const transport = createWorkerTransport({ observe(message) {
        if (!interrupted && message.type === 'started') {
          interrupted = true;
          transport.dispose();
        }
      } });
      return transport;
    }
  });
  try {
    host.edit('height', 100);
    const start = now();
    while (host.getSnapshot().pending && now() - start < 5000) await delay(10);
    const state = host.getSnapshot(), stats = host.stats();
    assert(interrupted && stats.retries === 1 && stats.starts === 2 && !state.pending &&
      !state.error && state.undoCount === 1 && state.measurements.material.height === 100, 'Worker recovery');
    return stats;
  } finally { host.dispose(); }
}

async function benchmark() {
  await loadManifold();
  const lifecycle = await lifetime();
  const host = instrument();
  const report = { browser: navigator.userAgent, lifecycle };
  try {
    report.costs = await solveCosts(host);
    report.manual = await manualCosts(host);
    report.parity = await parity(host.run);
    report.persistent = host.stats();
    assert(report.persistent.starts === 1 && !report.persistent.retries, 'Unexpected worker replacement');
  } finally { host.dispose(); }
  report.contention = await contention();
  report.host = await hostChecks();
  report.recovery = await recovery();
  return report;
}

const send = result => fetch('/report', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result)
});
benchmark().then(send, error => send({ error: String(error.stack || error) }));

import { solvePhysicalSize } from '../../src/domain/dimensionSolve';
import { editPhysicalDesign } from '../../src/domain/physicalParameterEditing';
import { deriveDesignGeometry } from '../../src/domain/deriveDesignGeometry';
import { equalSnapshot } from '../../src/domain/geometryOwnership';
import { createSyncTransport } from '../../src/execution/syncTransport';
import { createScheduler } from '../../src/execution/scheduler';
import { createJob } from '../../src/execution/protocol';
import { readProject } from '../../src/utils/wareDocument';
import defaultFile from '../../src/testFixtures/step0/default.json';
import legacyFile from '../../src/testFixtures/step0/legacy.json';
import { bowlDesign, inward, measurementDesign, sampleDesign, smoothWaist, underside }
  from '../../src/testFixtures/ordered/integrationProfiles';

const same = (actual, expected, label) => {
  if (!equalSnapshot(actual, expected)) throw new Error('Browser parity failed for ' + label);
};

export async function parity(run) {
  const sync = createScheduler({ createTransport: createSyncTransport });
  const counts = { trials: 0, sweep: 0, verified: 0, rejected: 0 };
  const straight = sampleDesign(underside(0));
  const flare = measurementDesign('flare');
  let revision = 0, source;
  async function check(design, options) {
    if (design.profile !== source) { source = design.profile; revision++; }
    const job = createJob(design, { ...options, session: 'parity', requestId: 10000 + ++counts.trials,
      sourceRevision: revision, geometryRevision: revision, publicationRevision: revision });
    const worker = (await run(job)).result;
    const local = await new Promise(resolve => sync.submit(job, resolve));
    const label = counts.trials + ' ' + JSON.stringify(options);
    for (const key of ['ok', 'reason', 'measurements', 'patch', 'lockedWorkingMl', 'residuals',
      'requestedWorkingMl', 'achievedWorkingMl', 'brimMl', 'constraints', 'evaluations',
      'stage', 'method', 'base', 'diagnostics']) same(worker[key], local[key], label + ' ' + key);
    if (worker.transportFailure || local.transportFailure) throw new Error('Delivery failure ' + label);
    same(Object.isFrozen(worker), true, label + ' refreeze');
    // Also compare to the public domain functions, independently of the shared executor.
    const direct = options.operation === 'measure'
      ? { ok: true, reason: null, measurements: deriveDesignGeometry(design).physicalMeasurements, design }
      : options.operation === 'edit' ? editPhysicalDesign(design, options.intent, options)
        : solvePhysicalSize(design, options.intent, options);
    for (const key of ['ok', 'reason', 'measurements']) same(worker[key], direct[key], label + ' domain ' + key);
    same(worker.patch?.dimensions, direct.design?.dimensions, label + ' exact dimensions');
    if (!worker.ok) counts.rejected++;
    return worker;
  }

  try {
    const section = name => measurementDesign(name);
    const profiles = [straight, flare, ...['lowerReturn', 'downWall', 'slopingReturn', 'shelf',
      'wideFoot', 'twoCrests'].map(section), ...[8, 0, -8, -21.6887].map(q => sampleDesign(inward(0, q)))];
    const solve = (design, intent, extra) => check(design, { operation: 'solve', context: 'candidate', intent, ...extra });
    for (const design of profiles) {
      for (const height of [30, 45, 60, 75, 90, 100, 130]) {
        for (const diameter of [40, 55, 64, 80, 95, 110, 140]) {
          counts.sweep++;
          if ((await solve(design, { height, diameter })).ok) counts.verified++;
        }
      }
    }
    same(counts.verified, 588, 'growth sweep');
    for (const file of [defaultFile, legacyFile]) {
      const { document } = readProject(file);
      const design = document.designs[document.placements[0].designId];
      await check(design, { operation: 'measure' });
      await check({ ...design, dimensions: { ...design.dimensions, fillLevel: 80 } }, { operation: 'measure' });
      await solve(design, { height: 110 });
    }
    const primary = [0, 6, -6].flatMap(z => [false, true].map(w => sampleDesign(underside(z, w))))
      .concat([0, 3].flatMap(z => [8, 0, -8].map(q => sampleDesign(inward(z, q)))));
    for (const design of [...primary, smoothWaist(6), bowlDesign(257), bowlDesign(1025), bowlDesign(4999),
      bowlDesign(5001), measurementDesign('flare', { rimRadius: 1 }), sampleDesign(inward(0, 1e-9))]) {
      await check(design, { operation: 'measure' });
      await solve(design, { height: 100 });
    }
    for (const [rise, target] of [[2, 9], [-8, 9], [-8, 1], [1e-9, 100]]) {
      await solve(sampleDesign(inward(0, rise)), { workingMl: target });
    }
    await solve(flare, { workingMl: 225, height: 100 });
    await solve(flare, { workingMl: 225 }, { maxEvaluations: 2 });
    await solve(flare, { brimMl: 250 }, { geometryOptions: { capacity: { maxSliceVisits: 1 } } });
    const roundoff = { geometryOptions: { capacity: { relativeRoundoffTolerance: 1e-30 } } };
    const limited = await solve(flare, { height: 100 }, roundoff);
    same(limited.measurements.capacity.reason, 'capacity-roundoff-or-positive-volume-unresolved', 'roundoff');
    same((await solve(flare, { workingMl: 225 }, roundoff)).ok, false, 'hard Volume requires resolved integration');
    await solve(section('slopingReturn'), { workingMl: 200, height: 100 });
    await solve(measurementDesign('twoCrests', { height: 48, diameter: 80 }), { workingMl: 18 });
    const achieved = deriveDesignGeometry(flare).physicalMeasurements.capacity.workingMl;
    for (const lockedWorkingMl of [null, achieved]) {
      for (const [parameter, value] of [['height', 100], ['diameter', 120], ['targetUsableVolume', 225],
        ['wallThickness', 4], ['rimRadius', 1], ['fillPercentage', 80],
        ['preserveProfileProportions', true], ['lockVolume', !lockedWorkingMl]]) {
        await check(flare, { operation: 'edit', context: 'candidate', lockedWorkingMl,
          intent: { type: 'set-parameter', designId: flare.id, parameter, value } });
      }
    }
    return counts;
  } finally {
    sync.dispose();
  }
}

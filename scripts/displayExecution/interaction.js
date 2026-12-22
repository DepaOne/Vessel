// Integrated Chrome probe for sustained edits. Capture first draw by matching
// the transferred vertex buffer to the actual Three object used in the scene.
import { Scene } from 'three';
import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { bowlDesign } from '../../src/testFixtures/ordered/integrationProfiles';
import { finalSectors } from '../../src/rendering/displayTreatments';
import { createWorkerTransport } from '../../src/execution/workerTransport';
import { button, check, frame, mount, number, open, project, scrub, setControl, ready, select, send, waitFor } from './studio';

const report = { browser: navigator.userAgent, gestures: {}, base: [], modes: [], locked: [], roundness: {} };
const baseline = window.location.hash.includes('baseline');
const find = selector => document.querySelector(selector);
const now = () => performance.now();
const packets = new WeakMap();
const physical = new Map();
const round = n => Math.round(n * 100) / 100;
const p95 = values => values.length ? round(values.sort((a, b) => a - b)[Math.ceil(.95 * values.length) - 1]) : null;
let run, workers = 0, lastDraw;
function transport() {
  workers++;
  return createWorkerTransport({
    sent({ type, ticket, design }) {
      if (type !== 'execute' || ticket.operation === 'display') return;
      const { requestId, intent, inputSequence, phase, lockedWorkingMl } = ticket;
      const anchors = design.profile?.editor?.anchors;
      const value = intent?.value ?? (run?.handle ? anchors?.[2].c2.y : anchors?.[0].y);
      const input = run?.inputs.findLast(i => Math.abs(i.value - value) < .0001);
      const job = { requestId, inputSequence, value, phase, lockedWorkingMl, input: input?.time,
        dimensionLocks: ticket.dimensionLocks };
      physical.set(requestId, job);
      run?.jobs.push(job);
    },
    observe({ type, result, ticket }) {
      if (type !== 'reply') return;
      if (ticket.operation !== 'display') {
        const job = physical.get(ticket.requestId);
        if (result.ok) {
          const { material, capacity } = result.measurements;
          Object.assign(job, { height: material.height, diameter: material.diameter,
            brim: capacity.brimMl, volume: capacity.workingMl });
        } else job.error = result.reason;
        return;
      }
      if (!result.ok) throw new Error(result.reason);
      const p = result.payload;
      const entry = { job: physical.get(ticket.intent.physicalRequestId), p };
      if (p.position) packets.set(p.position, entry);
      if (p.edges) packets.set(p.edges, entry);
      if (run) run.replies++;
    }
  });
}

const after = Scene.prototype.onAfterRender;
Scene.prototype.onAfterRender = function(renderer, scene, camera, ...rest) {
  this.traverse(object => {
    const entry = packets.get(object.geometry?.attributes?.position?.array);
    if (!entry || entry.draw) return;
    entry.draw = now();
    lastDraw = entry;
    entry.camera = camera.position.toArray();
    if (run && run.jobs.includes(entry.job)) run.frames.push(entry);
    requestAnimationFrame(() => { entry.frame = now(); });
  });
  return after.call(this, renderer, scene, camera, ...rest);
};

const mouse = (node, type, x, y) => node.dispatchEvent(new PointerEvent(type, {
  clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1, bubbles: true
}));
const move = (node, type, x, y) => {
  const p = new DOMPoint(x, y).matrixTransform(find('.editor-canvas').getScreenCTM());
  mouse(node, type, p.x, p.y);
};

const draftReady = async () => {
  await frame();
  await waitFor(() => find('.preview-stage')?.dataset.revision && find('.preview-stage').dataset.quality === 'full' &&
    find('.preview-readout').textContent.includes('mm high'), 'current draft');
  await frame();
  await frame();
};
async function edit() {
  button('Edit profile').click();
  await draftReady();
}

function finish(name, end) {
  const { inputs, start, jobs, frames, initialWorkers, replies, offsets, wrong, jumps } = run;
  run = null;
  const held = frames.filter(f => f.draw < end);
  const last = frames.at(-1);
  const stale = frames.filter((f, i) => i && frames[i - 1].job.inputSequence > f.job.inputSequence);
  const samples = held.filter(f => f.job.input && f.frame);
  const locked = jobs.filter(job => job.lockedWorkingMl !== null);
  const shifted = locked.filter(job => job.lockedWorkingMl !== locked[0].lockedWorkingMl ||
    Object.entries(locked[0].dimensionLocks ?? {}).some(([key, mm]) =>
      job.dimensionLocks?.[key] !== mm || Math.abs(job[key] - mm) > 1e-6) ||
    (job.volume != null && Math.abs(job.volume - job.lockedWorkingMl) > job.lockedWorkingMl * 1e-10));
  const result = {
    inputs: inputs.length, jobs: jobs.length, replies, draws: held.length, hz: round(1000 * held.length / (end - start)),
    p95ms: p95(samples.map(f => f.frame - f.job.input)), timed: samples.length,
    releaseMs: last?.frame ? round(Math.max(0, last.frame - end)) : null, replacements: workers - initialWorkers,
    coalesced: inputs.length - jobs.filter(j => j.phase === 'preview').length,
    unshown: replies - frames.length, obsolete: stale.length, wrong, jumps,
    errors: [...new Set(jobs.map(j => j.error).filter(Boolean))],
    trackTravel: offsets.length ? round(Math.max(...offsets) - Math.min(...offsets)) : 0,
    cameraTravel: round(Math.max(0, ...frames.map(f => Math.hypot(...f.camera.map((x, i) => x - frames[0].camera[i]))))),
    modes: [...new Set(frames.map(({ p }) => [p.mode, p.quality, p.sectors].join('/')))]
  };
  if (name === 'dense') report.dense = result;
  else if (name.startsWith('roundness-')) {
    const mode = name.slice('roundness-'.length);
    result.sections = new Set(held.map(({ p }) => p.profile.join(','))).size;
    report.roundness[mode] = result;
    check(result.sections > 1 && result.sections === held.length && last.p.mode === mode,
      name + ' missing or repeated held sections ' + JSON.stringify(result));
  } else report.gestures[name] = result;
  if (!baseline) {
    check(!stale.length && !wrong && !jumps && !shifted.length && !result.trackTravel && !result.cameraTravel,
      name + ' unstable ' + JSON.stringify(result));
    if (name !== 'conflict') {
      check(held.length && !result.errors.length && samples.length === held.length, name + ' starved ' + JSON.stringify(result));
      check(result.modes.length === 1 && last.p.quality === 'full' && last.p.sectors ===
        (name === 'dense' ? finalSectors(last.p.meshRings[0]) : 64), name + ' reduced quality');
      check(Math.abs(last.job.value - inputs.at(-1).value) < .0001, name + ' incorrect final sample');
    }
    if (!['centre', 'handle'].includes(name)) {
      check(jobs.filter(j => j.phase === 'final').length === 1, name + ' expected one final edit');
    }
  }
}

async function sustain(name, id, target, count = 72, pause = 1) {
  const editor = id === 'handle' || id === 'anchor';
  const node = find(editor ? '.editor-canvas .' + id : '#' + id);
  const x = +node.getAttribute('cx'), y = +node.getAttribute('cy');
  const other = id === 'height' ? 'diameter' : 'height';
  const initial = number(other);
  const drag = editor ? null : scrub(node);
  if (editor) move(node, 'mousedown', x, y);
  await frame();
  await frame();
  run = { inputs: [], jobs: [], frames: [], start: now(), initialWorkers: workers, replies: 0,
    offsets: [], wrong: 0, jumps: 0, handle: id === 'handle' };
  let lastOther = initial;
  for (let i = 1; i <= count; i++) {
    const value = round(target(i, y));
    run.inputs.push({ value, time: now() });
    if (editor) move(window, 'mousemove', x, value);
    else drag.move(value);
    for (let j = 0; j < pause; j++) {
      await frame();
      if (!editor) {
        run.offsets.push(node.getBoundingClientRect().y);
        if (number(id) !== value) run.wrong++;
        const next = number(other);
        if (lastOther !== initial && next === initial) run.jumps++;
        lastOther = next;
      }
    }
  }
  const end = now();
  if (editor) {
    move(window, 'mouseup', x, run.inputs.at(-1).value);
    await draftReady();
  } else {
    drag.end();
    await ready();
  }
  finish(name, end);
}

async function base(thickness) {
  await open(project(growthDesign('cylinder', thickness)));
  await edit();
  const node = find('.editor-canvas .anchor');
  const y = +node.getAttribute('cy');
  for (const z of [.1, -.1, .5, -.5, 1, -1, 6, -6]) {
    // Press the actual point on each pass. The editor retains the pointer's
    // offset from the selected anchor, including after a direction reversal.
    move(node, 'mousedown', 0, +node.getAttribute('cy'));
    await frame();
    move(window, 'mousemove', 0, y - z);
    move(window, 'mouseup', 0, y - z);
    await draftReady();
    const { p, job } = lastDraw;
    const authored = y - Number(node.getAttribute('cy'));
    const delta = p.profile[1] - p.profile[3];
    let poles = 0;
    for (let i = 0; i < p.edges.length; i += 3) {
      if (p.edges[i] === 0 && p.edges[i + 2] === 0) poles++;
    }
    report.base.push({ thickness, z, authored, delta, poles, height: job.height, brim: job.brim });
    check(Math.abs(authored - z) < .0001 && Math.abs(delta - z) < .0001, 'Base delta ' + JSON.stringify(report.base.at(-1)));
    if (!baseline) check(poles === 2 * p.sectors && Math.abs(p.position[1] - p.position[4] - delta) < .0001, 'Hidden base');
  }
  if (thickness === 3) await sustain('centre', 'anchor', i => y - (i - 36) / 10);
  button('Cancel').click();
  await ready();
}

async function modes() {
  for (const [label, mode] of [['Technical', 'technical'], ['Solid', 'surface'], ['Wireframe', 'wireframe']]) {
    await edit();
    const start = physical.size;
    button(label, find('.preview-mode-options')).click();
    await draftReady();
    check(physical.size === start && lastDraw.p.mode === mode, 'Appearance caused solve or incorrect mode');
    button('Apply profile').click();
    await ready();
    report.modes.push([label, lastDraw.p.mode]);
    if (!baseline) check(lastDraw.p.mode === mode, 'Lost ' + mode);
  }
}

async function runProbe() {
  const root = await mount(transport);
  try {
    for (const t of [.1, 3]) await base(t);
    await modes();
    const cylinder = growthDesign('cylinder');
    await open(project(cylinder));
    setControl('volume', 220);
    await ready();
    select('Lock Volume');
    await ready();
    for (const h of [90, 100, 110]) {
      setControl('height', h);
      await ready();
      const expected = 6 + 2 * Math.sqrt(220000 / (.9 * Math.PI * (h - 3)));
      report.locked.push([number('height'), number('diameter'), number('volume')]);
      check(number('height') === h && Math.abs(number('diameter') - expected) < .00001 && number('volume') === 220,
        'Analytical reference ' + JSON.stringify(report.locked));
    }
    await sustain('lockedHeight', 'height', i => 90 + Math.abs(i - 36) / 2);
    await sustain('slowReversal', 'height', i => 93 + Math.abs(i - 12), 24, 4);
    await sustain('lockedDiameter', 'diameter', i => 60 + i / 10);
    await open(project({ ...cylinder, preferences: { preserveProfileProportions: true } }));
    select('Lock Volume');
    await ready();
    await sustain('conflict', 'height', i => 70 + i, 16, 4);
    check(number('height') === 60 && button('Undo').disabled && find('[role=alert]'), 'Conflict changed design');
    await open(project(growthDesign('waist'), 'technical'));
    await sustain('thickness', 'thickness', i => 1 + Math.abs(i - 36) / 10);
    await sustain('volume', 'volume', i => 190 + i);
    select('Lock Volume');
    await ready();
    const height = Math.round(number('height'));
    await sustain('waistLock', 'height', i => height + i / 10);
    await open(project(growthDesign('waist')));
    await edit();
    await sustain('handle', 'handle', (i, y) => y + (i - 36) / 10);
    button('Cancel').click();
    await ready();
    await open(project({ ...cylinder, dimensions: { ...cylinder.dimensions, rimMode: 'custom', rimAngle: 0 } }, 'surface'));
    await sustain('rim', 'rim-angle', i => i / 10);
    // Keep the checkpoint comparison separate from the new dense stress
    // case. Releasing heavy work can replace the occupied worker.
    report.workers = workers;
    if (!baseline) {
      for (const axis of ['Height', 'Diameter']) {
        await open(project(growthDesign('waist'), 'technical'));
        setControl('volume', 220);
        await ready();
        const id = axis.toLowerCase(), start = number(id);
        find('[aria-label="Lock ' + axis + '"]').click();
        select('Lock Volume');
        await ready();
        await sustain('hold' + axis + 'AndVolume', 'thickness', i => 3.4 + i / 50);
        check(find('#' + id).disabled && number(id) === start && number('volume') === 220,
          'Lost ' + axis + ' or Volume during thickness scrub');
        button('Undo').click();
        await ready();
        check(number('thickness') === 3 && number(id) === start && number('volume') === 220,
          'Locked thickness scrub Undo');
      }
      for (const mode of ['surface', 'technical', 'wireframe']) {
        await open(project(cylinder, mode));
        const initial = number('volume');
        await sustain('roundness-' + mode, 'rimRoundness', i => 10 + i);
        check(number('rimRoundness') === 82 && number('volume') > initial, 'Rounded release lost capacity change');
        button('Undo').click();
        await ready();
        check(number('rimRoundness') === 0 && number('volume') === initial && button('Undo').disabled,
          'Rim scrub history');
      }
    }
    await open(project(bowlDesign(4999), 'technical'));
    const initial = number('volume');
    await sustain('dense', 'volume', i => 224 + i / 10, 72, 2);
    check(number('volume') === 231.2, 'Dense release lost final target');
    button('Undo').click();
    await ready();
    check(number('volume') === initial && button('Undo').disabled, 'Dense gesture history');
    return report;
  } finally { root.unmount(); }
}

runProbe().then(send, error => send({ error: error.stack + ' ' + JSON.stringify(report) }));

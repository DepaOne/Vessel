/** @jest-environment node */
import { serialize, deserialize } from 'v8';
import { sampleDesign, underside } from '../testFixtures/ordered/integrationProfiles';
import { createJob, PROTOCOL_VERSION, validateReply } from './protocol';
import { createPhysicalEngine } from './physicalEngine';
import { createScheduler } from './scheduler';
import { connectWorker, serveWorker } from './workerBridge';

// CRA's Jest environment lacks structuredClone. Use V8's structured clone
// serialization for plain messages and a manually drained queue.
const clone = data => deserialize(serialize(data));
function pair() {
  const queue = [], sent = [], received = [], failures = [], results = [];
  const worker = {
    terminate: jest.fn(),
    postMessage(packet) {
      const data = clone(packet);
      sent.push(data);
      queue.push(() => scope.onmessage({ data }));
    }
  };
  const scope = {
    postMessage(packet) {
      const data = clone(packet);
      received.push(data);
      queue.push(() => worker.onmessage?.({ data }));
    }
  };
  const transport = connectWorker(worker);
  const run = job => transport.run(job, reply => {
    results.push({ valid: validateReply(job, reply), result: reply.result });
  }, reason => failures.push(reason));
  const drain = () => { while (queue.length) queue.shift()(); };
  return { scope, worker, transport, run, drain, sent, received, results, failures };
}

const vessel = sampleDesign(underside(0));
const job = (id, fields = {}) => createJob(vessel, { requestId: id, ...fields });

test('a persistent worker prepares an immutable source only once and returns checked projections', async () => {
  const p = pair();
  const engine = createPhysicalEngine();
  const execute = jest.spyOn(engine, 'execute');
  p.run(job(1));
  expect(p.sent).toHaveLength(0);
  await serveWorker(p.scope, async () => engine);
  p.drain();
  p.run(job(2, { operation: 'solve', intent: { height: 100, workingMl: 225 } }));
  p.drain();
  expect(p.sent[0].design.profile).toEqual(vessel.profile);
  expect(p.sent[1].design.profile).toBeUndefined();
  const original = execute.mock.calls[0][0].design.profile;
  expect(original).not.toBe(vessel.profile);
  expect(Object.isFrozen(original.points[0])).toBe(true);
  expect(execute.mock.calls[1][0].design.profile).toBe(original);
  expect(p.results.map(x => x.valid)).toEqual([true, true]);
  const result = p.results[1].result;
  expect(result.stats.preparations).toBe(0);
  expect(result.measurements.material.height).toBe(100);
  expect(result.achievedWorkingMl).toBeCloseTo(225, 8);
  expect(result.patch.profile).toBeUndefined();
  expect(Object.isFrozen(result.measurements.material.bounds)).toBe(true);
  p.transport.dispose();
  p.transport.dispose();
  expect(p.worker.terminate).toHaveBeenCalledTimes(1);
  expect(p.worker.onmessage).toBeNull();
  expect(p.worker.onerror).toBeNull();
  expect(p.worker.onmessageerror).toBeNull();
});

test('only the exact owner and lifetime reuse a source, session change drops all contexts', async () => {
  const p = pair();
  await serveWorker(p.scope, createPhysicalEngine);
  const inputs = [{}, { context: 'draft' }, {}, { lifetime: 2 }, { lifetime: 2, sourceRevision: 2 },
    { context: 'draft', session: 'replacement' }, { lifetime: 2, sourceRevision: 2 }];
  inputs.forEach((overrides, index) => {
    p.run(job(index + 1, overrides));
    p.drain();
  });
  expect(p.sent.map(x => !!x.design.profile)).toEqual([true, true, false, true, true, true, true]);
  expect(p.failures).toEqual([]);
  p.transport.dispose();
});

test('a worker cache miss resends the exact source once with the original ticket', async () => {
  const p = pair();
  await serveWorker(p.scope, createPhysicalEngine);
  p.run(job(1));
  p.drain();
  p.scope.onmessage({ data: { type: 'release', protocol: PROTOCOL_VERSION, context: 'current' } });
  p.run(job(2));
  p.drain();
  expect(p.sent.map(x => !!x.design.profile)).toEqual([true, false, true]);
  expect(p.sent[1].ticket).toEqual(p.sent[2].ticket);
  expect(p.received.filter(x => x.type === 'source-miss')).toHaveLength(1);
  expect(p.results[1].valid).toBe(true);
  p.transport.dispose();
});

test('release racing startup frees the draft as soon as its outstanding message settles', async () => {
  const p = pair();
  const engine = createPhysicalEngine();
  const clear = jest.spyOn(engine, 'clear');
  p.run(job(1, { context: 'draft' }));
  p.transport.release('draft');
  await serveWorker(p.scope, () => engine);
  p.drain();
  expect(clear).toHaveBeenCalledWith('draft');
  p.run(job(2, { context: 'draft' }));
  p.drain();
  expect(p.sent.map(x => x.type)).toEqual(['execute', 'release', 'execute']);
  expect(p.sent[2].design.profile).toEqual(vessel.profile);
  p.transport.dispose();
});

test('skip obsolete work during startup and on cache miss without replacing the worker', async () => {
  const p = pair();
  const deliver = jest.fn();
  const scheduler = createScheduler({ createTransport: () => p.transport });
  scheduler.submit(job(1, { phase: 'preview' }), deliver);
  scheduler.submit(job(2, { phase: 'preview' }), deliver);
  await serveWorker(p.scope, createPhysicalEngine);
  p.drain();
  expect(p.sent.map(message => message.ticket.requestId)).toEqual([2]);
  p.scope.onmessage({ data: { type: 'release', protocol: PROTOCOL_VERSION, context: 'current' } });
  scheduler.submit(job(3, { phase: 'preview' }), deliver);
  scheduler.submit(job(4), deliver);
  p.drain();
  expect(p.sent.map(message => message.ticket.requestId)).toEqual([2, 3, 4, 4]);
  expect(deliver.mock.calls.map(([, ticket]) => ticket.requestId)).toEqual([2, 4]);
  expect(scheduler.stats()).toMatchObject({ starts: 1, retries: 0, running: false });
  scheduler.dispose();
});

test('init failure, protocol mismatch and decoding failure never yield a candidate', async () => {
  const init = pair();
  init.run(job(1));
  await serveWorker(init.scope, async () => { throw Error('initialization'); });
  init.drain();
  expect(init.failures).toEqual(['initialization-failed']);
  expect(init.sent).toEqual([]);
  init.transport.dispose();
  const protocol = pair();
  protocol.run(job(1));
  protocol.worker.onmessage({ data: { type: 'ready', protocol: PROTOCOL_VERSION + 1 } });
  expect(protocol.failures).toEqual(['incompatible-worker']);
  protocol.transport.dispose();
  const decode = pair();
  decode.run(job(1));
  decode.worker.onmessageerror();
  expect(decode.failures).toEqual(['message-error']);
  decode.transport.dispose();
});

test('a duplicate old worker failure cannot settle the active call, calculation errors do settle it', async () => {
  const p = pair();
  const engine = createPhysicalEngine();
  await serveWorker(p.scope, () => engine);
  p.run(job(1));
  p.drain();
  jest.spyOn(engine, 'execute').mockImplementationOnce(() => { throw Error('calculation'); });
  p.run(job(2));
  p.worker.onmessage({ data: { type: 'failure', ticket: job(1).ticket, reason: 'late' } });
  expect(p.failures).toEqual([]);
  p.drain();
  expect(p.failures).toEqual(['calculation-error']);
  expect(p.results).toHaveLength(1);
  p.transport.dispose();
});

test('only acknowledged Apply moves a verified construction and its source into the current owner', async () => {
  const p = pair();
  await serveWorker(p.scope, createPhysicalEngine);
  const apply = job(1, { operation: 'apply', context: 'draft', sourceRevision: 8 });
  p.run(apply);
  p.drain();
  expect(p.results[0].valid).toBe(true);
  const stale = { ...apply.ticket, requestId: 2 };
  p.scope.onmessage({ data: { type: 'adopt', ticket: stale, sourceRevision: 3 } });
  p.transport.adopt(apply.ticket, 2);
  p.drain();
  const next = job(2, { sourceRevision: 2, operation: 'edit', intent: {
    type: 'set-parameter', designId: vessel.id, parameter: 'fillPercentage', value: 80
  } });
  p.run(next);
  p.drain();
  expect(p.sent[2].design.profile).toBeUndefined();
  expect(p.results[1]).toMatchObject({ valid: true, result: { stats: { preparations: 0, derivations: 0 } } });
  expect(p.results[1].result.brimMl).toBe(p.results[0].result.brimMl);
  p.transport.dispose();
});

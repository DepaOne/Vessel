/** @jest-environment node */
import { createScheduler } from './scheduler';

const request = (requestId, phase = 'preview', heavy = false) => ({
  ticket: { requestId, phase }, heavy, design: Object.freeze({ id: 'vessel' })
});
const valid = (job, response) => response?.ticket === job.ticket && typeof response.result?.ok === 'boolean';

function simulation(options) {
  const calls = [], cleanup = [], delivered = [];
  const createTransport = () => ({
    run(job, reply, fail) {
      calls.push({ job, reply, fail, settle: (ok = true) => reply({ ticket: job.ticket, result: { ok } }) });
    },
    dispose() {
      cleanup.push(scheduler.stats().generation);
      // A badly behaved transport invokes both callbacks while releasing.
      const previous = calls[calls.length - 1];
      previous.fail('cleanup');
      previous.settle();
    }
  });
  const scheduler = createScheduler({ createTransport, validateReply: valid, ...options });
  const send = (job, live) => scheduler.submit(job, (result, ticket) => {
    delivered.push({ ...result, id: ticket.requestId });
  }, live);
  return { calls, cleanup, delivered, scheduler, send };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('one running, one replaceable preview, one protected final, no retire on motion', () => {
  const { scheduler, calls, cleanup, delivered, send } = simulation();
  for (let id = 61; id <= 121; id++) {
    send(request(id, 'preview', true));
    jest.advanceTimersByTime(1);
  }
  expect(calls).toHaveLength(1);
  expect(scheduler.stats()).toMatchObject({ preview: true, starts: 1, retirements: 0 });
  send(request(122, 'final'));
  expect(scheduler.stats()).toMatchObject({ preview: false, starts: 2, preemptions: 1 });
  expect(cleanup).toEqual([2]);
  expect(send(request(123, 'final'))).toBe(false);
  send(request(124));
  send(request(125));
  calls[0].fail('late');
  calls[0].settle(false);
  calls[1].settle();
  calls[1].settle(false);
  calls[1].fail('duplicate');
  calls[2].settle();
  expect(calls.map(c => c.job.ticket.requestId)).toEqual([61, 122, 125]);
  expect(delivered).toEqual([{ id: 122, ok: true }, { id: 125, ok: true }]);
  scheduler.dispose();
  scheduler.dispose();
  expect(cleanup).toEqual([2, 3]);
  expect(send(request(126))).toBe(false);
  expect(jest.getTimerCount()).toBe(0);
});

test('short jobs can drain within one frame and never delay a protected final beyond grace', () => {
  const { scheduler, calls, delivered, send } = simulation();
  send(request(1));
  send(request(2, 'final'));
  send(request(3));
  jest.advanceTimersByTime(15);
  expect(calls).toHaveLength(1);
  calls[0].settle();
  jest.advanceTimersByTime(2);
  expect(scheduler.stats()).toMatchObject({ starts: 1, preemptions: 0 });
  calls[1].settle();
  send(request(4, 'final'));
  jest.advanceTimersByTime(16);
  expect(scheduler.stats()).toMatchObject({ starts: 2, preemptions: 1 });
  calls[3].settle();
  expect(delivered.map(x => x.id)).toEqual([2, 4]);
  scheduler.dispose();
});

test('unpublished input, cancelled Apply and session reset revoke success and failure immediately', () => {
  const { scheduler, calls, delivered, send } = simulation();
  send(request(1));
  scheduler.invalidatePreview();
  calls[0].settle();
  send(request(2, 'final'));
  scheduler.invalidate();
  send(request(3));
  calls[1].fail('late');
  calls[1].settle();
  calls[2].settle();
  expect(delivered).toEqual([{ id: 3, ok: true }]);
  expect(scheduler.stats().retries).toBe(0);
  scheduler.dispose();
});

test('a duplicate envelope from the warm worker cannot consume its new request', () => {
  const { scheduler, calls, delivered, send } = simulation();
  send(request(1));
  calls[0].settle();
  send(request(2, 'final'));
  calls[1].reply({ ticket: calls[0].job.ticket, result: { ok: false } });
  expect(scheduler.stats()).toMatchObject({ running: true, starts: 1 });
  calls[1].settle();
  expect(delivered).toEqual([{ id: 1, ok: true }, { id: 2, ok: true }]);
  scheduler.dispose();
});

test('retry a live final once under fresh authority with the original immutable design', () => {
  const { scheduler, calls, delivered, send } = simulation();
  send(request(4, 'final'));
  calls[0].reply({ ticket: calls[0].job.ticket, result: {} });
  expect(calls[1].job.design).toBe(calls[0].job.design);
  expect(calls[1].job.ticket).toEqual({ ...calls[0].job.ticket, generation: 2 });
  calls[0].settle();
  calls[1].fail('worker-crash');
  expect(delivered).toEqual([{ id: 4, ok: false, reason: 'worker-crash',
    patch: null, measurements: null, transportFailure: true }]);
  expect(scheduler.stats()).toMatchObject({ retries: 1, retirements: 2, running: false });
  scheduler.dispose();
});

test('watchdog handles silent termination and never retries work losing authority', () => {
  const { scheduler, calls, delivered, send } = simulation({ timeoutMs: 50 });
  let current = true;
  send(request(1, 'final'), () => current);
  jest.advanceTimersByTime(50);
  calls[0].settle();
  calls[1].settle();
  send(request(2, 'final'), () => current);
  current = false;
  jest.advanceTimersByTime(100);
  expect(delivered).toEqual([{ id: 1, ok: true }]);
  expect(scheduler.stats()).toMatchObject({ retries: 1, running: false });
  scheduler.dispose();
});

test('synchronous startup failure is bounded and disposal releases a pending grace timer', () => {
  const broken = simulation({ createTransport() { throw Error('blocked'); } });
  broken.send(request(1, 'final'));
  expect(broken.scheduler.stats()).toMatchObject({ starts: 2, retries: 1 });
  expect(broken.delivered[0]).toMatchObject({ ok: false, reason: 'execution-error' });
  broken.scheduler.dispose();
  const suspended = simulation();
  suspended.send(request(1));
  suspended.send(request(2, 'final'));
  suspended.scheduler.dispose();
  jest.runAllTimers();
  expect(suspended.delivered).toEqual([]);
  expect(suspended.scheduler.stats()).toMatchObject({ running: false, disposed: true, starts: 1 });
});

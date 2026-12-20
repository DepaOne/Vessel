import { createScheduler } from '../../src/execution/scheduler';
import { createWorkerTransport } from '../../src/execution/workerTransport';
import { createJob } from '../../src/execution/protocol';

export const now = () => performance.now();
const bytes = data => new TextEncoder().encode(JSON.stringify(data)).length;
export const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function summary(samples) {
  const result = { n: samples.length };
  for (const key of Object.keys(samples[0])) {
    const sorted = samples.map(s => s[key]).sort((a, b) => a - b);
    if (!sorted.every(Number.isFinite)) throw new Error('Missing metric ' + key);
    const quantile = q => +sorted[Math.ceil(sorted.length * q) - 1].toFixed(3);
    result[key] = { median: quantile(0.5), p95: quantile(0.95), max: quantile(1) };
  }
  return result;
}

// Observe the real messages. Serialised byte counts are calculated outside
// the measured interval, as a proxy for the payload rather than clone storage.
export function instrument(graceMs) {
  let launched, onStart, active, requestId = 0, obsoleteDeliveries = 0;
  function observe(message) {
    if (message.type === 'ready') active.startup = now() - launched;
    if (message.ticket?.requestId !== active.id) return;
    if (message.type === 'started') {
      active.started = now();
      active.ack = message;
      if (onStart) onStart();
    }
    if (message.type === 'reply') {
      active.received = now();
      active.reply = message;
    }
  }
  const scheduler = createScheduler({ graceMs, createTransport: () => {
    launched = now();
    return createWorkerTransport({ observe, sent: data => { active.sent = now(); active.packet = data; } });
  } });

  async function run(job, input = now()) {
    const attempt = { id: job.ticket.requestId };
    active = attempt;
    const result = await new Promise((resolve, reject) => {
      if (!scheduler.submit(job, resolve)) reject(new Error('Scheduler refused ' + attempt.id));
      attempt.submitted = now();
    });
    const settled = now();
    if (result.transportFailure) throw new Error('Transport failed ' + result.reason + ' ' + attempt.id);
    const { started, received, reply, sent, packet, submitted, startup } = attempt;
    const worker = reply.metrics.workerMs;
    const elapsed = settled - input;
    const main = (submitted - input) + (settled - received);
    return {
      result, startup, sourceSent: !!packet.design.profile,
      times: {
        elapsed, main, worker, prepare: result.stats.prepareMs, receive: reply.metrics.receiveMs,
        submitToPost: sent - input, postToStarted: started - sent,
        replyToAcceptance: settled - received, overhead: elapsed - worker,
        requestBytes: bytes(packet), startBytes: bytes(attempt.ack), replyBytes: bytes(reply)
      }
    };
  }

  function execute(design, options) {
    const input = now();
    return run(createJob(design, { ...options, requestId: ++requestId }), input);
  }

  // Only advance to the protected final after observing the native worker
  // begin the obsolete calculation. A stale delivery is always a failure.
  function block(design, heavy) {
    const job = createJob(design, { requestId: ++requestId, phase: 'preview', context: 'candidate',
      operation: 'solve', intent: { workingMl: 210 }, heavy });
    active = { id: job.ticket.requestId };
    return new Promise((resolve, reject) => {
      onStart = () => { onStart = null; resolve(); };
      scheduler.submit(job, () => {
        obsoleteDeliveries++;
        reject(new Error('Obsolete delivery before release'));
      });
    });
  }

  return { run, execute, block, stats: () => ({ ...scheduler.stats(), obsoleteDeliveries }), dispose: scheduler.dispose };
}

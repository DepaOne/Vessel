import { validateReply as valid } from './protocol';

// One execution slot, one coalesced preview, one protected final. The host
// queues subsequent confirmed intentions and binds their bases on settlement.
export function createScheduler({ createTransport, validateReply = valid, graceMs = 16, timeoutMs = 30000 }) {
  if (typeof createTransport !== 'function' || !Number.isFinite(graceMs) || graceMs < 0 ||
      !Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('Invalid scheduler settings');
  let running = null, preview = null, final = null, transport = null;
  let disposed = false, generation = 1, grace = null, watchdog = null;
  const counts = { starts: 0, attempts: 0, retries: 0, retirements: 0, preemptions: 0 };
  const current = item => !disposed && !item.cancelled && item.live();

  function detach() {
    running = null;
    clearTimeout(watchdog);
    clearTimeout(grace);
    watchdog = grace = null;
  }

  function retire() {
    // Revoke even synchronous cleanup callbacks before touching the resource.
    generation++;
    detach();
    const previous = transport;
    transport = null;
    if (previous) {
      counts.retirements++;
      previous.dispose();
    }
  }

  function fail(attempt, reason) {
    if (running !== attempt) return;
    const { item, job } = attempt;
    retire();
    if (current(item)) {
      if (item.confirmed && !item.retried) {
        counts.retries++;
        final = { ...item, retried: true };
      } else {
        item.deliver({ ok: false, reason, patch: null, measurements: null, transportFailure: true }, job.ticket);
      }
    }
    pump();
  }

  function receive(attempt, response) {
    if (running !== attempt) return;
    const { job, item } = attempt;
    const prior = response?.ticket;
    if (prior && (prior.generation < job.ticket.generation ||
        (prior.generation === job.ticket.generation && prior.requestId < job.ticket.requestId))) return;
    const started = performance.now();
    if (current(item)) {
      let accepted = false;
      try { accepted = validateReply(job, response); } catch { /* malformed reply */ }
      if (!accepted) return fail(attempt, 'invalid-reply');
    }
    // Consume before invoking the host. Delivery may submit another action.
    detach();
    if (current(item)) item.deliver(response.result, job.ticket, performance.now() - started);
    pump();
  }

  function pump() {
    if (disposed || running) return;
    const item = final || preview;
    if (!item) return;
    if (final) final = null;
    else preview = null;
    if (!current(item)) return pump();

    const ticket = Object.freeze({ ...item.job.ticket, generation });
    const job = Object.freeze({ ...item.job, ticket });
    const attempt = { item, job };
    running = attempt;
    counts.attempts++;
    watchdog = setTimeout(() => fail(attempt, 'execution-timeout'), timeoutMs);
    try {
      if (!transport) {
        counts.starts++;
        transport = createTransport();
      }
      transport.run(job, reply => receive(attempt, reply), reason => fail(attempt, reason),
        () => running === attempt && current(item));
    } catch (error) {
      if (running !== attempt) throw error; // host or synchronous delivery error
      fail(attempt, 'execution-error');
    }
  }

  function invalidatePreview() {
    preview = null;
    if (running && !running.item.confirmed) running.item.cancelled = true;
  }

  function invalidate() {
    preview = final = null;
    if (running) running.item.cancelled = true;
    clearTimeout(grace);
    grace = null;
  }

  function submit(job, deliver, live = () => true) {
    if (disposed || !live()) return false;
    const confirmed = job.ticket.phase === 'final';
    if (confirmed && (final || (running?.item.confirmed && current(running.item)))) return false;
    invalidatePreview();
    const item = { job, deliver, live, confirmed };
    if (!confirmed) preview = item;
    else {
      final = item;
      if (running) {
        const blockedBy = running;
        blockedBy.item.cancelled = true;
        const preempt = () => {
          if (running !== blockedBy || final !== item || !current(item)) return;
          counts.preemptions++;
          retire();
          pump();
        };
        if (running.job.heavy || graceMs === 0) preempt();
        else grace = setTimeout(preempt, graceMs);
      }
    }
    pump();
    return true;
  }

  return {
    submit, invalidatePreview, invalidate,
    adopt(ticket, sourceRevision) {
      if (disposed || ticket.generation !== generation) return;
      if (transport?.adopt) transport.adopt(ticket, sourceRevision);
      else transport?.release?.(ticket.context);
    },
    release: context => transport?.release?.(context),
    stats: () => ({ ...counts, generation, disposed, running: !!running, preview: !!preview, final: !!final }),
    dispose() {
      if (disposed) return;
      disposed = true;
      invalidate();
      retire();
    }
  };
}

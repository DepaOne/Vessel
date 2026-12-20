import { equalSnapshot } from '../domain/geometryOwnership';
import { displayTransfers } from '../rendering/displayValidation';
import { adoptOwnedSource } from './ownedSource';
import { PROTOCOL_VERSION, seal, validateJob } from './protocol';

// One source per owner. A new worker generation starts with empty maps.
// Dimensions, Fill, targets and locks are always sent with the intention.
function sourceKey(t) {
  return [t.protocol, t.generation, t.session, t.lifetime, t.epoch, t.context, t.designId, t.sourceRevision,
    t.interpretation, t.sourceKind, t.precedence, t.policy];
}

function drop(sources, context) {
  if (context == null) sources.clear();
  else sources.delete(context);
}

function adoptSource(sources, ticket, sourceRevision) {
  const source = sources.get(ticket.context);
  if (!source || !equalSnapshot(source.key, sourceKey(ticket))) return false;
  sources.delete(ticket.context);
  const key = sourceKey({ ...ticket, context: 'current', sourceRevision });
  sources.set('current', { key, profile: source.profile });
  return true;
}

// Dedicated worker side. Initialization may become asynchronous. Do not
// accept work before it has completed or substitute an engine on failure.
export async function serveWorker(scope, initialize) {
  let engine, session;
  const sources = new Map();
  const fail = (reason, ticket) => scope.postMessage({ type: 'failure', ticket, reason });
  try {
    engine = await initialize();
  } catch {
    fail('initialization-failed');
    return;
  }
  scope.onmessageerror = () => fail('message-error');
  scope.onmessage = ({ data }) => {
    const { type, ticket, design, context } = data ?? {};
    if (type === 'adopt' && ticket?.protocol === PROTOCOL_VERSION) {
      if (engine.adopt(ticket, data.sourceRevision)) adoptSource(sources, ticket, data.sourceRevision);
      return;
    }
    if (type === 'release' && data.protocol === PROTOCOL_VERSION &&
        (context === undefined || ['current', 'draft', 'candidate'].includes(context))) {
      drop(sources, context);
      engine.clear(context);
      return;
    }
    if (type !== 'execute' || !ticket || !design) return fail('invalid-job', ticket);
    try {
      const begun = performance.now();
      if (session !== ticket.session) {
        sources.clear();
        session = ticket.session;
      }
      const key = sourceKey(ticket);
      const cached = sources.get(ticket.context);
      let profile = adoptOwnedSource(design.profile);
      if (profile === undefined) {
        if (!cached || !equalSnapshot(cached.key, key)) return scope.postMessage({ type: 'source-miss', ticket });
        profile = cached.profile;
      }
      const job = { ticket, design: { ...design, profile } };
      if (!validateJob(job)) return fail('invalid-job', ticket);
      seal(job);
      sources.set(ticket.context, { key, profile });
      scope.postMessage({ type: 'started', ticket });
      const start = performance.now();
      const result = engine.execute(job);
      const metrics = { workerMs: performance.now() - start, receiveMs: start - begun };
      const transfers = result.payload ? displayTransfers(result.payload) : [];
      metrics.postedAt = performance.timeOrigin + performance.now();
      scope.postMessage({ type: 'reply', ticket, result, metrics }, transfers);
    } catch {
      fail('calculation-error', ticket);
    }
  };
  scope.postMessage({ type: 'ready', protocol: PROTOCOL_VERSION });
}

// Main thread side. One transport is owned by one scheduler generation.
// All records use structured cloning. No source buffers are transferred.
export function connectWorker(worker, { observe, sent } = {}) {
  let ready = false, disposed = false, pending = null, broken = null, session;
  const sources = new Map();
  function post(message) {
    sent?.(message);
    try { worker.postMessage(message); } catch { fail('message-error'); }
  }

  function send() {
    // Startup and source-miss replies can arrive after the host revoked
    // preview authority. Release the occupied slot without transferring it.
    if (!pending.live()) {
      const obsolete = pending;
      pending = null;
      obsolete.reply(null);
      return;
    }
    const { ticket, design } = pending.job;
    if (session !== ticket.session) {
      sources.clear();
      session = ticket.session;
    }
    const { profile, ...inputs } = design;
    const cached = sources.get(ticket.context);
    const key = sourceKey(ticket);
    const reuse = !pending.resent && cached && equalSnapshot(cached.key, key) &&
      equalSnapshot(cached.profile, profile);
    if (!reuse) sources.set(ticket.context, { key, profile });
    post({ type: 'execute', ticket, design: reuse ? inputs : design });
    // Release may have raced startup or an explicit cache miss.
    if (pending?.released) release(ticket.context);
  }

  function fail(reason) {
    if (disposed) return;
    broken = reason;
    const active = pending;
    pending = null;
    active?.fail(reason);
  }

  function release(context) {
    if (pending && (context === undefined || context === pending.job.ticket.context)) pending.released = true;
    drop(sources, context);
    if (ready && !disposed && !broken) post({ type: 'release', protocol: PROTOCOL_VERSION, context });
  }

  worker.onerror = event => {
    event.preventDefault();
    fail('worker-error');
  };
  worker.onmessageerror = () => fail('message-error');
  worker.onmessage = ({ data }) => {
    if (disposed) return;
    observe?.(data);
    if (data?.type === 'ready') {
      if (data.protocol !== PROTOCOL_VERSION) return fail('incompatible-worker');
      if (ready) return;
      ready = true;
      if (pending) send();
      return;
    }
    if (!pending) return;
    const { job, reply } = pending;
    const { type, ticket, result, reason } = data ?? {};
    if (ticket && (ticket.generation < job.ticket.generation ||
        (ticket.generation === job.ticket.generation && ticket.requestId < job.ticket.requestId))) return;
    if (type === 'failure' && !ticket) return fail(reason || 'worker-error');
    if (!ready || !equalSnapshot(ticket, job.ticket)) return fail('invalid-worker-message');
    if (type === 'started') return;
    if (type === 'source-miss' && !pending.resent) {
      pending.resent = true;
      send();
      return;
    }
    if (type === 'failure') return fail(reason || 'worker-error');
    if (type !== 'reply') return fail('invalid-worker-message');
    pending = null;
    reply({ ticket, result });
  };

  return {
    run(job, reply, reject, live = () => true) {
      if (disposed || pending || broken) return reject(broken || 'worker-unavailable');
      pending = { job, reply, fail: reject, live, resent: false };
      if (ready) send();
    },
    release,
    adopt(ticket, sourceRevision) {
      if (disposed || broken || !adoptSource(sources, ticket, sourceRevision)) return;
      post({ type: 'adopt', ticket, sourceRevision });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pending = null;
      sources.clear();
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
  };
}

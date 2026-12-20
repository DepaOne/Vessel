import { createPhysicalEngine } from './physicalEngine';
import { validateJob } from './protocol';

// Same immutable job and result contract as a dedicated worker. The caller
// chooses this executor explicitly. A failed worker never falls back here.
export function createSyncTransport() {
  const engine = createPhysicalEngine();
  let disposed = false;
  return {
    run(job, reply, fail) {
      if (disposed || !validateJob(job)) return fail('invalid-request');
      const result = engine.execute(job);
      reply({ ticket: job.ticket, result });
    },
    release: context => engine.clear(context), adopt: engine.adopt,
    dispose() { disposed = true; engine.clear(); }
  };
}

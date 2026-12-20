import { connectWorker } from './workerBridge';

// Keep the webpack worker entry out of synchronous and simulated hosts.
export function createWorkerTransport(options) {
  return connectWorker(new Worker(new URL('./physical.worker.js', import.meta.url),
    { name: 'Ware physical geometry' }), options);
}

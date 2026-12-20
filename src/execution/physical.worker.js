/* global globalThis */
import { createPhysicalEngine } from './physicalEngine';
import { serveWorker } from './workerBridge';

import { loadManifold } from './loadManifold';

serveWorker(globalThis, async () => {
  await loadManifold();
  return createPhysicalEngine();
});

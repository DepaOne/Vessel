/* global globalThis */
import { createPhysicalEngine } from './physicalEngine';
import { serveWorker } from './workerBridge';

serveWorker(globalThis, createPhysicalEngine);

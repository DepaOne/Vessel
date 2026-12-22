import { immutableGeometrySnapshot, equalSnapshot } from '../domain/geometryOwnership';
import { MEASUREMENT_VERSION } from '../domain/physicalMeasurements';
import { MAX_EVALUATIONS, RELATIVE_PRECISION } from '../domain/capacitySearch';
import { isWareIdentifier, validDimensionLocks } from '../utils/wareDocument';
import { LENGTH_POLICY, validDimensions, positive } from '../domain/sizingVerification';
import { verifiedResult } from './verifyReply';
import { ownSource } from './ownedSource';

import { validDisplaySpec, validateDisplay } from '../rendering/displayValidation';

export const PROTOCOL_VERSION = 2;
export const POLICY = immutableGeometrySnapshot({
  engine: 'manifold-3d@4.0.0', construction: 5, display: 1, sampling: 1, provenance: 1,
  validation: 1, classifier: 3, integrator: 1, derivation: 1,
  measurement: MEASUREMENT_VERSION, solver: 6, units: { length: 'mm', volume: 'mL' },
  precision: 'binary64', lengthTolerance: LENGTH_POLICY, volumeTolerance: RELATIVE_PRECISION
});

const record = v => v != null && typeof v === 'object' && !Array.isArray(v);
const sequence = n => Number.isSafeInteger(n) && n >= 0;
const interpret = p => p.sectionKind ?? (p.kind === 'default' ? 'default' : 'legacy-custom');
const precedence = p => p.legacySamples ? 'legacy-samples' : p.kind;
const revisions = ['generation', 'lifetime', 'epoch', 'sourceRevision', 'publicationRevision',
  'geometryRevision', 'transactionId', 'inputSequence', 'modelSequence', 'requestId'];

// Mark only snapshots owned here. A caller's shallow freeze is no guarantee
// that a handle, point or adjacency array will stay immutable during a job.
const owned = new WeakSet();
export function ownDesign(design) {
  if (owned.has(design)) return design;
  const snapshot = Object.freeze({ ...immutableGeometrySnapshot({ ...design, profile: null }),
    profile: ownSource(design.profile) });
  owned.add(snapshot);
  return snapshot;
}

// The only installable fields are the small validated scalar records. Keep
// the exact immutable source already held by the document or draft.
export function patchedDesign(design, patch) {
  const next = Object.freeze({ ...ownDesign(design), ...immutableGeometrySnapshot(patch) });
  owned.add(next);
  return next;
}

export function createJob(input, fields = {}) {
  const design = ownDesign(input);
  const { profile, dimensions, preferences } = design;
  const {
    generation = 1, session = 'isolated', lifetime = 1, epoch = 1, context = 'current',
    publicationRevision = 1, geometryRevision = 1, sourceRevision = 1,
    transactionId = 1, inputSequence = 1, modelSequence = 0, requestId = 1,
    operation = 'measure', intent = null, phase = 'final', lockedWorkingMl = null, draftFromDefault = false,
    geometryOptions = {}, maxEvaluations = MAX_EVALUATIONS,
    // Ordinary editable profiles can drain on the warm worker. Reserve
    // immediate retirement for known dense input, with a bounded grace
    // period for unexpectedly expensive curves.
    heavy = profile.editor?.anchors?.length > 257 || profile.points?.length > 257 || profile.legacySamples?.length > 257
  } = fields;
  const ticket = immutableGeometrySnapshot({
    protocol: PROTOCOL_VERSION, policy: POLICY, generation, session, lifetime, epoch,
    context, designId: design.id, publicationRevision, geometryRevision, sourceRevision,
    sourceKind: profile.kind, interpretation: interpret(profile), precedence: precedence(profile),
    dimensions, preserveProfileProportions: preferences?.preserveProfileProportions ?? false,
    geometryOptions, maxEvaluations, transactionId, inputSequence, modelSequence, requestId,
    operation, intent, phase, lockedWorkingMl, dimensionLocks: design.dimensionLocks, draftFromDefault
  });
  // The accepting host may already have measured this exact publication.
  // This local evidence is never posted as a substitute for computation.
  const m = fields.startMeasurements;
  const reference = m && Object.freeze({ height: m.material.height, diameter: m.material.diameter,
    branch: m.spill.branch, workingMl: m.capacity.workingMl });
  return Object.freeze({ ticket, design, heavy, reference, displayMeasurements: fields.displayMeasurements });
}

function validIntent(t) {
  const { operation, intent } = t;
  if (operation === 'display') return t.phase === 'preview' && t.context !== 'candidate' &&
    sequence(intent?.presentationRevision) && intent.presentationRevision > 0 &&
    sequence(intent.physicalRequestId) && intent.physicalRequestId > 0 && intent.physicalRequestId < t.requestId &&
    validDisplaySpec(intent.spec);
  if (operation === 'measure' || operation === 'draft') return intent === null;
  if (operation === 'apply') return t.lockedWorkingMl === null && !t.dimensionLocks ? intent === null :
    positive(intent?.proposedSize?.height) && positive(intent.proposedSize.diameter);
  if (!record(intent)) return false;
  if (operation === 'solve') return t.lockedWorkingMl === null &&
    Object.entries(intent).every(([k, v]) => k === 'preserveProfileProportions' ?
      typeof v === 'boolean' : k === 'rimMode' ? ['normal', 'horizontal', 'custom'].includes(v) : Number.isFinite(v));
  return ['edit', 'generated-edit'].includes(operation) && intent.type === 'set-parameter' && intent.designId === t.designId &&
    typeof intent.parameter === 'string' && (intent.parameter === 'rimMode' ?
      ['normal', 'horizontal', 'custom'].includes(intent.value) :
      typeof intent.value === 'boolean' || Number.isFinite(intent.value));
}

// Wire validation is cheap. Exact point, editor and construction validation
// belongs to the computation owner, including on a source cache miss.
export function validateJob(job) {
  const t = job?.ticket, d = job?.design, p = d?.profile;
  return !!(t && p && t.protocol === PROTOCOL_VERSION && equalSnapshot(t.policy, POLICY) &&
    revisions.every(key => sequence(t[key])) && t.generation > 0 && t.requestId > 0 &&
    typeof t.session === 'string' && t.session.length && isWareIdentifier(d.id) && t.designId === d.id &&
    ['current', 'draft', 'candidate'].includes(t.context) && ['preview', 'final'].includes(t.phase) &&
    ['default', 'bezier', 'sampled'].includes(p.kind) && t.sourceKind === p.kind &&
    t.interpretation === interpret(p) && t.precedence === precedence(p) &&
    validDimensions(t.dimensions) && equalSnapshot(t.dimensions, d.dimensions) &&
    validDimensionLocks(t.dimensionLocks) && equalSnapshot(t.dimensionLocks, d.dimensionLocks) &&
    (!t.dimensionLocks || t.interpretation !== 'legacy-custom') && typeof t.draftFromDefault === 'boolean' &&
    typeof t.preserveProfileProportions === 'boolean' &&
    t.preserveProfileProportions === (d.preferences?.preserveProfileProportions ?? false) &&
    (t.lockedWorkingMl === null || positive(t.lockedWorkingMl)) &&
    record(t.geometryOptions) && Object.entries(t.geometryOptions).every(([stage, options]) =>
      ['material', 'classification', 'capacity'].includes(stage) && record(options) &&
      Object.values(options).every(Number.isFinite)) &&
    Number.isSafeInteger(t.maxEvaluations) && t.maxEvaluations > 0 && t.maxEvaluations <= MAX_EVALUATIONS &&
    validIntent(t));
}

// Worker messages contain plain data owned by the receiver. Freeze in place,
// without copying the full measurement witnesses a second time.
export function seal(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(seal);
  return value;
}

export function validateReply(job, reply) {
  try {
    if (!validateJob(job) || !equalSnapshot(reply?.ticket, job.ticket)) return false;
    if (job.ticket.operation === 'display') {
      const { ok, reason, payload, stats } = reply.result;
      if (ok === false) return typeof reason === 'string' && !!reason && !payload;
      // Typed arrays have a single owner and cannot be frozen. Seal metadata
      // only, after checking the buffers against the host's physical evidence.
      if (ok !== true || !Number.isFinite(stats.displayMs) || stats.displayMs < 0 ||
          !validateDisplay(payload, job.ticket.intent.spec, job.displayMeasurements)) return false;
      for (const field of Object.values(payload)) if (!ArrayBuffer.isView(field)) seal(field);
      Object.freeze(payload);
      seal(stats);
      Object.freeze(reply.result);
      return true;
    }
    if (!verifiedResult(job, reply.result)) return false;
    seal(reply.result);
    return true;
  } catch {
    return false;
  }
}

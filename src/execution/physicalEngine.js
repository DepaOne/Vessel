import { geometryAtFill, prepareDesignDerivation } from '../domain/deriveDesignGeometry';
import { solvePhysicalSize } from '../domain/dimensionSolve';
import { equalSnapshot, immutableGeometrySnapshot } from '../domain/geometryOwnership';
import { editPhysicalDesign, verifyProfileResize } from '../domain/physicalParameterEditing';
import { validDimensions, validSource } from '../domain/sizingVerification';
import { profilesAgree } from '../domain/designProfile';
import { editGenerated } from './generatedEditing';
import { defaultRoundnessLimit } from '../domain/defaultRim';
import { orderedRoundnessLimit } from '../domain/growth/materialGrowth';
import { prepareDisplay } from '../rendering/displayPreparation';
import { ownSource } from './ownedSource';

// One immutable source and at most one compatible full result per owner.
// Source identity is distinct from physical inputs and request authority.
function sourceFor(owners, ticket, design, stats) {
  const { protocol, generation, session, lifetime, epoch, designId, sourceRevision, context, policy } = ticket;
  const identity = { protocol, generation, session, lifetime, epoch, designId, sourceRevision, policy };
  const prior = owners.get(context);
  if (prior && equalSnapshot(identity, prior.identity) && equalSnapshot(design.profile, prior.profile)) {
    return prior;
  }
  owners.delete(context);
  const start = performance.now();
  const profile = ownSource(design.profile);
  stats.preparations++;
  const owner = validSource({ id: designId, profile }) ? {
    identity: immutableGeometrySnapshot(identity), profile, derive: prepareDesignDerivation(profile), geometry: null
  } : null;
  stats.prepareMs = performance.now() - start;
  if (owner) owners.set(context, owner);
  return owner;
}

function sameConstruction(a, b) {
  return a.height === b.height && a.diameter === b.diameter &&
    a.thickness === b.thickness && a.rimRadius === b.rimRadius && a.rimRoundness === b.rimRoundness &&
    a.rimMode === b.rimMode && a.rimAngle === b.rimAngle;
}

function startingEvidence({ material, source, spill, capacity }) {
  return {
    material: { height: material.height, diameter: material.diameter },
    source: source ? { radius: source.radius, height: source.height } : null,
    spill: { branch: spill.branch }, capacity: { workingMl: capacity.workingMl }
  };
}

// Only transfer verified fields. In particular, neither the proposal nor
// its diagnostic data can provide a replacement profile or document.
function project(result, ticket, stats, base = null, rimRoundnessLimit = null) {
  const { ok, reason, stage, method, evaluations, constraints, residuals, diagnostics } = result;
  const d = ok ? result.design : null;
  const measurements = ok ? result.measurements : null;
  const patch = d && { dimensions: d.dimensions, ...(d.preferences && { preferences: d.preferences }) };
  return Object.freeze({
    ...immutableGeometrySnapshot({
      ok, reason, stage: stage ?? 'input', method: method ?? null, evaluations: evaluations ?? 0,
      constraints: constraints ?? {}, residuals: residuals ?? {}, diagnostics: diagnostics ?? null,
      ...(result.lastSupportedResiduals && { lastSupportedResiduals: result.lastSupportedResiduals }),
      patch, stats, base, rimRoundnessLimit, lockedWorkingMl: ok && result.lockedWorkingMl !== undefined
        ? result.lockedWorkingMl : ticket.lockedWorkingMl,
      requestedWorkingMl: d?.dimensions.volume ?? null,
      achievedWorkingMl: measurements?.capacity.workingMl ?? null, brimMl: measurements?.capacity.brimMl ?? null
    }),
    measurements
  });
}

function measure(design, execution) {
  const geometry = execution.evaluate(design);
  const measurements = geometry.physicalMeasurements;
  if (!measurements.exterior.available && geometry.exterior.status !== 'legacy') {
    const invalid = ['invalid', 'invalid-input'].includes(geometry.exterior.status);
    return { ok: false, reason: invalid ? 'invalid-source' : 'exterior-unavailable',
      evaluations: 1, diagnostics: measurements.diagnostics };
  }
  return { ok: true, reason: null, stage: 'verified', method: 'measure', evaluations: 1, design,
    measurements, diagnostics: measurements.diagnostics };
}

function run(ticket, design, execution) {
  const { operation, intent, lockedWorkingMl, geometryOptions, maxEvaluations } = ticket;
  const options = { lockedWorkingMl, geometryOptions, maxEvaluations };
  switch (operation) {
    case 'generated-edit': return editGenerated(ticket, design, execution);
    case 'edit': return editPhysicalDesign(design, intent, options, execution);
    case 'solve': return solvePhysicalSize(design, intent, options, execution);
    case 'apply':
    case 'draft':
      if (lockedWorkingMl != null || design.dimensionLocks) {
        const proposed = operation === 'apply' ? intent?.proposedSize ?? null : undefined;
        return verifyProfileResize(design, { ...options, draftFromDefault: ticket.draftFromDefault }, proposed, execution);
      }
      return measure(design, execution);
    case 'measure': return measure(design, execution);
    default: return { ok: false, reason: 'invalid-operation' };
  }
}

export function createPhysicalEngine() {
  const owners = new Map();
  let session;
  function clear(context) {
    if (context == null) owners.clear();
    else owners.delete(context);
  }
  // A candidate cannot promote itself. Only an acknowledgement of this
  // exact Apply from the host can move the cached result to current.
  function adopt(ticket, sourceRevision) {
    const owner = owners.get(ticket.context);
    if (!owner?.applied || !equalSnapshot(owner.applied, ticket) ||
        !Number.isSafeInteger(sourceRevision) || sourceRevision < 1) return false;
    owners.delete(ticket.context);
    owner.applied = null;
    owner.identity = Object.freeze({ ...owner.identity, sourceRevision });
    owners.set('current', owner);
    return true;
  }
  function execute({ ticket, design: input }) {
    const stats = { preparations: 0, prepareMs: 0, derivations: 0, cacheHits: 0 };
    const reject = reason => project({ ok: false, reason }, ticket, stats);
    if (ticket.session !== session) {
      clear();
      session = ticket.session;
    }
    if (ticket.designId !== input.id || !validDimensions(input.dimensions) ||
        !['current', 'draft', 'candidate'].includes(ticket.context)) return reject('invalid-request');
    const owner = sourceFor(owners, ticket, input, stats);
    if (!owner) return reject('invalid-source');
    owner.applied = null;
    const { profile } = owner;
    const design = Object.freeze({ ...immutableGeometrySnapshot({ ...input, profile: null }), profile });
    const { height, diameter } = design.dimensions;
    // The legacy agreement check is size-dependent and potentially quadratic.
    if (profile.legacySamples && (owner.agreement?.height !== height || owner.agreement?.diameter !== diameter)) {
      const start = performance.now();
      const agrees = profilesAgree(profile.legacySamples, profile.editor, height, diameter);
      stats.prepareMs += performance.now() - start;
      if (profile.conflict !== !agrees) return reject('invalid-source');
      owner.agreement = { height, diameter };
    }
    const settings = ticket.geometryOptions ?? {};
    if (!equalSnapshot(settings, owner.settings)) {
      owner.settings = immutableGeometrySnapshot(settings);
      owner.geometry = owner.preview = null;
    }

    if (ticket.operation === 'display') {
      const cached = [owner.preview, owner.geometry].find(g => g &&
        sameConstruction(design.dimensions, g.physicalMeasurements.construction));
      // A worker replacement may have lost its one compatible construction.
      const geometry = cached ? geometryAtFill(cached, design.dimensions.fillLevel) : owner.derive(design, settings);
      if (cached) stats.cacheHits++;
      else { owner.geometry = geometry; stats.derivations++; }
      const start = performance.now();
      try {
        const payload = prepareDisplay(geometry, ticket.intent.spec);
        stats.displayMs = performance.now() - start;
        return payload.ok ? { ok: true, payload, stats } : { ok: false, reason: payload.reason };
      } catch {
        return { ok: false, reason: 'display-preparation-failed' };
      }
    }
    owner.preview = null;
    let base = null, last = null;
    const execution = { profile, evaluate(record, compact = false) {
      // Only the exact immutable starting construction may be read from
      // cache. A changed candidate always gets a fresh full verification.
      const initial = !compact && sameConstruction(record.dimensions, design.dimensions);
      const cached = initial && owner.geometry;
      if (cached && sameConstruction(record.dimensions, cached.physicalMeasurements.construction)) {
        stats.cacheHits++;
        last = geometryAtFill(cached, record.dimensions.fillLevel);
      } else {
        stats.derivations++;
        const geometry = owner.derive(record, settings, compact);
        if (compact) return geometry;
        last = geometry;
      }
      if (initial) {
        if (ticket.context !== 'candidate') owner.geometry = last;
        // A change of fill can keep the very same construction. Its final
        // working volume must not overwrite the evidence used to start it.
        base ??= startingEvidence(last.physicalMeasurements);
      }
      return last;
    } };

    const result = run(ticket, design, execution);
    // A protected draft preview can precede an explicit Apply. Its base is
    // still the free drawing, even when the proposal needs a different size.
    if (result.ok && ticket.phase === 'final' && ticket.operation === 'apply' && ticket.context !== 'current') {
      owner.geometry = last;
      owner.applied = ticket;
    } else if (result.ok && ticket.phase === 'final' && ticket.operation !== 'draft' && ticket.context !== 'candidate') {
      owner.geometry = last;
    }
    if (result.ok && ticket.context !== 'candidate' && last !== owner.geometry) {
      owner.preview = last;
    }
    // A drag uses the accepted construction's limit throughout. Keep limit
    // discovery out of the preview loop and every compact sizing trial.
    let rimRoundnessLimit = null;
    if (result.ok && (ticket.operation === 'measure' || ticket.phase === 'final')) {
      if (profile.kind === 'default') {
        rimRoundnessLimit = defaultRoundnessLimit(result.design.dimensions, design.dimensionLocks?.height);
      } else if (last?.construction === 'growth' && !design.dimensionLocks) {
        rimRoundnessLimit = orderedRoundnessLimit(last, settings);
      }
    }
    return project(result, ticket, stats, base, rimRoundnessLimit);
  }
  return { execute, clear, adopt };
}

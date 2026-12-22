import { createTrialDerivation, deriveDesignGeometry, geometryAtFill } from './deriveDesignGeometry';
import { selectDrawableGeometry, selectGeometryMeasurements, selectPhysicalMeasurements, selectWorkingVolume } from './geometrySelectors';

// Copy/freeze only plain domain data. Never freeze caller-owned document objects.
export function immutableGeometrySnapshot(value) {
  if (!value || typeof value !== 'object') return value;
  const copy = Array.isArray(value) ? value.map(immutableGeometrySnapshot)
    : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, immutableGeometrySnapshot(item)]));
  return Object.freeze(copy);
}
function freezeResult(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value); Object.values(value).forEach(item => freezeResult(item, seen));
  return Object.freeze(value);
}
export function equalSnapshot(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && equalSnapshot(a[key], b[key]));
}
function geometryInputs(design, options) {
  const p = design.profile, d = design.dimensions;
  return { profile: p && { kind: p.kind, sectionKind: p.sectionKind, points: p.points, legacySamples: p.legacySamples,
    editor: p.editor && { anchors: p.editor.anchors, segments: p.editor.segments } },
  dimensions: d && { height: d.height, diameter: d.diameter, thickness: d.thickness, rimRadius: d.rimRadius,
    rimRoundness: d.rimRoundness, rimMode: d.rimMode, rimAngle: d.rimAngle }, options };
}

/** One bounded, lazy cache per context. Publication never derives geometry.
 * Session identity resets document/design retention; revision changes on any
 * design publication, geometryRevision only on derivation/provenance inputs.
 * Comparison happens at publication boundaries, never via render-time JSON keys.
 */
export function createGeometryOwner(context, derive = deriveDesignGeometry) {
  if (!['current', 'draft', 'candidate'].includes(context)) throw new Error('Unknown geometry context');
  let snapshot = null, inputs = null, cached = null, retained = null, evaluation = null;
  let revision = 0, geometryRevision = 0;
  const owner = {
    publish(design, { sessionId = 'default', options = {} } = {}) {
      if (!design?.id) throw new Error('Geometry publication requires a stable design ID');
      const reset = !snapshot || snapshot.sessionId !== sessionId || snapshot.designId !== design.id;
      const nextInputs = geometryInputs(design, options);
      if (!reset && equalSnapshot(snapshot.design, design) && equalSnapshot(snapshot.options, options)) return snapshot;
      if (reset || !equalSnapshot(inputs, nextInputs)) { geometryRevision++; cached = null; }
      if (reset) retained = null;
      revision++;
      snapshot = immutableGeometrySnapshot({ context, sessionId, designId: design.id, revision, geometryRevision, design, options });
      inputs = geometryInputs(snapshot.design, snapshot.options);
      evaluation = null;
      return snapshot;
    },
    getSnapshot: () => snapshot,
    reset() { snapshot = null; inputs = null; cached = null; retained = null; evaluation = null; },
    evaluate() {
      if (!snapshot) return null;
      if (evaluation) return evaluation;
      if (!cached) cached = freezeResult(derive(snapshot.design, snapshot.options));
      else cached = geometryAtFill(cached, snapshot.design.dimensions?.fillLevel);
      const drawable = selectDrawableGeometry(cached);
      // All points and edges belong to the already deep-frozen geometry.
      // The selector can supply a fresh framing box for an open exterior.
      if (drawable) {
        Object.freeze(drawable.bounds);
        Object.freeze(drawable);
      }
      const invalidDraft = context === 'draft' && ['invalid', 'invalid-input'].includes(cached.exterior.status);
      const current = drawable ? { geometry: cached, drawable, sourceRevision: snapshot.revision } : null;
      if (context === 'draft' && current) retained = current;
      const preview = current || (invalidDraft ? retained : null);
      const measurements = selectGeometryMeasurements(cached);
      const physicalMeasurements = selectPhysicalMeasurements(cached);
      const d = snapshot.design.dimensions;
      // Only the publication wrappers are new. Re-walking the graph for
      // every target change would also revisit all supporting features.
      evaluation = Object.freeze({ snapshot, geometry: cached, measurements: Object.freeze(measurements), physicalMeasurements,
        workingVolume: Object.freeze(selectWorkingVolume(cached, d?.fillLevel, d?.volume)),
        preview: Object.freeze({ freshness: current ? 'current' : preview ? 'retained' : 'unavailable',
          geometry: preview?.geometry ?? null, drawable: preview?.drawable ?? null,
          sourceRevision: preview?.sourceRevision ?? null, currentRevision: snapshot.revision,
          measurements: current ? measurements : null, physicalMeasurements: current ? physicalMeasurements : null }) });
      return evaluation;
    }
  };
  return owner;
}

/** Isolated trial evaluator; never publishes to a current/draft owner or history. */
export function createSolverCandidateEvaluator(design, configuration = {}) {
  const base = immutableGeometrySnapshot(design);
  // Measurement trials need no publication, drawable or frozen graph of
  // diagnostics. Derive fresh physical geometry and keep only scalar results.
  if (configuration.measurementsOnly) {
    const derive = createTrialDerivation(base, immutableGeometrySnapshot(configuration.options));
    return patch => {
      const geometry = derive(patch);
      const d = { ...base.dimensions, ...patch };
      const physicalMeasurements = selectPhysicalMeasurements(geometry);
      return freezeResult({ geometry, physicalMeasurements,
        workingVolume: selectWorkingVolume(geometry, d.fillLevel, d.volume) }, new Set([physicalMeasurements]));
    };
  }
  const owner = createGeometryOwner('candidate');
  return dimensions => {
    owner.publish({ ...base, dimensions: { ...base.dimensions, ...dimensions } }, configuration);
    return owner.evaluate();
  };
}

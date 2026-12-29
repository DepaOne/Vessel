import { readProject } from '../utils/wareDocument';
import { immutableGeometrySnapshot } from '../domain/geometryOwnership';
import { createScheduler } from './scheduler';
import { createSyncTransport } from './syncTransport';
import { createJob, ownDesign, patchedDesign, validateJob } from './protocol';
import { createAcceptedSession } from './acceptedSession';
import { createPresentation } from './presentation';
import { createDraft } from './draftTransaction';
import { createRimScrub } from './rimScrub';
import { compatibleRim, roundnessPercent } from '../domain/rimRoundness';
import { measureErrors } from '../domain/sizingVerification';
import { defaultRoundnessLimit } from '../domain/defaultRim';
import { validSolidAppearance } from '../domain/solidAppearance';

let lifetimes = 0;
const navigationKeys = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight',
  'PageUp', 'PageDown', 'Home', 'End']);

function validSolidOverrides(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { grainStrength, wheelMarks, particleSize, particleDensity } = value;
  return Object.keys(value).length === 4 &&
    (grainStrength === null || (Number.isFinite(grainStrength) && grainStrength > 2 && grainStrength <= 10)) &&
    Number.isFinite(wheelMarks) && wheelMarks >= 0 && wheelMarks <= 100 &&
    Number.isFinite(particleSize) && particleSize >= .05 && particleSize <= 4 &&
    Number.isFinite(particleDensity) && particleDensity >= 0 && particleDensity <= 30;
}

// Isolated main-thread owner. Only this host installs answers. A queued
// command stores the intention until the preceding final has settled.
export function createEditHost({ design, document, lockedWorkingMl = null, requiresSaveAs, original,
  createTransport = createSyncTransport, onChange = () => {}, previewMs = 0, draftMs = 0,
  geometryOptions = {}, maxEvaluations, graceMs = 48, timeoutMs, presentation }) {
  const lifetime = ++lifetimes;
  const scheduler = createScheduler({ createTransport, graceMs, timeoutMs });
  let sessionNumber = 1, requestId = 0, transactionId = 0, inputSequence = 0, draftRevision = 0;
  let session = createAcceptedSession({ design, document, lockedWorkingMl, requiresSaveAs, original,
    session: String(sessionNumber) });
  const settings = immutableGeometrySnapshot(geometryOptions);
  let disposed = false, timer = null, pending = null, following = null;
  let gesture = null, draft = null, preview = null, measurements = null, error = null;
  let queued = false, rangeFeedback = null, rimRoundnessLimit = null, rimRoundnessMinimum = 0;
  let openReader = null, importReader = null;
  let opening = !!document;
  const confirmed = () => pending?.phase === 'final';
  const constrained = () => session.lock() !== null || !!session.current().dimensionLocks;
  const getSnapshot = () => Object.freeze(disposed ? { disposed: true, pending: false } : {
    ...session.snapshot(), ...view.state(), measurements, confirming: confirmed(), error, preview: draft ? draft.preview() : preview,
    draft: draft?.model() ?? null, rangeFeedback, rimRoundnessLimit: measurements ? rimRoundnessLimit : null,
    rimRoundnessMinimum: measurements ? rimRoundnessMinimum : 0,
    pending: !!(pending || following || queued || gesture?.changed),
    disposed
  });
  // Complete a physical sample AND its display before starting the newest
  // input. Cancelling either on every pointer move can starve drawing forever.
  // A superseded sample can illustrate motion only within this same gesture.
  // It never supplies a current overlay, Apply proposal or committed design.
  function publish() {
    if (disposed) return;
    if (queued) {
      view.markPending();
      if (timer === null && !pending && !view.state().displayPending) {
        queued = false;
        if (draft) dispatch('draft', draft.model(), null, 'preview', 'draft');
        else dispatch('edit', gesture.start, { type: 'set-parameter', designId: gesture.start.id,
          parameter: gesture.parameter, value: gesture.value }, 'preview', 'current', gesture.scrub);
        return;
      }
    }
    onChange(getSnapshot());
  }

  const view = createPresentation({ scheduler, presentation, publish, nextId: () => ++requestId,
    rememberDraft: (design, ticket) => draft.remember(design, ticket) });

  function schedulePreview(delay) {
    if (queued) return;
    queued = true;
    // Batch same-turn inputs. When busy, the completion callback drains the
    // single latest value directly, with no additional sleep between jobs.
    if (delay || (!pending && !view.state().displayPending)) {
      timer = setTimeout(() => { timer = null; publish(); }, delay);
    }
  }

  function invalidate(all = false) {
    view.invalidate();
    clearTimeout(timer);
    timer = null;
    queued = false;
    rangeFeedback = preview = null;
    if (all) {
      pending = following = null;
      scheduler.invalidate();
    } else {
      if (!confirmed()) pending = null;
      scheduler.invalidatePreview();
    }
  }

  function settle() {
    const next = following;
    following = null;
    if (next) return next();
    if (gesture && !gesture.start) {
      gesture.start = session.current();
      gesture.priorError = error;
      if (gesture.changed) { error = null; schedulePreview(previewMs); }
    }
    publish();
  }

  // A first measurement (including after Open or Undo) is replaceable work.
  // If it was interrupted before a view existed, restore by measuring again.
  function restoreCurrent() {
    if (presentation && !measurements && !confirmed() && !following && !gesture && !draft) {
      return measure();
    }
    view.restore();
    publish();
    return true;
  }

  function dispatch(operation, subject, intent, phase, context = 'current', scrub = null, retry = null) {
    view.invalidate();
    const priorError = error;
    if (operation === 'edit' && subject.dimensions.rimRadius > 0 &&
        ['rimMode', 'rimAngle', 'wallThickness'].includes(intent.parameter)) {
      const percent = roundnessPercent(subject.dimensions, measurements);
      if (percent != null) intent = { ...intent, rimRoundness: percent };
    }
    if (scrub) {
      const value = retry ?? scrub.begin(roundnessPercent(subject.dimensions, measurements) ?? 0, intent.value,
        measurements ? rimRoundnessMinimum : 0, measurements ? rimRoundnessLimit ?? 100 : 100,
        constrained() || rimRoundnessLimit == null);
      intent = { ...intent, value };
    }
    if (operation === 'edit' && subject.profile.sectionKind !== 'complete-exterior') operation = 'generated-edit';
    const base = session.current();
    const version = session.identity();
    const editing = context === 'draft';
    const draftOwner = draft;
    const modelSequence = editing ? draft.sequence() : 0;
    const ticket = {
      ...version, lifetime, context, modelSequence, phase, intent, operation,
      draftFromDefault: editing && base.profile.kind === 'default',
      transactionId, inputSequence, requestId: ++requestId, lockedWorkingMl: session.lock(),
      geometryOptions: settings, maxEvaluations
    };
    if (context !== 'current') {
      // A changed model can have the same IDs, source lengths and bounds.
      const revision = editing ? draftRevision : ticket.requestId;
      ticket.sourceRevision = ticket.geometryRevision = ticket.publicationRevision = revision;
    }
    const job = createJob(subject, { ...ticket, startMeasurements: context === 'current' ? measurements : null });
    pending = job.ticket;
    // A finish can change while Open or Undo is still measuring. Keep the
    // in-flight measurement only when every non-material input is identical.
    const sameInputs = design => operation === 'measure' && design.profile === base.profile &&
      design.dimensions === base.dimensions && design.dimensionLocks === base.dimensionLocks &&
      design.preferences === base.preferences && session.lock() === ticket.lockedWorkingMl;
    const current = () => !disposed && pending === job.ticket &&
      ((session.current() === base && session.identity().publicationRevision === version.publicationRevision) ||
        sameInputs(session.current())) &&
      (!editing || (draft === draftOwner && (queued ||
        (draft.model() === subject && draft.sequence() === modelSequence))));
    const delivered = (result, authority) => {
      if (!current()) return;
      pending = null;
      if (opening) {
        opening = false;
        if (operation === 'measure' && result.ok && !gesture) {
          const converted = compatibleRim(subject, result.measurements);
          if (converted) {
            session.upgradeRim(converted);
            return measure();
          }
        }
      }
      if (scrub) {
        const { retry: next, limit, lower, excess } = scrub.check(intent.value, result);
        if (limit != null) {
          if (lower) rimRoundnessMinimum = limit;
          else rimRoundnessLimit = limit;
          if (gesture?.scrub === scrub) gesture.value = Math.min(100, Math.max(0, Number((gesture.value - excess).toFixed(5))));
        }
        if (next != null) return dispatch(operation, subject, intent, phase, context, scrub, next);
      }
      const provisional = operation === 'draft' || (phase === 'preview' && operation !== 'measure');
      if (!provisional && result.ok) {
        rimRoundnessLimit = result.rimRoundnessLimit;
        rimRoundnessMinimum = 0;
      }
      if (phase === 'final') rangeFeedback = null;
      if (gesture && provisional && result.ok) {
        // Display-only inspector feedback. The next solve still uses the
        // immutable gesture start, accepted measurements and original lock.
        rangeFeedback = Object.freeze({ measurements: result.measurements, patch: result.patch });
      }
      if (queued && provisional) {
        if (result.ok) view.show(patchedDesign(subject, result.patch), result.measurements, authority, null, true);
        publish();
        return;
      }
      error = result.ok ? (operation === 'measure' ? priorError : null) : result.reason;
      if (operation === 'draft' || (editing && !result.ok)) {
        draft.present(result, authority, !!presentation);
      } else if (operation === 'measure') {
        measurements = result.measurements;
        if (measurements && subject.dimensionLocks && Object.values(measureErrors(measurements,
          subject.dimensionLocks)).some(e => !e.passed)) error = 'lock-mismatch';
      } else if (phase === 'preview') {
        preview = result.ok ? Object.freeze({ ticket: authority, measurements: result.measurements,
          patch: result.patch, freshness: 'current' }) : null;
      } else if (result.ok) {
        const next = patchedDesign(subject, result.patch);
        session.commit(next, result.lockedWorkingMl, intent?.parameter ?? operation);
        measurements = result.measurements;
        if (operation === 'apply') scheduler.adopt(authority, session.identity().sourceRevision);
        if (editing) draft = null;
      }
      if (!result.ok && context === 'candidate') scheduler.release('candidate');
      if (result.ok) {
        view.show(provisional ? patchedDesign(subject, result.patch) : session.current(),
          result.measurements, authority, provisional ? null : session.identity(), provisional);
      } else if (editing) view.rejectDraft(draft.preview()?.retained);
      else if (operation === 'measure') view.reset();
      else if (!measurements && presentation && !following && !gesture) return restoreCurrent();
      else if (!gesture || !rangeFeedback) view.restore();
      settle();
    };
    if (!validateJob(job)) {
      delivered({ ok: false, reason: 'invalid-request', measurements: null }, job.ticket);
      return false;
    }
    const submitted = scheduler.submit(job, delivered, current);
    if (current()) publish();
    return submitted;
  }

  function confirm(action) {
    if (disposed || draft) return false;
    if (gesture) gesture.controls.end();
    if (confirmed()) {
      if (following) return false;
      following = action;
      return true;
    }
    return action();
  }
  function executeEdit(parameter, value, start, feedback = null, scrub = null) {
    invalidate();
    rangeFeedback = feedback;
    if (!start) error = null;
    importReader = null;
    const source = start ?? session.current();
    return dispatch('edit', source, { type: 'set-parameter', designId: source.id, parameter, value }, 'final', 'current', scrub);
  }
  function edit(parameter, value) {
    return confirm(() => {
      transactionId++;
      inputSequence++;
      if (parameter === 'lockHeight' || parameter === 'lockDiameter') {
        const axis = parameter === 'lockHeight' ? 'height' : 'diameter';
        const current = session.current();
        const locks = { ...current.dimensionLocks };
        if (typeof value !== 'boolean' || (value && !measurements?.material.available)) return false;
        if (value === (locks[axis] != null)) return true;
        if (value) locks[axis] = measurements.material[axis];
        else delete locks[axis];
        const next = { ...current };
        if (Object.keys(locks).length) next.dimensionLocks = locks;
        else delete next.dimensionLocks;
        // No geometry changed. Keep the accepted full-precision evidence
        // and the existing display rather than re-deriving a rounded value.
        importReader = error = null;
        session.commit(ownDesign(next), session.lock(), parameter);
        // The old stop describes a different set of free axes. On an
        // ordered wall the first drag verifies its new limit in the worker.
        rimRoundnessMinimum = 0;
        rimRoundnessLimit = next.profile.kind === 'default' ?
          defaultRoundnessLimit(next.dimensions, locks.height) : null;
        publish();
        return true;
      }
      return executeEdit(parameter, value);
    });
  }

  function beginGesture(parameter, pointer = false) {
    if (disposed || draft || gesture || following) return null;
    if (!confirmed()) invalidate();
    importReader = null;
    const g = { parameter, changed: false, start: confirmed() ? null : session.current(),
      scrub: pointer && parameter === 'rimRoundness' ? createRimScrub() : null,
      priorError: error, keys: new Set() };
    gesture = g;
    transactionId++;
    function input(value) {
      if (g !== gesture) return false;
      inputSequence++;
      g.changed = true;
      g.value = value;
      g.scrub?.input(value);
      if (!confirmed()) {
        preview = null;
        schedulePreview(previewMs);
      }
      publish();
      return true;
    }
    function end(value) {
      if (g !== gesture) return false;
      if (value !== undefined) { g.value = value; g.changed = true; inputSequence++; }
      if (!g.changed) return cancel();
      // A release queued behind another final has no previews of its own.
      // Let the preceding verified result replace its provisional feedback.
      const feedback = g.start ? rangeFeedback : null;
      gesture = null;
      if (!confirmed()) invalidate();
      return confirm(() => executeEdit(parameter, g.value, g.start, feedback, g.scrub));
    }
    function cancel() {
      if (g !== gesture) return false;
      gesture = null;
      // A preceding release still owns its final. Only revoke this gesture's
      // replaceable samples and restore the last accepted packet.
      if (confirmed()) { publish(); return true; }
      invalidate();
      error = g.priorError;
      return restoreCurrent();
    }
    g.controls = Object.freeze({ input, end, cancel,
      keyDown(key) {
        if (g !== gesture || !navigationKeys.has(key)) return false;
        g.keys.add(key);
        return true;
      },
      keyUp(key) {
        if (g !== gesture || !g.keys.delete(key)) return false;
        return g.keys.size ? true : end();
      }
    });
    return g.controls;
  }

  function measure() {
    if (disposed || confirmed() || draft || gesture) return false;
    invalidate();
    return dispatch('measure', session.current(), null, 'preview');
  }
  // The inspector previews the gesture locally. Only its validated final value
  // enters design history, with no invalidation of an accepted or pending view.
  function setSolidAppearance(solid, overrides) {
    if (gesture || (solid === undefined && overrides === undefined)) return false;
    const value = solid === undefined ? undefined : { ...solid };
    const local = overrides === undefined ? undefined : { ...overrides };
    if ((value && !validSolidAppearance(value)) || (local && !validSolidOverrides(local))) return false;
    return confirm(() => {
      session.commitSolid(value, local);
      publish();
      return true;
    });
  }
  function restore(undo) {
    return confirm(() => {
      importReader = null;
      const label = session.restore(undo);
      if (label === 'solid') { publish(); return true; }
      invalidate();
      if (!label) { restoreCurrent(); return false; }
      transactionId++;
      if (label === 'construction') return restoreCurrent();
      view.reset();
      measurements = error = null;
      return measure();
    });
  }

  function beginDraft() {
    if (disposed || draft || confirmed() || gesture) return null;
    invalidate();
    transactionId++;
    draftRevision++;
    importReader = error = null;
    const controller = createDraft(session.current(), {
      active: () => draft === controller,
      changed() {
        if (confirmed()) invalidate(true);
        error = null;
        inputSequence++;
        draftRevision++;
        schedulePreview(draftMs);
        publish();
      },
      flush() {
        if (draft !== controller || confirmed()) return false;
        if (!queued && (pending || draft.preview())) return true;
        invalidate();
        return dispatch('draft', draft.model(), null, 'preview', 'draft');
      },
      requestApply(accepted, finalModel, referencesOnly) {
        if (confirmed()) return false;
        // Drawing references cannot change a measurement, a lock or a mesh.
        // Keep the existing current result across Apply and its history entry.
        if (referencesOnly) {
          invalidate(true);
          session.commit(finalModel(), session.lock(), 'construction');
          scheduler.release('draft');
          draft = error = null;
          return restoreCurrent();
        }
        invalidate();
        // Flush an outstanding locked preview for explicit approval. A new
        // solve cannot implicitly accept a resize the editor has never seen.
        if (constrained() && !accepted) {
          return dispatch('draft', draft.model(), null, 'final', 'draft');
        }
        const intent = constrained() ? { proposedSize: accepted.proposedSize } : null;
        return dispatch('apply', finalModel(), intent, 'final', 'draft');
      },
      cancel() {
        invalidate(true);
        scheduler.release('draft');
        draft = error = null;
        return restoreCurrent();
      }
    });
    draft = controller;
    publish();
    return controller.controls;
  }

  function beginOpen() {
    if (disposed) return null;
    const token = {};
    openReader = token;
    return {
      cancel() { if (openReader === token) openReader = null; },
      complete(json, original = null) {
        if (openReader !== token) return false;
        openReader = null;
        let parsed;
        try { parsed = readProject(json); } catch { return false; }
        invalidate(true);
        view.reset();
        scheduler.release();
        gesture = draft = importReader = measurements = error = null;
        opening = true;
        session = createAcceptedSession({ document: parsed.document, requiresSaveAs: parsed.requiresSaveAs,
          original: parsed.requiresSaveAs ? original : null, openedHandle: original, session: String(++sessionNumber) });
        publish();
        return true;
      }
    };
  }

  function beginImport() {
    if (disposed || draft || gesture || confirmed() || constrained()) return null;
    const token = {};
    importReader = token;
    const start = session.current();
    return {
      cancel() { if (importReader === token) importReader = null; },
      complete(profile, size = {}) {
        if (importReader !== token || session.current() !== start || !profile) return false;
        importReader = null;
        invalidate();
        transactionId++;
        const dimensions = { ...start.dimensions };
        if (size.height !== undefined) dimensions.height = size.height;
        if (size.diameter !== undefined) dimensions.diameter = size.diameter;
        if (!profile.sectionKind) {
          delete dimensions.rimMode;
          delete dimensions.rimAngle;
        }
        return dispatch('apply', ownDesign({ ...start, dimensions, profile }), null, 'final', 'candidate');
      }
    };
  }

  return {
    getSnapshot, setPresentation: settings => !disposed && view.set(settings),
    document: () => session?.document(), history: () => session?.history(), stats: scheduler.stats,
    edit, beginGesture, measure, beginDraft, beginOpen, beginImport, setSolidAppearance,
    undo: () => restore(true), redo: () => restore(false),
    async saveSnapshot(destination) {
      if (disposed || draft || gesture || confirmed() || following || openReader) return { ok: false, reason: 'busy' };
      const captured = session;
      const snapshot = await captured.capture(destination);
      return captured === session && !disposed ? snapshot : { ok: false, reason: 'obsolete-session' };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      invalidate(true);
      session = gesture = draft = openReader = importReader = measurements = null;
      view.reset();
      scheduler.dispose();
    }
  };
}

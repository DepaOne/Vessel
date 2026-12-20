import { readProject } from '../utils/wareDocument';
import { immutableGeometrySnapshot } from '../domain/geometryOwnership';
import { createScheduler } from './scheduler';
import { createSyncTransport } from './syncTransport';
import { createJob, ownDesign, patchedDesign, validateJob } from './protocol';
import { createAcceptedSession } from './acceptedSession';
import { createPresentation } from './presentation';
import { createDraft } from './draftTransaction';

let lifetimes = 0;
const navigationKeys = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight',
  'PageUp', 'PageDown', 'Home', 'End']);

// Isolated main-thread owner. Only this host installs answers. A queued
// command stores the intention until the preceding final has settled.
export function createEditHost({ design, document, lockedWorkingMl = null, requiresSaveAs, original,
  createTransport = createSyncTransport, onChange = () => {}, previewMs = 16, draftMs = 120,
  geometryOptions = {}, maxEvaluations, graceMs, timeoutMs, presentation, adaptive = true, restoreMs = 100 }) {
  const lifetime = ++lifetimes;
  const scheduler = createScheduler({ createTransport, graceMs, timeoutMs });
  let sessionNumber = 1, requestId = 0, transactionId = 0, inputSequence = 0, draftRevision = 0;
  let session = createAcceptedSession({ design, document, lockedWorkingMl, requiresSaveAs, original,
    session: String(sessionNumber) });
  const settings = immutableGeometrySnapshot(geometryOptions);
  let disposed = false, timer = null, pending = null, following = null;
  let gesture = null, draft = null, preview = null, measurements = null, error = null;
  let openReader = null, importReader = null;
  const confirmed = () => pending?.phase === 'final';
  const getSnapshot = () => Object.freeze(disposed ? { disposed: true, pending: false } : {
    ...session.snapshot(), ...view.state(), measurements, confirming: confirmed(), error, preview: draft ? draft.preview() : preview,
    draft: draft?.model() ?? null, pending: !!(pending || following || timer !== null || gesture?.changed),
    disposed
  });
  const publish = () => { if (!disposed) onChange(getSnapshot()); };

  const view = createPresentation({ scheduler, presentation, adaptive, restoreMs, publish, nextId: () => ++requestId });

  function invalidate(all = false) {
    view.invalidate();
    clearTimeout(timer);
    timer = null;
    preview = null;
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
      if (gesture.changed) { error = null; scheduleGesture(); }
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

  function dispatch(operation, subject, intent, phase, context = 'current') {
    view.invalidate();
    const priorError = error;
    if (operation === 'edit' && subject.profile.sectionKind !== 'complete-exterior') operation = 'generated-edit';
    const base = session.current();
    const version = session.identity();
    const editing = context === 'draft';
    const modelSequence = editing ? draft.sequence() : 0;
    const ticket = {
      ...version, lifetime, context, modelSequence, phase, intent, operation,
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
    const current = () => !disposed && pending === job.ticket && session.current() === base &&
      session.identity().publicationRevision === version.publicationRevision &&
      (!editing || (draft?.model() === subject && draft.sequence() === modelSequence));
    const delivered = (result, authority) => {
      if (!current()) return;
      pending = null;
      error = result.ok ? (operation === 'measure' ? priorError : null) : result.reason;
      if (operation === 'draft' || (editing && !result.ok)) {
        draft.present(result, authority);
      } else if (operation === 'measure') {
        measurements = result.measurements;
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
        const provisional = operation === 'draft' || (phase === 'preview' && operation !== 'measure');
        view.show(provisional ? patchedDesign(subject, result.patch) : session.current(),
          result.measurements, authority, provisional ? null : session.identity(), provisional);
      } else if (editing) view.rejectDraft(draft.preview()?.retained);
      else if (operation === 'measure') view.reset();
      else if (!measurements && presentation && !following && !gesture) return restoreCurrent();
      else view.restore();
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
  function executeEdit(parameter, value, start) {
    invalidate();
    error = importReader = null;
    const source = start ?? session.current();
    return dispatch('edit', source, { type: 'set-parameter', designId: source.id, parameter, value }, 'final');
  }
  function edit(parameter, value) {
    return confirm(() => {
      transactionId++;
      inputSequence++;
      return executeEdit(parameter, value);
    });
  }

  function scheduleGesture() {
    const g = gesture;
    if (timer !== null || !g.start) return;
    timer = setTimeout(() => {
      if (gesture !== g) return;
      timer = null;
      dispatch('edit', g.start, { type: 'set-parameter', designId: g.start.id,
        parameter: g.parameter, value: g.value }, 'preview');
    }, previewMs);
  }

  function beginGesture(parameter) {
    if (disposed || draft || gesture || following) return null;
    invalidate();
    importReader = null;
    const g = { parameter, changed: false, start: confirmed() ? null : session.current(), keys: new Set() };
    gesture = g;
    transactionId++;
    function input(value) {
      if (g !== gesture) return false;
      inputSequence++;
      g.changed = true;
      g.value = value;
      // Keep the original cadence deadline and revoke the previous answer now.
      if (!confirmed()) {
        view.invalidate();
        pending = null;
        scheduler.invalidatePreview();
        preview = error = null;
        scheduleGesture();
      }
      publish();
      return true;
    }
    function end(value) {
      if (g !== gesture) return false;
      if (value !== undefined) { g.value = value; g.changed = true; inputSequence++; }
      gesture = null;
      invalidate();
      if (!g.changed) return restoreCurrent();
      return confirm(() => executeEdit(parameter, g.value, g.start));
    }
    g.controls = Object.freeze({ input, end,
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
  function restore(undo) {
    return confirm(() => {
      invalidate();
      importReader = null;
      if (!session.restore(undo)) { restoreCurrent(); return false; }
      view.reset();
      measurements = error = null;
      transactionId++;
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
        else { view.invalidate(); scheduler.invalidatePreview(); pending = null; }
        error = null;
        inputSequence++;
        draftRevision++;
        if (timer === null) timer = setTimeout(() => {
          if (draft !== controller) return;
          timer = null;
          dispatch('draft', draft.model(), null, 'preview', 'draft');
        }, draftMs);
        publish();
      },
      flush() {
        if (draft !== controller || confirmed()) return false;
        if (timer === null && (pending || draft.preview())) return true;
        clearTimeout(timer);
        timer = null;
        return dispatch('draft', draft.model(), null, 'preview', 'draft');
      },
      requestApply(accepted) {
        if (confirmed()) return false;
        invalidate();
        // Flush an outstanding locked preview for explicit approval. A new
        // solve cannot implicitly accept a resize the editor has never seen.
        if (session.lock() !== null && !accepted) {
          return dispatch('draft', draft.model(), null, 'final', 'draft');
        }
        const intent = session.lock() !== null ? { proposedSize: accepted.proposedSize } : null;
        return dispatch('apply', draft.model(), intent, 'final', 'draft');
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
        session = createAcceptedSession({ document: parsed.document, requiresSaveAs: parsed.requiresSaveAs,
          original: parsed.requiresSaveAs ? original : null, session: String(++sessionNumber) });
        publish();
        return true;
      }
    };
  }

  function beginImport() {
    if (disposed || draft || gesture || confirmed() || session.lock() !== null) return null;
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
    edit, beginGesture, measure, beginDraft, beginOpen, beginImport,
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

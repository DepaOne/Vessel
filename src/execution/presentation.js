import { equalSnapshot } from '../domain/geometryOwnership';
import { validDisplaySpec } from '../rendering/displayValidation';
import { createJob } from './protocol';

// Display requests borrow the execution scheduler's single replaceable slot.
// A settled physical command never waits for, or depends on, a mesh.
export function createPresentation({ presentation, adaptive, restoreMs, scheduler, nextId, publish }) {
  let settings = null, revision = 0, pending = null, timer = null;
  let accepted = null, target = null, committed = null, visible = null, error = null;
  const state = () => ({ display: visible, displayPending: !!pending, displayError: error });

  function invalidate() {
    clearTimeout(timer);
    timer = null;
    if (pending) scheduler.invalidatePreview();
    pending = null;
    target = null;
    error = null;
    if (visible && visible.freshness === 'current') {
      visible = Object.freeze({ ...visible, freshness: 'pending', measurements: null });
    }
  }

  function reset() {
    invalidate();
    accepted = committed = visible = null;
  }

  function request(quality) {
    if (!settings || !target) return;
    const { design, measurements, fields, physicalRequestId } = target;
    const spec = { ...settings, quality };
    const job = createJob(design, { ...fields, requestId: nextId(), phase: 'preview',
      operation: 'display', displayMeasurements: measurements,
      intent: { physicalRequestId, presentationRevision: ++revision, spec } });
    pending = job.ticket;
    const live = () => pending === job.ticket;
    scheduler.submit(job, (result, ticket, validationMs) => {
      if (!live()) return;
      pending = null;
      if (result.ok) {
        visible = Object.freeze({ ticket, spec: ticket.intent.spec, measurements, payload: result.payload,
          validationMs, stats: result.stats, freshness: 'current' });
        if (target === accepted) committed = visible;
        if (quality === 'preview' && fields.context === 'draft') {
          timer = setTimeout(() => {
            timer = null;
            request('full');
            publish();
          }, restoreMs);
        }
      } else {
        error = result.reason;
        if (visible?.measurements !== measurements) visible = null;
      }
      publish();
    }, live);
  }

  function set(next) {
    const style = { mode: next?.mode, roughness: next?.roughness ?? 0 };
    if (!validDisplaySpec({ ...style, quality: 'full' })) return false;
    if (equalSnapshot(settings, style) && !error) return true;
    const previous = target;
    invalidate();
    settings = style;
    target = previous;
    if (visible?.spec.mode !== style.mode) visible = null;
    request('full');
    publish();
    return true;
  }

  function show(design, measurements, ticket, identity, provisional) {
    invalidate();
    const fields = { ...ticket, ...identity, context: identity ? 'current' : ticket.context };
    target = { design, measurements, fields, physicalRequestId: ticket.requestId };
    if (!provisional) {
      accepted = target;
      committed = null;
    }
    request(adaptive && provisional && settings?.mode !== 'section' ? 'preview' : 'full');
  }

  function restore() {
    invalidate();
    target = accepted;
    visible = committed;
    if (settings && (!visible || visible.spec.mode !== settings.mode || visible.spec.roughness !== settings.roughness)) {
      visible = null;
      request('full');
    }
  }

  function rejectDraft(retained) {
    invalidate();
    visible = retained && visible?.ticket.context === 'draft' &&
      visible.ticket.sourceRevision === retained.sourceRevision ?
      Object.freeze({ ...visible, freshness: 'retained', measurements: null }) : null;
  }

  if (presentation) {
    settings = { mode: presentation.mode, roughness: presentation.roughness ?? 0 };
    if (!validDisplaySpec({ ...settings, quality: 'full' })) throw new Error('Invalid display settings');
  }
  return { state, invalidate, reset, restore, rejectDraft, set, show };
}

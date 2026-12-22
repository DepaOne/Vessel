import { equalSnapshot } from '../domain/geometryOwnership';
import { validConstruction } from '../domain/profileConstruction';
import { ownDesign, patchedDesign } from './protocol';

// The live model is always the freely edited source. A compensation preview
// is a separate proposal tied to that exact model sequence.
export function createDraft(start, { active, changed, requestApply, cancel, flush }) {
  let model = start, sequence = 0, preview = null, retained = null;
  const past = [], future = [];
  function replace(next) {
    model = next;
    sequence++;
    preview = null;
    changed();
    return true;
  }
  function change(next, { recordHistory = true } = {}) {
    if (!active() || next?.id !== start.id || !next.profile || !next.dimensions) return false;
    const { height, diameter } = next.dimensions;
    const { mirror, lockRight } = next.preferences ?? {};
    const preferences = start.preferences && typeof mirror === 'boolean' && typeof lockRight === 'boolean'
      ? { preferences: { ...start.preferences, mirror, lockRight } } : {};
    const edited = ownDesign({ ...start, ...preferences, profile: next.profile,
      dimensions: { ...start.dimensions, height, diameter } });
    if (equalSnapshot(edited, model)) return true;
    // The canvas owns its local anchor undo stack, one snapshot per gesture.
    // Avoid keeping every raw mousemove in a second stack.
    if (recordHistory) {
      past.push(model);
      if (past.length > 100) past.shift();
    }
    future.length = 0;
    return replace(edited);
  }
  function move(from, to) {
    if (!active() || !from.length) return false;
    to.push(model);
    return replace(from.pop());
  }
  // In a viewport, remember the last packet that actually made it through
  // display preparation. A newer physical result may never reach the scene.
  function remember(design, ticket) {
    retained = Object.freeze({ design, sourceRevision: ticket.sourceRevision });
  }
  function present(result, ticket, hasDisplay) {
    if (result.ok) {
      const { height, diameter } = result.patch.dimensions;
      if (!hasDisplay) remember(patchedDesign(model, result.patch), ticket);
      preview = Object.freeze({ freshness: 'current', ticket, measurements: result.measurements,
        proposedSize: Object.freeze({ height, diameter }) });
    } else if (result.reason === 'invalid-source' && retained) {
      preview = Object.freeze({ freshness: 'retained', retained, measurements: null, ticket });
    } else {
      retained = null;
      preview = null;
    }
  }
  return {
    model: () => model, sequence: () => sequence, preview: () => preview, present, remember,
    controls: Object.freeze({
      change, flush: () => active() && flush(), undo: () => move(past, future), redo: () => move(future, past),
      apply(accepted, construction) {
        if (!active() || (accepted !== undefined &&
            (accepted !== preview || preview?.freshness !== 'current'))) return false;
        if (construction !== undefined && !validConstruction(construction)) return false;
        // Grid edits don't publish physical revisions. Attach them only once
        // the host accepts the final request, in the same transaction.
        const referencesOnly = construction !== undefined && equalSnapshot(model, start);
        return requestApply(accepted, () => {
          if (construction !== undefined) model = patchedDesign(model, {
            preferences: { ...model.preferences, construction }
          });
          return model;
        }, referencesOnly);
      },
      cancel: () => active() && cancel()
    })
  };
}

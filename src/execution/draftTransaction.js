import { equalSnapshot } from '../domain/geometryOwnership';
import { ownDesign, patchedDesign } from './protocol';

// The live model is always the freely edited source. A compensation preview
// is a separate proposal tied to that exact model sequence.
export function createDraft(start, { active, changed, requestApply, cancel }) {
  let model = start, sequence = 0, preview = null, retained = null;
  const past = [], future = [];
  function replace(next) {
    model = next;
    sequence++;
    preview = null;
    changed();
    return true;
  }
  function change(next) {
    if (!active() || next?.id !== start.id || !next.profile || !next.dimensions) return false;
    const { height, diameter } = next.dimensions;
    const edited = ownDesign({ ...start, profile: next.profile, dimensions: { ...start.dimensions, height, diameter } });
    if (equalSnapshot(edited, model)) return true;
    past.push(model);
    if (past.length > 100) past.shift();
    future.length = 0;
    return replace(edited);
  }
  function move(from, to) {
    if (!active() || !from.length) return false;
    to.push(model);
    return replace(from.pop());
  }
  function present(result, ticket) {
    if (result.ok) {
      const { height, diameter } = result.patch.dimensions;
      retained = Object.freeze({ design: patchedDesign(model, result.patch), sourceRevision: ticket.sourceRevision });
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
    model: () => model, sequence: () => sequence, preview: () => preview, present,
    controls: Object.freeze({
      change, undo: () => move(past, future), redo: () => move(future, past),
      apply(accepted) {
        if (!active() || (accepted !== undefined &&
            (accepted !== preview || preview?.freshness !== 'current'))) return false;
        return requestApply(accepted);
      },
      cancel: () => active() && cancel()
    })
  };
}

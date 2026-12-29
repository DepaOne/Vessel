import {
  createDesignHistory, pushDesignEdit, undoDesignHistory, redoDesignHistory
} from '../domain/designHistory';
import { versionDocument } from '../utils/wareDocument';
import { equalSnapshot, immutableGeometrySnapshot } from '../domain/geometryOwnership';
import { defaultSolidOverrides } from '../domain/solidAppearance';
import { ownDesign, patchedDesign, seal } from './protocol';

const physicalInputs = ['height', 'diameter', 'thickness', 'rimRadius', 'rimRoundness', 'rimMode', 'rimAngle'];

// Owned entirely by the host. A session is replaced even for an identical
// reopen, clearing transient Volume anchors and per-piece Solid overrides.
export function createAcceptedSession({ design, document, lockedWorkingMl = null, session,
  requiresSaveAs = false, original = null, openedHandle = null }) {
  if (document) {
    const placement = document.placements.find(p => p.id === document.workspace.activePlacementId);
    design = document.designs[placement.designId];
  }
  let current = ownDesign(design);
  let project = document && immutableGeometrySnapshot(document);
  const openedVersion = document?.version;
  let lock = lockedWorkingMl;
  let solidOverrides = defaultSolidOverrides;
  let history = createDesignHistory();
  const anchors = new WeakMap();
  let publicationRevision = 1, geometryRevision = 1, sourceRevision = 1, epoch = 1;
  const identity = () => ({ session, epoch, publicationRevision, geometryRevision, sourceRevision });

  function publish(next, anchor) {
    const sourceChanged = !equalSnapshot(current.profile, next.profile);
    if (sourceChanged) sourceRevision++;
    if (sourceChanged || physicalInputs.some(k => current.dimensions[k] !== next.dimensions[k])) {
      geometryRevision++;
    }
    current = next;
    lock = anchor;
    publicationRevision++;
    if (project) project = Object.freeze(versionDocument({ ...project,
      designs: Object.freeze({ ...project.designs, [next.id]: next }) }));
    if (openedHandle && project?.version > openedVersion) {
      original = openedHandle;
      requiresSaveAs = true;
    }
  }

  function commit(next, anchor, label) {
    const changed = !equalSnapshot(current, next);
    if (changed) {
      history = pushDesignEdit(history, current.id, current, next, label);
      const entries = history.byDesign[current.id].past;
      anchors.set(entries[entries.length - 1], { before: lock, after: anchor });
    }
    if (changed || lock !== anchor) publish(changed ? next : current, anchor);
  }

  // Keep particles, wheel marks and strength above 2× on the active piece
  // in memory. Only a material change publishes a new design.
  function installSolid({ material, solidOverrides: overrides }) {
    solidOverrides = Object.freeze(overrides);
    if (!equalSnapshot(material, current.material)) publish(patchedDesign(current, { material }), lock);
  }

  function commitSolid(solid, overrides = solidOverrides) {
    const before = { material: current.material, solidOverrides };
    const material = solid ? { ...current.material, solid } : current.material;
    const after = { material, solidOverrides: overrides };
    if (equalSnapshot(before, after)) return;
    history = pushDesignEdit(history, current.id, before, after, 'solid');
    installSolid(after);
  }

  function restore(undo) {
    const stack = history.byDesign[current.id];
    const entry = undo ? stack?.past[stack.past.length - 1] : stack?.future[0];
    if (!entry) return false;
    const restored = (undo ? undoDesignHistory : redoDesignHistory)(history, current.id);
    history = restored.history;
    if (restored.label === 'solid') {
      installSolid(restored.design);
      return restored.label;
    }
    epoch++;
    publish(ownDesign(restored.design), anchors.get(entry)[undo ? 'before' : 'after']);
    return restored.label;
  }

  // This isolated path takes a snapshot only. File handles and writes stay
  // with the existing file owner. Preserve protection after a copy is saved.
  async function capture(destination) {
    const captured = { ok: true, document: project, design: current, requiresSaveAs };
    if (requiresSaveAs && !destination) return { ok: false, reason: 'save-as-required' };
    if (original) {
      const same = original === destination || (typeof destination?.isSameEntry === 'function' ?
        await destination.isSameEntry(original) : original.name === destination?.name);
      if (same) return { ok: false, reason: 'protected-original' };
    }
    return Object.freeze(captured);
  }

  return {
    identity, commit, commitSolid, restore, capture, document: () => project,
    upgradeRim(dimensions) {
      publish(ownDesign({ ...current, dimensions }), lock);
    },
    current: () => current, lock: () => lock,
    snapshot() {
      const entries = history.byDesign[current.id];
      return { ...identity(), design: current, solidOverrides, lockedWorkingMl: lock, requiresSaveAs,
        undoCount: entries?.past.length ?? 0, redoCount: entries?.future.length ?? 0 };
    },
    history: () => seal(history)
  };
}

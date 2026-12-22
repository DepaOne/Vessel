import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { inspectExteriorEditor } from '../utils/orderedExternalProfile';
import { sampleEditorProfile } from '../utils/editableProfile';
import { initialConstruction as gridForDrawing } from '../domain/profileConstruction';

// Store guide elevations above zero, independent of the fitted SVG origin.
// The transformation is its own inverse.
function flipGuides(construction, datum) {
  return { ...construction, guides: construction.guides.map(g =>
    g.axis === 'y' ? { ...g, value: datum - g.value } : g) };
}

const samePoint = (a, b) => a === b || (a?.x === b?.x && a?.y === b?.y);
const sameAnchor = (a, b) => a === b || (a.id === b.id && a.behavior === b.behavior &&
  samePoint(a, b) && samePoint(a.c1, b.c1) && samePoint(a.c2, b.c2));

export default function useProfileDraft({ initialModel, initialConstruction, gridSeed, datum, onChange, onFlush }) {
  const [drawing, render] = useState(() => ({
    anchors: initialModel?.anchors || [],
    construction: initialConstruction ? flipGuides(initialConstruction, datum) :
      gridSeed?.current ?? gridForDrawing(initialModel?.anchors, datum)
  }));
  const initial = useRef(drawing);
  useLayoutEffect(() => {
    if (gridSeed && !initialConstruction) gridSeed.current = initial.current.construction;
  }, [gridSeed, initialConstruction]);
  const latest = useRef(drawing);
  const past = useRef([]), future = useRef([]), start = useRef(null);
  const [editing, setEditing] = useState(false);
  const [mirror, setMirror] = useState(initialModel?.mirror !== false);
  const [lockRight, setLockRight] = useState(initialModel?.lockRight !== false);
  const { anchors, construction } = drawing;
  const changed = useMemo(() => {
    const original = initial.current.anchors;
    return original.length !== anchors.length || anchors.some((p, i) => !sameAnchor(p, original[i]));
  }, [anchors]);
  const sectionKind = initialModel?.sectionKind || (changed && anchors[0]?.x === 0 ? 'complete-exterior' : undefined);
  const model = useMemo(() => ({ ...initialModel, anchors, mirror, lockRight, ...(sectionKind && { sectionKind }) }),
    [initialModel, anchors, mirror, lockRight, sectionKind]);
  const inspected = useMemo(() => sectionKind ? inspectExteriorEditor(anchors) :
    { points: sampleEditorProfile(anchors) }, [anchors, sectionKind]);

  // Selection, tools, guides and view changes must never publish or flush
  // a worker job. Coalesce a drag until its last move has been published.
  const last = useRef({});
  useLayoutEffect(() => {
    const publish = last.current.model !== model;
    const pending = publish || last.current.pending;
    last.current = { model, pending: pending && editing };
    if (publish) onChange?.(model, inspected.points, changed);
    if (pending && !editing) onFlush?.();
  }, [model, editing, changed, inspected, onChange, onFlush]);

  function replace(next) {
    latest.current = next;
    render(next);
  }
  function begin() {
    start.current = latest.current;
    setEditing(true);
  }
  function sample(patch) {
    replace({ ...start.current, ...patch });
  }
  function end() {
    const before = start.current;
    if (!before) return;
    const after = latest.current;
    // A native move and release can share a task. Publish that last sample
    // in the release render even if React deferred the move.
    render(after);
    if (before.anchors !== after.anchors || before.construction !== after.construction) {
      past.current.push(before);
      if (past.current.length > 100) past.current.shift();
      future.current.length = 0;
    }
    start.current = null;
    setEditing(false);
  }
  function cancel() {
    if (start.current) replace(start.current);
    start.current = null;
    setEditing(false);
  }
  function commit(patch) {
    begin();
    sample(patch);
    end();
  }
  function step(redo) {
    const [from, to] = redo ? [future, past] : [past, future];
    if (from.current.length) {
      to.current.push(latest.current);
      replace(from.current.pop());
    }
  }
  function applyModel() {
    // This record travels only to Apply. It isn't part of the profile.
    // Retain the starting bounds across the first shape change. Opening and
    // applying an untouched legacy drawing still preserves its exact source.
    const saveGrid = construction !== initial.current.construction || (!initialConstruction && changed);
    return saveGrid ? { ...model, construction: flipGuides(construction, datum) } : model;
  }
  return { anchors, construction, inspected, mirror, setMirror, lockRight, setLockRight,
    sectionKind, begin, sample, end, cancel, commit, step, editing, applyModel,
    before: () => start.current, canUndo: !!past.current.length, canRedo: !!future.current.length };
}

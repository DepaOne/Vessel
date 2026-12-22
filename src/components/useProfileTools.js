import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createWareId } from '../utils/wareDocument';
import { appendAnchor, bendSegment, deleteAnchors, moveHandle, nearestSegment, placeHandles,
  retractHandle, setBehavior, setSegmentType, smoothSelection, splitSegment } from '../domain/profileCurves';
import { snapPoint } from '../domain/profileConstruction';
import { allIndices, constrainAngle, delta, emptySelection, plus, selectInside, translate } from '../domain/profileSelection';
import { drawingPoint } from './useProfileViewport';
import { drawingControls, nearestControl } from './profileDrawingControls';

export const toolList = [
  ['object', 'Selection', 'V', 'Select the profile as a whole. Drag vertically to keep it centred.'],
  ['direct', 'Direct Selection', 'A', 'Drag anchors or marquee. Pull a segment to bend it, or Option-drag to move both ends.'],
  ['pen', 'Pen', 'P', 'Click to extend, drag for tangents, or click a segment to insert a point.'],
  ['anchor', 'Anchor Point', 'Shift+C', 'Click to toggle corner and smooth. Drag out tangents or Option-drag one side.'],
  ['insert', 'Insert point', '+', 'Click the marked position to divide a segment.'],
  ['hand', 'Hand', 'H', 'Drag the drawing to pan.'],
  ['zoom', 'Zoom', 'Z', 'Click to zoom in. Option-click to zoom out.']
];
const arrows = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] };
const bypass = e => e.metaKey || e.ctrlKey;
const at = (e, node) => drawingPoint(node, e);

export default function useProfileTools(draft, viewport, datum) {
  const { anchors, construction, lockRight, sectionKind } = draft;
  const { svgRef, units, viewBox, setViewBox, zoom, moving } = viewport;
  const [tool, setTool] = useState('direct');
  const [selection, select] = useState(emptySelection);
  const [hover, setHover] = useState(null);
  const [snap, setSnap] = useState(null);
  const [marquee, setMarquee] = useState(null);
  const [space, setSpace] = useState(false);
  const gesture = useRef(null);
  const previousSnap = useRef(null);
  const { indices, handle, segment, object } = selection;
  const controls = useMemo(() => drawingControls(anchors, selection, units), [anchors, selection, units]);
  const fixed = list => list.includes(0) && (!!sectionKind || anchors[0]?.x === 0);
  const radialLocked = !!object || fixed(indices);
  const insertion = tool === 'pen' || tool === 'insert';

  function resetHover() {
    previousSnap.current = null;
    setHover(null);
    setSnap(null);
  }

  function changeTool(next) {
    if (gesture.current) finish(false);
    resetHover();
    setTool(next);
    if (next === 'object') select(indices.length ? { object: true, indices: allIndices(anchors) } : emptySelection);
    else if (object && next !== 'hand' && next !== 'zoom') select(emptySelection);
    svgRef.current?.focus();
  }

  function edit(next, selected = selection) {
    if (next !== anchors) draft.commit({ anchors: next });
    select(selected);
    resetHover();
  }

  function remove() {
    if (handle) edit(retractHandle(anchors, handle.i, handle.side), { indices });
    else if (indices.length) {
      // A partial deletion must not promote an off-axis vertex to the pole.
      const removed = radialLocked && indices.length < anchors.length ? indices.filter(i => i !== 0) : indices;
      edit(deleteAnchors(anchors, removed), emptySelection);
    }
  }

  function convert(type) {
    let next = anchors;
    const selected = new Set(indices);
    // A single point affects its incident edges. A range owns only its
    // interior segments. An explicitly picked edge always stands alone.
    for (let i = 0; i < anchors.length - 1; i++) {
      if (segment != null ? i === segment : indices.length === 1 ?
        selected.has(i) || selected.has(i + 1) : selected.has(i) && selected.has(i + 1)) {
        next = setSegmentType(next, i, type);
      }
    }
    edit(next, { indices, segment });
  }

  function behavior(kind) {
    edit(setBehavior(anchors, indices[0], kind), { indices });
  }

  function step(redo) {
    if (gesture.current) finish(false);
    draft.step(redo);
    select(emptySelection);
    resetHover();
  }

  function snapped(e, point, axis, exclude, references = construction) {
    const result = bypass(e) ? null : snapPoint({ point, anchors, exclude, construction: references,
      datum, units, previous: previousSnap.current, axis });
    previousSnap.current = result;
    setSnap(result?.x || result?.y ? result : null);
    return result?.point || point;
  }

  function penPoint(e, p) {
    const first = !anchors.length;
    const point = snapped(e, first ? { x: 0, y: p.y } : p, first ? 'y' : undefined);
    return { x: first ? 0 : lockRight ? Math.max(0, point.x) : point.x, y: point.y };
  }

  function hitAt(p) {
    const hit = nearestSegment(anchors, p, 7 * units);
    return hit && hit.t > 0 && hit.t < 1 ? hit : null;
  }

  function onHover(e) {
    if (gesture.current || space || tool === 'hand' || tool === 'zoom') return;
    const { pointType, guideAxis, guideId } = e.target.dataset;
    if (pointType || (guideAxis && (!guideId || (!insertion && !bypass(e))))) {
      resetHover();
      return;
    }
    const p = at(e, svgRef.current);
    const control = nearestControl(controls, p);
    if (control || tool === 'anchor' || tool === 'object') {
      previousSnap.current = null;
      setSnap(null);
      setHover(control);
      return;
    }
    const hit = hitAt(p);
    if (hit || tool !== 'pen') {
      setSnap(null);
      setHover(hit);
    } else {
      setHover({ ...penPoint(e, p), placing: true });
    }
  }

  function begin(e, p, kind, extra = {}) {
    const changes = !['marquee', 'pan'].includes(kind);
    gesture.current = { kind, p, screen: { x: e.clientX, y: e.clientY }, changes,
      selection, viewBox, base: anchors, ...extra };
    moving.current = true;
    if (changes) draft.begin();
  }

  function startMove(e, p, selected, origin, pressed) {
    select(selected);
    begin(e, p, 'move', { origin, pressed, indices: selected.indices, exclude: new Set(selected.indices),
      fixed: !!selected.object || fixed(selected.indices) });
  }

  function onMouseDown(e) {
    if (e.button > 1 || gesture.current) return;
    e.preventDefault();
    const svg = svgRef.current;
    const p = at(e, svg);
    const { guideAxis, guideId } = e.target.dataset;
    setHover(null);
    if (space || e.button === 1 || tool === 'hand') return begin(e, p, 'pan');
    if (tool === 'zoom') return zoom(p, e.altKey ? 1.5 : 1 / 1.5);
    if (guideAxis && (!guideId || (!insertion && !bypass(e)))) {
      const id = guideId || createWareId();
      const references = { ...construction, guides: construction.guides.filter(g => g.id !== id) };
      return begin(e, p, 'guide', { id, axis: guideAxis, references });
    }
    const target = e.target.dataset;
    const { pointType, anchorIndex } = target.pointType ? target : nearestControl(controls, p) || {};
    const i = Number(anchorIndex);
    if (tool === 'object') {
      if (pointType || hitAt(p) || (draft.mirror && hitAt({ x: -p.x, y: p.y }))) {
        return startMove(e, p, { object: true, indices: allIndices(anchors) }, p);
      }
      select(emptySelection);
      return;
    }
    if (pointType && pointType !== 'anchor') {
      select({ indices: [i], handle: { i, side: pointType } });
      return begin(e, p, 'handle', { i, side: pointType, split: e.altKey });
    }
    if (pointType === 'anchor') {
      if (tool === 'anchor') {
        select({ indices: [i] });
        return begin(e, p, 'tangent', { i, split: e.altKey });
      }
      if (e.shiftKey) {
        select({ indices: indices.includes(i) ? indices.filter(j => j !== i) : [...indices, i].sort((a, b) => a - b) });
        return;
      }
      const group = indices.includes(i) && segment == null ? indices : [i];
      return startMove(e, p, { indices: group }, anchors[i], i);
    }
    const hit = hitAt(p);
    if (hit && insertion) {
      edit(splitSegment(anchors, hit.i, hit.t, createWareId()), { indices: [hit.i + 1] });
    } else if (tool === 'pen') {
      const next = appendAnchor(anchors, { id: createWareId(), ...penPoint(e, p) });
      select({ indices: [anchors.length] });
      begin(e, p, 'place', { i: anchors.length, base: next });
      draft.sample({ anchors: next });
    } else if (hit && tool === 'direct') {
      const selected = { indices: [hit.i, hit.i + 1], segment: hit.i };
      if (e.altKey) return startMove(e, p, selected, hit);
      select(selected);
      begin(e, p, 'bend', { hit });
    } else {
      const initial = e.shiftKey ? indices : [];
      select({ indices: initial });
      if (tool === 'direct') begin(e, p, 'marquee', { initial });
    }
  }

  function moveGroup(e, g, d) {
    const axis = g.fixed ? 'y' : e.shiftKey ? (Math.abs(d.x) >= Math.abs(d.y) ? 'x' : 'y') : null;
    const target = plus(g.origin, { x: axis === 'y' ? 0 : d.x, y: axis === 'x' ? 0 : d.y });
    const point = snapped(e, target, axis, g.exclude);
    return translate(g.base, g.indices, delta(point, g.origin), g.fixed, lockRight);
  }

  function moveControls(e, g, d) {
    const { kind, base, i, side, hit } = g;
    if (kind === 'move') return moveGroup(e, g, d);
    if (kind === 'bend') {
      const grip = snapped(e, plus(hit, d), null, new Set([hit.i, hit.i + 1]));
      return bendSegment(base, hit.i, hit.t, delta(grip, hit));
    }
    const a = base[i];
    let direction = kind === 'handle' ? delta(plus(a[side], d), a) : d;
    if (e.shiftKey) {
      resetHover();
      direction = constrainAngle(direction);
    }
    const split = g.split || e.altKey;
    if (kind === 'handle') {
      const point = e.shiftKey ? plus(a, direction) : snapped(e, plus(a, direction), null, new Set([i]));
      return moveHandle(base, i, side, point, split);
    }
    if (kind === 'tangent' && split) {
      const prev = base[i - 1], next = base[i + 1];
      if (!g.side) {
        const score = b => b ? ((b.x - a.x) * direction.x + (b.y - a.y) * direction.y) /
          (Math.hypot(b.x - a.x, b.y - a.y) || 1) : -Infinity;
        g.side = score(prev) > score(next) ? 'c1' : 'c2';
      }
      return moveHandle(base, i, g.side, plus(a, direction), true);
    }
    return placeHandles(base, i, direction);
  }

  function onMove(e) {
    const g = gesture.current;
    if (!g || g.kind === 'nudge') return;
    const screen = { x: e.clientX - g.screen.x, y: e.clientY - g.screen.y };
    if (g.kind === 'pan') {
      setViewBox({ ...g.viewBox, x: g.viewBox.x - screen.x * units, y: g.viewBox.y - screen.y * units });
      return;
    }
    // Preserve subpixel movement of existing points. A short threshold only
    // distinguishes a click from the start of a new construction.
    if (!g.moved && ((!screen.x && !screen.y) ||
        (g.kind !== 'move' && g.kind !== 'handle' && Math.hypot(screen.x, screen.y) < 2))) return;
    g.moved = true;
    const p = at(e, svgRef.current);
    if (g.kind === 'marquee') {
      setMarquee({ start: g.p, end: p });
      select({ indices: selectInside(g.base, g.p, p, g.initial) });
    } else if (g.kind === 'guide') {
      const { references, axis, id } = g;
      const value = snapped(e, p, axis, null, references)[axis];
      draft.sample({ construction: { ...references, guides: [...references.guides, { id, axis, value }] } });
    } else {
      draft.sample({ anchors: moveControls(e, g, delta(p, g.p)) });
    }
  }

  function finish(commit, e) {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    moving.current = false;
    if (!commit) {
      select(g.selection);
      if (g.kind === 'pan') setViewBox(g.viewBox);
      if (g.changes) draft.cancel();
    } else if (g.changes) {
      if (!g.moved && g.kind === 'move' && g.pressed != null && g.indices.length > 1) {
        select({ indices: [g.pressed] });
      }
      if (g.kind === 'guide' && g.moved && e) {
        const p = at(e, svgRef.current);
        if (p.x < viewBox.x + units * 18 || p.y < viewBox.y + units * 18 ||
            p.x > viewBox.x + viewBox.w || p.y > viewBox.y + viewBox.h) {
          draft.sample({ construction: g.references.guides.length === draft.before().construction.guides.length
            ? draft.before().construction : g.references });
        }
      }
      if (g.kind === 'tangent' && !g.moved) {
        draft.sample({ anchors: setBehavior(g.base, g.i,
          !g.base[g.i].behavior || g.base[g.i].behavior === 'corner' ? 'smooth' : 'corner') });
      }
      draft.end();
    }
    setMarquee(null);
    resetHover();
  }

  function keydown(e) {
    if (e.defaultPrevented || e.isComposing || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') {
      if (gesture.current) finish(false);
      else { select(emptySelection); resetHover(); }
    } else if (bypass(e) && key === 'z') step(e.shiftKey);
    else if (bypass(e) && key === 'y') step(true);
    else if (bypass(e) && key === 'a') select({ indices: allIndices(anchors), object: tool === 'object' });
    else if (e.code === 'Space' || key === ' ') {
      if (e.target.closest?.('button,summary')) return;
      setSpace(true);
    } else if (bypass(e) || e.altKey) return;
    else if (arrows[e.key] && indices.length) {
      let g = gesture.current;
      if (!g) {
        g = { kind: 'nudge', base: anchors, changes: true, selection, ticks: { x: 0, y: 0 }, keys: new Set() };
        gesture.current = g;
        draft.begin();
      }
      if (g.kind !== 'nudge') return;
      g.keys.add(e.key);
      const [x, y] = arrows[e.key], step = e.shiftKey ? 10 : 1;
      g.ticks.x += x * step;
      g.ticks.y += y * step;
      const d = { x: g.ticks.x / 10, y: g.ticks.y / 10 };
      draft.sample({ anchors: handle ?
        moveHandle(g.base, handle.i, handle.side, plus(g.base[handle.i][handle.side], d)) :
        translate(g.base, indices, d, radialLocked, lockRight) });
    } else if (gesture.current) return;
    else if (key === 'delete' || key === 'backspace') remove();
    else {
      const choice = toolList.find(([, , shortcut]) => shortcut.toLowerCase() === (e.shiftKey && key === 'c' ? 'shift+c' : key));
      if (!choice) return;
      changeTool(choice[0]);
    }
    e.preventDefault();
  }

  function keyup(e) {
    if (e.code === 'Space' || e.key === ' ') setSpace(false);
    const g = gesture.current;
    if (g?.kind === 'nudge' && g.keys.delete(e.key) && !g.keys.size) finish(true);
  }

  const press = useRef(null);
  useLayoutEffect(() => {
    press.current = onMouseDown;
    function up(e) {
      if (gesture.current && gesture.current.kind !== 'nudge') flushSync(() => finish(true, e));
    }
    function blur() { setSpace(false); finish(false); }
    const events = { keydown, keyup, mousemove: onMove, mouseup: up, blur };
    for (const [name, fn] of Object.entries(events)) window.addEventListener(name, fn);
    return () => {
      for (const [name, fn] of Object.entries(events)) window.removeEventListener(name, fn);
    };
  });

  return { tool, active: space ? 'hand' : tool, selection, changeTool, radialLocked, step,
    clear: () => edit([], emptySelection), remove, convert, behavior,
    smooth: () => edit(smoothSelection(anchors, indices), { indices }),
    controls, hover, marquee, snap, onMouseDown(e) {
      // Focus commits any pending numerical entry. Use the new render's
      // anchors as the gesture start, even on an immediate drag.
      if (document.activeElement !== svgRef.current) flushSync(() => svgRef.current.focus({ preventScroll: true }));
      press.current(e);
    }, onHover, onLeave: () => { if (!gesture.current) resetHover(); } };
}

import React, { useRef, useState } from 'react';
import { gridLimits } from '../domain/profileConstruction';
import { dragThreshold, fineScrubFactor } from './numberScrubbing';

const decimal = raw => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw.trim()) ? Number(raw) : NaN;

// Grid updates are synchronous. Publish each valid value to the drawing but
// keep one history boundary for a text edit, held arrow sequence or scrub.
export default function ConstructionNumber({ field, label, value, onBegin, onSample, onEnd, onCancel }) {
  const { min, max, integer } = gridLimits[field];
  const edit = useRef(null);
  const pointer = useRef(null);
  const keys = useRef(new Set());
  const [text, setText] = useState(null);
  const clamp = n => Math.max(min, Math.min(max, n));

  function sample(n) {
    if (!Number.isFinite(n)) return;
    const next = clamp(integer ? Math.round(n) : n);
    if (next === (edit.current?.last ?? value)) return;
    if (!edit.current) {
      onBegin();
      edit.current = { start: value };
    }
    edit.current.last = next;
    onSample(next);
  }

  function finish(commit) {
    const active = edit.current;
    edit.current = pointer.current = null;
    keys.current.clear();
    setText(null);
    if (!active) return;
    if (commit && active.last !== active.start && (text === null || Number.isFinite(decimal(text)))) onEnd();
    else onCancel();
  }

  function down(e) {
    // A second press in a focused field selects text normally.
    if (e.button !== 0 || e.isPrimary === false || pointer.current || document.activeElement === e.currentTarget) return;
    e.preventDefault();
    if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = { id: e.pointerId, x: e.clientX, value };
    e.currentTarget.focus({ preventScroll: true });
  }

  function move(e) {
    const p = pointer.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    if (!dx || (!p.moved && Math.abs(dx) < dragThreshold)) return;
    p.moved = true;
    p.x = e.clientX;
    // Retain fractional travel for count fields. Release any overshoot at a stop.
    const gain = (integer ? 0.25 : 1) * (e.altKey ? fineScrubFactor : 1);
    p.value = clamp(p.value + dx * gain);
    const start = edit.current?.start ?? value;
    sample(Number((p.value - start).toFixed(5)) === 0 ? start : Number(p.value.toFixed(5)));
  }

  function up(e) {
    const p = pointer.current;
    if (!p || p.id !== e.pointerId) return;
    finish(e.type === 'pointerup');
    if (!p.moved && e.type === 'pointerup') e.currentTarget.select();
    else e.currentTarget.blur();
  }

  function keyDown(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(e.key === 'Enter');
      e.currentTarget.blur();
    } else if (pointer.current) {
      e.preventDefault();
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      keys.current.add(e.key);
      setText(null);
      const step = e.shiftKey ? 10 : e.altKey && !integer ? 0.1 : 1;
      const n = (edit.current?.last ?? value) + (e.key === 'ArrowUp' ? step : -step);
      sample(Number(n.toFixed(5)));
    }
  }

  return <label title={field === 'subdivisions' ? 'Equal intervals within each cell. Set 1 for major divisions only.' : undefined}>
    {label}
    <input role="spinbutton" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
      inputMode={integer ? 'numeric' : 'decimal'} value={text ?? value}
      data-adjusting={pointer.current?.moved ? '' : undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
      onFocus={e => e.target.select()} onBlur={() => finish(!pointer.current)}
      onChange={e => { setText(e.target.value); sample(decimal(e.target.value)); }}
      onKeyDown={keyDown} onKeyUp={e => { if (keys.current.delete(e.key) && !keys.current.size) finish(true); }} />
  </label>;
}

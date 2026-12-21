import React, { useLayoutEffect, useRef, useState } from 'react';

const navigation = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

export default function SliderWithInput({ id, label, min, max, step = 1, value, onChange,
  disabled = false, confirming = false, onInteractionStart, onInteractionEnd }) {
  // Native text stays local until confirmation. One held range gesture has
  // one immutable start, even across multiple keys and asynchronous previews.
  const [text, setText] = useState(null);
  const [range, setRange] = useState(null);
  const active = useRef(false);
  const keys = useRef(new Set());
  // The host may still be checking the release, including behind an earlier
  // confirmation. Show the request until settlement, then accept or revert once.
  useLayoutEffect(() => {
    if (range?.released && !confirming) setRange(null);
  }, [range, confirming]);
  const shown = range?.value ?? value;
  function begin() {
    if (active.current) return;
    active.current = true;
    onInteractionStart?.();
  }
  function end() {
    if (!active.current) return;
    active.current = false;
    keys.current.clear();
    setRange(current => current && { ...current, released: true });
    onInteractionEnd?.();
  }
  function commit(raw) {
    setText(null);
    if (raw === '' || !Number.isFinite(Number(raw))) return;
    const next = Math.min(Math.max(Number(raw), min), max);
    if (next !== value) onChange(next);
  }

  return (
    <div className="slider-with-input">
      <label htmlFor={id}>{label}</label>
      <div className="slider-input-wrapper">
        <input type="range" id={id} min={min} max={max} step={step} value={shown} disabled={disabled}
          onChange={event => {
            const next = event.target.valueAsNumber;
            if (active.current) setRange({ value: next });
            onChange(next);
          }}
          onPointerDown={event => { if (event.isTrusted) event.target.setPointerCapture?.(event.pointerId); begin(); }}
          onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onBlur={end}
          onKeyDown={event => {
            if (!navigation.has(event.key)) return;
            keys.current.add(event.key);
            begin();
          }}
          onKeyUp={event => { if (keys.current.delete(event.key) && !keys.current.size) end(); }}
        />
        <input type="number" aria-label={label} value={text ?? shown}
          onChange={event => {
            const raw = event.target.value;
            if (raw === '' || event.target === document.activeElement) setText(raw);
            else commit(raw);
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); event.target.blur(); }
            if (event.key === 'Escape') { event.preventDefault(); setText(null); }
          }}
          step={step} min={min} max={max} disabled={disabled}
          onBlur={() => { if (text !== null) commit(text); }}
        />
      </div>
    </div>
  );
}

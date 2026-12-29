import React, { useLayoutEffect, useRef, useState } from 'react';
import { NumberField } from '@base-ui/react/number-field';
import { dragThreshold, fineScrubFactor } from './numberScrubbing';
import './WareNumberField.css';

const stepKey = key => key === 'ArrowUp' || key === 'ArrowDown';
const decimal = text => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text.trim()) ? Number(text) : NaN;

// onChange submits a single edit or a sample between start and end. An end
// with commit=false discards the samples, including any pending preview.
export default function WareNumberField({
  id, label, unit, value, min, max, step = 1, smallStep = step / 10, largeStep = step * 10,
  unitsPerPixel = 1, scrubMin = min, scrubMax, rejectOutOfRange = false, resetValue, disabled = false, confirming = false,
  onChange, onInteractionStart, onInteractionEnd, onInvalid, lock, previewEntry = false
}) {
  const input = useRef(null);
  const pointer = useRef(null);
  const gesture = useRef(null);
  const keys = useRef(new Set());
  const draft = useRef(null);
  const [text, setText] = useState(null);
  const [request, setRequest] = useState(null);
  const shown = request?.value ?? value;
  const parsed = text === null ? shown : decimal(text);
  const clamp = n => Math.min(max, Math.max(min, n));

  // Never let an older preview or a preceding final overwrite active input.
  useLayoutEffect(() => {
    if (request?.released && !confirming) setRequest(null);
  }, [request, confirming]);

  // Volume compensation or a preceding confirmation can tighten the stop
  // during a drag. Rebase both the display and the next pixel of motion.
  useLayoutEffect(() => {
    const p = pointer.current, active = gesture.current;
    if (p && active && scrubMax != null && p.peak > scrubMax) {
      const back = p.peak - p.value;
      p.value = active.value = back ? Math.max(scrubMin, Number((scrubMax - back).toFixed(5))) : scrubMax;
      p.peak = scrubMax;
      setRequest({ value: p.value, released: false });
    } else if (p && active && p.trough < scrubMin) {
      const back = p.value - p.trough;
      p.value = active.value = back ? Math.min(scrubMax ?? max, Number((scrubMin + back).toFixed(5))) : scrubMin;
      p.trough = scrubMin;
      setRequest({ value: p.value, released: false });
    }
  }, [scrubMax, scrubMin, max]);

  function clearText() {
    draft.current = null;
    setText(null);
  }

  function submit(next) {
    if (next === shown) return;
    setRequest({ value: next, released: true });
    onChange(next);
  }

  function sample(next) {
    if (!gesture.current) {
      if (onInteractionStart?.(!!pointer.current) === false) return;
      gesture.current = { start: shown, value: shown, previous: request };
      clearText();
    }
    if (gesture.current.value === next) return;
    gesture.current.value = next;
    setRequest({ value: next, released: false });
    onChange(next);
  }

  function type(event) {
    event.preventBaseUIHandler();
    const raw = event.target.value;
    // Cheap presentation controls can preview typing as a single gesture.
    // Keep the user's literal text (including trailing zeroes) in the field.
    if (previewEntry) {
      const number = decimal(raw);
      if (Number.isFinite(number) && (!rejectOutOfRange || number === clamp(number))) sample(clamp(number));
      else if (gesture.current) sample(gesture.current.start);
    }
    draft.current = raw;
    setText(raw);
  }

  function finish(commit) {
    const active = gesture.current;
    gesture.current = null;
    pointer.current = null;
    keys.current.clear();
    if (active) {
      if (previewEntry) clearText();
      const changed = commit && active.value !== active.start;
      setRequest(changed ? { value: active.value, released: true } : active.previous);
      onInteractionEnd?.(changed);
    } else if (draft.current !== null) {
      // An input and its confirmation can arrive before React renders.
      const raw = draft.current.trim();
      clearText();
      if (!commit || raw === '') return;
      const number = decimal(raw);
      if (number === shown) return;
      if (Number.isFinite(number) && (!rejectOutOfRange || number === clamp(number))) submit(clamp(number));
      else onInvalid?.(label);
    }
  }

  // Capture on the field itself. Once focused, the input is an ordinary
  // selectable text editor. Neither clicks nor sub-threshold jitter open a job.
  function down(event) {
    const node = input.current;
    if (disabled || event.button !== 0 || event.isPrimary === false || pointer.current ||
        document.activeElement === node || gesture.current) return;
    event.preventDefault();
    if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, x: event.clientX, start: shown, value: shown };
    node.focus({ preventScroll: true });
  }

  function move(event) {
    const p = pointer.current;
    if (!p || p.id !== event.pointerId) return;
    const dx = event.clientX - p.x;
    if (!dx || (!gesture.current && Math.abs(dx) < dragThreshold)) return;
    // Integrate only the new motion at the current gain. Keep subpixel
    // residue between events, but discard overshoot at either limit.
    p.x = event.clientX;
    const gain = event.altKey ? fineScrubFactor : 1;
    // The physical stop applies only to pointer travel. Discard the excess
    // here, before sampling, so one pixel back moves off either stop.
    const stop = scrubMax ?? max;
    p.value = Math.max(scrubMin, Math.min(stop, p.value + dx * unitsPerPixel * gain));
    p.peak = p.value === scrubMin ? scrubMin : Math.max(p.peak ?? scrubMin, p.value);
    p.trough = p.value === stop ? stop : Math.min(p.trough ?? stop, p.value);
    // A typed value can have more digits than a pointer sample. Returning
    // to the origin must still restore the exact starting value.
    const atStart = p.start != null && Number((p.value - p.start).toFixed(5)) === 0;
    sample(p.value === stop || p.value === scrubMin ? p.value :
      atStart ? p.start : Math.min(stop, Math.max(scrubMin, Number(p.value.toFixed(5)))));
  }

  function up(event) {
    if (!pointer.current || event.pointerId !== pointer.current.id) return;
    const click = !gesture.current && event.type === 'pointerup';
    finish(event.type === 'pointerup');
    if (click) input.current.select();
    else input.current.blur();
  }

  function keyDown(event) {
    if (stepKey(event.key) && !event.metaKey && !event.ctrlKey && !pointer.current &&
        !event.nativeEvent.isComposing) {
      keys.current.add(event.key);
      return; // Base UI steps from the current value with Shift/Alt and clamps.
    }
    // Preserve native selection, clipboard, undo, Home/End and IME editing.
    event.preventBaseUIHandler();
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      finish(event.key === 'Enter');
      input.current.blur();
    } else if (pointer.current || (gesture.current && (!previewEntry || draft.current === null))) {
      if (event.key !== 'Tab') event.preventDefault();
    }
  }

  const resettable = !disabled && resetValue != null;
  return (
    <NumberField.Root className="ware-number" id={id} value={Number.isFinite(parsed) ? parsed : shown}
      min={min} max={max} step={step} smallStep={smallStep} largeStep={largeStep}
      disabled={disabled} data-adjusting={request && !request.released && !(previewEntry && text !== null) ? '' : undefined}
      onValueChange={(next, details) => {
        if (details.reason !== 'keyboard') return;
        if (previewEntry) clearText();
        sample(next);
      }}>
      <label htmlFor={id} title={resettable ? 'Double-click to reset to ' + resetValue + (unit ? ' ' + unit : '') : undefined}
        onDoubleClick={() => { if (resettable) { clearText(); submit(resetValue); } }}>
        {label}
      </label>
      {lock && <button type="button" className="dimension-lock" aria-label={'Lock ' + lock.name}
        title={(lock.held ? 'Unlock ' : 'Lock ') + lock.name} aria-pressed={lock.held}
        disabled={lock.disabled} onClick={lock.toggle}>
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"
          strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
          <rect x="3" y="7" width="10" height="7.5" rx="1.3" />
          <path d={lock.held ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V4.6a3 3 0 0 1 6 0'} />
          <path d="M8 10v1.5" />
        </svg>
      </button>}
      <div className="ware-number-box" onPointerDown={down} onPointerMove={move}
        onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
        <NumberField.Input ref={input} role="spinbutton" aria-label={unit ? label + ' (' + unit + ')' : label}
          aria-valuemin={min} aria-valuemax={max} aria-valuenow={Number.isFinite(parsed) ? parsed : undefined}
          value={text ?? shown ?? ''} inputMode={min < 0 ? 'text' : 'decimal'} placeholder="Unavailable"
          onFocus={event => event.target.select()}
          onChange={type}
          onPaste={event => event.preventBaseUIHandler()}
          onBlur={() => finish(true)}
          onKeyDown={keyDown}
          onKeyUp={event => { if (keys.current.delete(event.key) && !keys.current.size) finish(true); }}
        />
        <span aria-hidden="true">{unit}</span>
      </div>
    </NumberField.Root>
  );
}

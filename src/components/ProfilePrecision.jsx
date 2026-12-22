import React, { useId, useRef } from 'react';
import WareNumberField from './WareNumberField';
import './ProfilePrecision.css';

// Keep exact horizontal and vertical tangents when entering a cardinal angle.
function rotate(anchor, length, degrees) {
  const angle = degrees % 360;
  const radians = angle * Math.PI / 180;
  const cos = Math.abs(angle % 180) === 90 ? 0 : Math.cos(radians);
  const sin = angle % 180 === 0 ? 0 : Math.sin(radians);
  return { x: anchor.x + length * cos, y: anchor.y - length * sin };
}

export default function ProfilePrecision({
  anchors, indices, handle, datum, radialLocked, lockRight = true,
  onBegin, onTranslate, onHandle, onEnd, onCancel
}) {
  const id = useId();
  const gesture = useRef(null);

  // Freeze the conversion and radial stop at press. Live previews move the
  // anchors, but every sample is relative to the same starting geometry.
  function field(label, value, convert, { min = Number.MIN_SAFE_INTEGER, disabled, unit = 'mm' } = {}) {
    const step = unit === 'mm' ? 0.1 : 1;
    const edit = handle ? onHandle : onTranslate;
    return <WareNumberField key={label} id={id + label.replaceAll(' ', '-')} label={label} unit={unit}
      value={Number(value.toFixed(5))} disabled={disabled} step={step} unitsPerPixel={step}
      min={gesture.current?.label === label ? gesture.current.min : min} max={Number.MAX_SAFE_INTEGER}
      onInteractionStart={() => {
        if (gesture.current || onBegin() === false) return false;
        gesture.current = { label, convert, min };
      }}
      onChange={next => {
        if (gesture.current) edit(gesture.current.convert(next));
        else if (onBegin() !== false) {
          edit(convert(next));
          onEnd();
        }
      }}
      onInteractionEnd={commit => {
        gesture.current = null;
        if (commit) onEnd();
        else onCancel();
      }} />;
  }

  const group = (name, hint, fields) => (
    <div className="profile-precision" role="group" aria-label={name} title={hint}
      onKeyDown={event => event.stopPropagation()}>
      {fields}
    </div>
  );

  if (handle) {
    const anchor = anchors[handle.i], point = anchor?.[handle.side];
    if (!point) return null;
    const dx = point.x - anchor.x, dy = point.y - anchor.y;
    const length = Math.hypot(dx, dy);
    const angle = length ? Math.atan2(anchor.y - point.y, dx) * 180 / Math.PI : 0;
    return group('Handle', 'Angle increases anticlockwise from the outward radius.', <>
      {field('Angle', angle, degrees => rotate(anchor, length, degrees), { unit: '°', disabled: !length })}
      {field('Length', length, size => ({
        x: anchor.x + (length ? dx / length : 1) * size,
        y: anchor.y + (length ? dy / length : 0) * size
      }), { min: 0 })}
    </>);
  }

  if (!indices.length) return null;
  if (indices.length > 1) {
    const min = lockRight ? -Math.max(0, Math.min(...indices.map(i => anchors[i].x))) : undefined;
    return group('Move selection', 'Positive offsets move the selection outwards or up.', <>
      {field('Radial offset', 0, x => ({ x, y: 0 }), { min, disabled: radialLocked })}
      {field('Height offset', 0, h => ({ x: 0, y: -h }))}
    </>);
  }

  const { x, y } = anchors[indices[0]];
  const radial = { min: lockRight ? 0 : undefined, disabled: radialLocked };
  return group('Anchor position', 'Drawing coordinates before compensation. Height is measured above the fixed baseline.', <>
    {field('Height', datum - y, h => ({ x: 0, y: datum - h - y }))}
    {field('Radius', x, r => ({ x: r - x, y: 0 }), radial)}
    {field('Diameter', 2 * x, d => ({ x: d / 2 - x, y: 0 }), radial)}
  </>);
}

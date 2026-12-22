import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { fitConstruction, gridAxes } from '../domain/profileConstruction';
import ConstructionNumber from './ConstructionNumber';
import './ProfileConstruction.css';

const fields = {
  width: 'Width (mm)', height: 'Height (mm)', columns: 'Columns',
  rows: 'Rows', subdivisions: 'Subdivisions'
};
const options = {
  grid: 'Grid', guides: 'Guides', axis: 'Axis', baseline: 'Baseline',
  anchors: 'Anchors', horizontal: 'Horizontal', vertical: 'Vertical'
};

const mm = n => Number(n.toFixed(5));

export function ConstructionControls({ construction: c, onChange, anchors, datum = 100,
  onFit, onBegin, onSample, onEnd, onCancel }) {
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);

  // The toolbar can scroll independently. Keep the panel within the viewport.
  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      const rect = trigger.current.getBoundingClientRect();
      const style = panel.current.style;
      style.left = Math.max(6, Math.min(rect.left, window.innerWidth - panel.current.offsetWidth - 6)) + 'px';
      style.top = (rect.bottom + 6) + 'px';
      style.maxHeight = (window.innerHeight - rect.bottom - 12) + 'px';
    }
    function outside(e) {
      // Some controls don't take focus when pressed. Finish the current
      // number before the next click can start a separate history entry.
      const active = document.activeElement;
      if (e.type === 'pointerdown' && e.target !== active &&
          panel.current.contains(active) && active.matches('.construction-fields input')) active.blur();
      if (panel.current.contains(e.target) || trigger.current.contains(e.target)) return;
      if (panel.current.contains(document.activeElement)) document.activeElement.blur();
      setOpen(false);
    }
    position();
    window.addEventListener('resize', position);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  function fitToDrawing() {
    const next = fitConstruction(c, anchors, datum);
    if (!next) return setError(true);
    setError(false);
    if (c.visible && c.width === next.width && c.height === next.height && (c.baseline ?? 0) === next.baseline) return;
    onChange(next);
  }

  return <div className="construction-controls" onKeyDown={e => {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      trigger.current.focus();
    }
  }}>
    <button type="button" ref={trigger} aria-expanded={open}
      title="Construction grid, guides and snapping" onClick={() => { setError(false); setOpen(!open); }}>
      Grid &amp; snap
    </button>
    {open && <section className="construction-panel" aria-label="Construction settings" ref={panel}>
      <div className="construction-heading">
        <label><input type="checkbox" checked={c.visible}
          onChange={() => onChange({ ...c, visible: !c.visible })} />Show grid</label>
        <button type="button" onClick={() => {
          const next = { ...c, visible: true };
          if (!c.visible) onChange(next);
          onFit?.(next);
          setOpen(false);
        }}>Fit grid</button>
      </div>
      <div className="construction-fields">
        {Object.entries(fields).map(([key, label]) => <ConstructionNumber key={key}
          label={label} field={key} value={c[key]} onBegin={onBegin} onEnd={onEnd} onCancel={onCancel}
          onSample={number => onSample({ ...c, [key]: number })} />)}
        <button type="button" disabled={anchors.length < 2}
          title="Match the current drawing bounds once" onClick={fitToDrawing}>Fit grid to drawing</button>
      </div>
      {error && <p role="alert">Drawing size is outside the grid limits.</p>}
      <p>Full width · {mm(c.width / c.columns)} × {mm(c.height / c.rows)} mm per cell</p>
      <fieldset>
        <legend>Snap to</legend>
        <div className="construction-snaps">
          {Object.entries(options).map(([key, label]) => <label key={key}>
            <input type="checkbox" checked={c.snap[key]} aria-label={'Snap to ' + label.toLowerCase()}
              onChange={() => onChange({ ...c, snap: { ...c.snap, [key]: !c.snap[key] } })} />
            {label}
          </label>)}
        </div>
      </fieldset>
      <p>Hold ⌘ or Ctrl to bypass snapping.</p>
      <div className="construction-heading">
        <span>Guides · {c.guides.length}</span>
        <button type="button" disabled={!c.guides.length}
          onClick={() => onChange({ ...c, guides: [] })}>Remove guides</button>
      </div>
      <p>Drag from a ruler to add a guide. Drag it off the canvas to remove it.</p>
    </section>}
  </div>;
}

const minimumGridGapPx = 6;
const alignmentRadiusPx = 6;

const Grid = memo(function Grid({ datum, units, ...c }) {
  const axes = gridAxes(c, datum);
  const left = -c.width / 2, bottom = axes.y.at(0), top = bottom - c.height;
  let major = '', minor = '';
  for (const key of ['x', 'y']) {
    const { count, at } = axes[key];
    // Thin only the paint. At distant zooms keep every second, fourth, …
    // major division anchored at the same origin. Snap still uses every line.
    const spacing = Math.abs(at(count) - at(0)) / count;
    const gap = minimumGridGapPx * units;
    let stride = spacing < gap ? c.subdivisions : 1;
    while (stride < count && spacing * stride < gap) stride *= 2;
    for (let i = stride; i < count; i += stride) {
      const value = at(i);
      if ((count - i) * spacing < gap || Math.abs(value - (key === 'x' ? 0 : datum)) < gap / 2) continue;
      const line = key === 'x' ? `M${value} ${top}V${bottom}` : `M${left} ${value}H${-left}`;
      if (i % c.subdivisions) minor += line;
      else major += line;
    }
  }
  return <g className="construction-grid">
    <path className="grid-minor" d={minor} />
    <path className="grid-major" d={major} />
    <rect x={left} y={top} width={c.width} height={c.height} />
  </g>;
});

function Reference({ axis, value, viewBox: box, ...props }) {
  const coords = axis === 'x'
    ? { x1: value, y1: box.y, x2: value, y2: box.y + box.h }
    : { y1: value, x1: box.x, y2: value, x2: box.x + box.w };
  return <line {...coords} {...props} />;
}

function Alignment({ snap, viewBox, units }) {
  if (!snap?.x && !snap?.y) return null;
  const { x, y } = snap.point;
  const flip = x > viewBox.x + viewBox.w - 125 * units;
  const names = new Set([options[snap.x?.kind], options[snap.y?.kind]]);
  return <g className="construction-alignment">
    {snap.x && <Reference axis="x" value={x} viewBox={viewBox} />}
    {snap.y && <Reference axis="y" value={y} viewBox={viewBox} />}
    <circle cx={x} cy={y} r={alignmentRadiusPx * units} />
    <text x={x + (flip ? -12 : 12) * units} textAnchor={flip ? 'end' : 'start'}
      y={y + (y < viewBox.y + 42 * units ? 18 : -10) * units} fontSize={11 * units}>
      {[...names].filter(Boolean).join(' · ')}
    </text>
  </g>;
}

export const ConstructionLayer = memo(function ConstructionLayer({ construction, datum, viewBox, units, snap }) {
  const { width, height, columns, rows, subdivisions, baseline } = construction;
  return <g className="construction-layer">
    {construction.visible && <Grid {...{ width, height, columns, rows, subdivisions, baseline, datum, units }} />}
    <Reference axis="x" value={0} viewBox={viewBox} className="construction-axis" />
    <Reference axis="y" value={datum} viewBox={viewBox} className="construction-baseline" />
    {construction.guides.map(({ id, axis, value }) => <g key={id}>
      <Reference axis={axis} value={value} viewBox={viewBox} className="construction-guide" />
      <Reference axis={axis} value={value} viewBox={viewBox} className="construction-hit"
        data-guide-axis={axis} data-guide-id={id} />
    </g>)}
    <Alignment snap={snap} viewBox={viewBox} units={units} />
  </g>;
});

function Ruler({ vertical, start, length, units }) {
  const ideal = units * 60;
  const scale = 10 ** Math.floor(Math.log10(ideal));
  const step = [1, 2, 5, 10].find(n => n * scale >= ideal) * scale;
  const spacing = step / units / 5;
  const first = Math.ceil((18 + start) / spacing);
  let ticks = '';
  const labels = [];
  // Iterate by visible width, independent of drawing dimensions or pan offset.
  for (let n = 0; n < length / spacing + 1; n++) {
    const i = first + n;
    const px = i * spacing - start;
    ticks += `M${px} 18v${i % 5 ? -4 : -9}`;
    if (i % 5 === 0) {
      labels.push(<text key={n} x={px + 3} y={10}>{mm((vertical ? -1 : 1) * i / 5 * step)}</text>);
    }
  }
  return <g transform={vertical ? 'rotate(90)' : undefined}>
    <rect data-guide-axis={vertical ? 'x' : 'y'} x={18} y={vertical ? -18 : 0} width={Math.max(0, length - 18)} height={18}>
      <title>{vertical ? 'Drag right to create a vertical guide' : 'Drag down to create a horizontal guide'}</title>
    </rect>
    <path transform={vertical ? 'scale(1,-1)' : undefined} d={ticks} />
    <g transform={vertical ? 'translate(0,-14)' : undefined}>{labels}</g>
  </g>;
}

export const ConstructionRulers = memo(function ConstructionRulers({ datum, viewBox, units }) {
  const { x, y, w, h } = viewBox;
  return <g className="construction-rulers" transform={`translate(${x},${y}) scale(${units})`}>
    <Ruler length={w / units} start={x / units} units={units} />
    <Ruler vertical length={h / units} start={(y - datum) / units} units={units} />
    <rect width={18} height={18} />
    <text x={1} y={12}>mm</text>
  </g>;
});

import React, { memo, useMemo, useState } from 'react';
import { anchorsToPath } from '../utils/editableProfile';
import { editorLimitError } from '../utils/profileLimits';
import { ConstructionLayer, ConstructionRulers } from './ProfileConstruction';
import ProfileToolbar from './ProfileToolbar';
import useProfileDraft from './useProfileDraft';
import useProfileTools, { toolList } from './useProfileTools';
import useProfileViewport from './useProfileViewport';
import { marker } from './profileDrawingControls';
import './ProfileDrawingStyle.css';
import './ProfileEditor.css';

const GeometryDiagnostics = process.env.NODE_ENV !== 'production'
  ? require('./ProfileGeometryDiagnostics').default : null;

function controlMark(control, units, hover = false) {
  const { point: p, anchorIndex, pointType, selected, hidden } = control;
  const anchor = pointType === 'anchor';
  const width = marker.anchorWidth * units;
  const props = {
    cx: p.x, cy: p.y,
    className: (hover ? 'control-hover' : anchor ? 'anchor' : 'handle') + (selected ? ' selected' : ''),
    visibility: hidden && !hover ? 'hidden' : undefined,
    // Where marks overlap, let the common proximity test resolve the hit.
    pointerEvents: control.reach < width ? 'none' : undefined,
    'data-point-type': hover ? undefined : pointType,
    'data-anchor-index': hover ? undefined : anchorIndex
  };
  return anchor ?
    <rect key={p.id || anchorIndex} {...props} x={p.x - width / 2} y={p.y - width / 2} width={width} height={width} /> :
    <circle {...props} r={marker.handleRadius * units} />;
}

// Keep dense paths and controls independent of preview, camera and hover.
const ControlPoints = memo(function ControlPoints({ controls, units }) {
  const { handles, points } = controls;
  return <>
    {handles.map(h => {
      const p = points[h.anchorIndex].point;
      return <g key={(p.id || h.anchorIndex) + h.pointType}>
        <line className="handle-line" x1={p.x} y1={p.y} x2={h.point.x} y2={h.point.y} />
        {controlMark(h, units)}
      </g>;
    })}
    {points.map(control => controlMark(control, units))}
  </>;
});

function Feedback({ tools, anchors, units }) {
  const { marquee, hover, selection } = tools;
  const edge = hover?.i ?? selection.segment;
  const inserting = tools.tool === 'insert' || tools.tool === 'pen';
  const last = anchors.at(-1);
  return <g pointerEvents="none" className="drawing-feedback">
    {edge != null && <path d={anchorsToPath(anchors.slice(edge, edge + 2))} className="active-edge" />}
    {hover && !hover.pointType && inserting && <>
      {hover.placing && last && <line x1={last.x} y1={last.y} x2={hover.x} y2={hover.y} />}
      <circle cx={hover.x} cy={hover.y} r={marker.insertionRadius * units} />
    </>}
    {marquee && <rect x={Math.min(marquee.start.x, marquee.end.x)} y={Math.min(marquee.start.y, marquee.end.y)}
      width={Math.abs(marquee.end.x - marquee.start.x)} height={Math.abs(marquee.end.y - marquee.start.y)} />}
  </g>;
}

function Hint({ draft, tools }) {
  const { inspected, anchors } = draft;
  const invalid = !inspected.points;
  const hint = toolList.find(([key]) => key === tools.active)[3];
  const reason = inspected.validation?.reason;
  return <div className={'editor-hint' + (invalid ? ' editor-validation' : '')} role={invalid ? 'status' : undefined}>
    {invalid ? editorLimitError(anchors) || (anchors.length >= 3 && reason ?
      'Invalid exterior · ' + reason.replace(/_/g, ' ') + '. Adjust the curve or cancel.' :
      'Use the Pen (P) to draw from the centre of the base towards the rim.') :
      tools.selection.handle ? 'Option-drag to break continuity. Shift constrains the angle. Delete retracts this handle.' : hint}
    <div>Scroll to zoom · Space-drag to pan · ⌘ / Ctrl suspends snapping</div>
  </div>;
}

export default function ProfileEditor({ initialModel, initialConstruction, gridSeed, datum = 100,
  onApply, onCancel, onChange, onFlush, preview, diagnosticThickness, applyLabel = 'Apply profile', applyDisabled }) {
  const [diagnostics, setDiagnostics] = useState(false);
  const draft = useProfileDraft({ initialModel, initialConstruction, gridSeed, datum, onChange, onFlush });
  const viewport = useProfileViewport(draft, datum);
  const tools = useProfileTools(draft, viewport, datum);
  const { viewBox: box, units } = viewport;
  const path = useMemo(() => anchorsToPath(draft.anchors), [draft.anchors]);
  const active = tools.selection.object ? ' profile-selected' : '';
  return <div className={'profile-editor' + (preview ? ' profile-editor-split' : '')}>
    <ProfileToolbar draft={draft} tools={tools} viewport={viewport} datum={datum} diagnostics={diagnostics}
      toggleDiagnostics={GeometryDiagnostics && (() => setDiagnostics(value => !value))}
      onApply={() => onApply?.(path, draft.applyModel())} onCancel={onCancel}
      applyLabel={applyLabel} applyDisabled={applyDisabled} />
    <section className="drawing-pane" aria-label="Profile drawing">
      <header className="drawing-heading">
        <span className="editor-eyebrow">2D profile · drawing mm</span>
        <span className="drawing-datum">Height above baseline · before compensation</span>
      </header>
      <svg ref={viewport.svgRef} aria-label="Editable vessel profile"
        className={'editor-canvas tool-' + tools.active + (tools.hover?.pointType ? ' over-control' : tools.hover?.i != null ? ' over-segment' : '')}
        tabIndex={0} onMouseDown={tools.onMouseDown} onMouseMove={tools.onHover} onMouseLeave={tools.onLeave}
        viewBox={[box.x, box.y, box.w, box.h].join(' ')} preserveAspectRatio="xMinYMin meet">
        <ConstructionLayer construction={draft.construction} datum={datum} viewBox={box} units={units} snap={tools.snap} />
        <path className={'path-preview' + active} d={path} />
        {draft.mirror && <path transform="scale(-1,1)" className={'path-preview profile-mirror' + active} d={path} />}
        {GeometryDiagnostics && diagnostics && <GeometryDiagnostics anchors={draft.anchors}
          thickness={diagnosticThickness} viewBox={box} />}
        <Feedback tools={tools} anchors={draft.anchors} units={units} />
        <ControlPoints controls={tools.controls} units={units} />
        {tools.hover?.pointType && controlMark(tools.hover, units, true)}
        <ConstructionRulers datum={datum} viewBox={box} units={units} />
      </svg>
      <Hint draft={draft} tools={tools} />
    </section>
    {preview}
  </div>;
}

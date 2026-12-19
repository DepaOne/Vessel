import React, { useEffect, useState } from 'react';
import { sampleOrderedEditorPoints } from '../utils/orderedExternalProfile';
import { offsetOrderedContour } from '../utils/orderedContourOffset';
import { analyzeOrderedContourIntersections } from '../utils/orderedContourIntersections';
import { analyzeOrderedContourClearance } from '../utils/orderedContourClearance';

const path = points => points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
const MAX_POINTS = 5000;

// Temporary editor-only diagnostics. Never validate Apply, publish a model or
// feed the production preview. Coordinates stay in drawing mm; only y flips.
function inspect(anchors, thickness) {
  if (!(Number.isFinite(thickness) && thickness > 0)) return { message: 'A positive wall thickness is required.' };
  if (anchors.length > MAX_POINTS) return { message: 'Incomplete: editor diagnostic point budget exceeded.' };
  const sampled = sampleOrderedEditorPoints(anchors);
  if (!sampled) return { message: 'Unavailable: fewer than two points, malformed curve or sampling limit.' };
  if (sampled.length > MAX_POINTS) return { message: 'Incomplete: editor diagnostic point budget exceeded; no simplification performed.' };
  const source = sampled.map(p => ({ x: p.x, y: -p.y }));
  const raw = offsetOrderedContour(source, thickness, 'left');
  if (!raw.points) return { raw, message: `Offset unresolved: ${raw.diagnostics[0]?.code || raw.status}.` };
  const intersections = analyzeOrderedContourIntersections(raw.points, { maxPairVisits: 20000, maxRecords: 200 });
  const clearance = analyzeOrderedContourClearance(source, raw.points, thickness, { maxPairTests: 20000, maxNodeVisits: 100000 });
  return { raw, intersections, clearance,
    message: `${intersections.complete ? '' : 'Incomplete intersection analysis · '}${intersections.intersections.length} intersections · ` +
      (clearance.complete ? `minimum clearance ${clearance.minimumDistance.toFixed(4)} mm (${clearance.status})` : 'Incomplete clearance analysis') };
}

export default function ProfileGeometryDiagnostics({ anchors, thickness, viewBox }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    // Coalesce dragging; never show old geometry against a newer draft.
    const timer = setTimeout(() => setResult({ anchors, thickness, ...inspect(anchors, thickness) }), 150);
    return () => clearTimeout(timer);
  }, [anchors, thickness]);
  const current = result?.anchors === anchors && result?.thickness === thickness ? result : null;
  const raw = current?.raw;
  const markers = current?.intersections?.intersections || [];
  const violations = current?.clearance?.segments.filter(s => s.status === 'violation') || [];
  const nearest = current?.clearance?.nearest;
  const font = viewBox.w / 75, radius = viewBox.w / 250;
  return <g className="editor-geometry-diagnostics" pointerEvents="none" aria-label="Geometry diagnostic overlay">
    <g transform="scale(1,-1)" fill="none" strokeWidth="2">
      {raw?.points ? <path className="diagnostic-offset" d={path(raw.points)} /> : raw?.segments.filter(Boolean).map(s =>
        <path key={s.sourceSegmentIndex} className="diagnostic-offset" strokeDasharray="5 4" d={path([s.start, s.end])} />)}
      {violations.map(s => <path key={s.candidateSegmentIndex} className="diagnostic-violation"
        d={path(raw.points.slice(s.candidateSegmentIndex, s.candidateSegmentIndex + 2))} />)}
      {markers.map((r, i) => r.point
        ? <circle key={i} className="diagnostic-intersection" cx={r.point.x} cy={r.point.y} r={radius} />
        : <path key={i} className="diagnostic-intersection" strokeWidth="4" d={path(r.overlap)} />)}
      {nearest && <path className="diagnostic-clearance" strokeDasharray="3 3" d={path([nearest.sourcePoint, nearest.candidatePoint])} />}
    </g>
    <g fontSize={font} transform={`translate(${viewBox.x + font},${viewBox.y + font})`}>
      <rect x={-font / 2} y={-font / 2} width={viewBox.w - font} height={font * 4.7} fill="var(--panel-bg)" opacity="0.94" />
      <text y={font} fill="var(--text)">Development diagnostics · left offset {thickness} mm · authored side only</text>
      <text y={font * 2.25} fill="var(--text)">{current?.message || 'Updating diagnostics…'}</text>
      <text y={font * 3.5} fill="var(--text)">Blue: raw offset · red: intersections · orange: clearance violations · dashed: nearest pair. Not material validation.</text>
    </g>
  </g>;
}

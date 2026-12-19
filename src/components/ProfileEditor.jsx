import { inspectExteriorEditor } from '../utils/orderedExternalProfile';
import { editorLimitError } from '../utils/profileLimits';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Bezier } from 'bezier-js';
import './ProfileEditor.css';
import { anchorsToPath, sampleEditorProfile } from '../utils/editableProfile';

// Compile the temporary overlay out of production builds.
const GeometryDiagnostics = process.env.NODE_ENV !== 'production'
    ? require('./ProfileGeometryDiagnostics').default : null;

export default function ProfileEditor({ onApply, onCancel, onChange, initialModel, preview, diagnosticThickness }) {
    // Model: each anchor has optional incoming (c1) and outgoing (c2) handles.
    // Segment i -> i+1 uses C p[i].c2 (control1) and p[i+1].c1 (control2)
    const [anchors, setAnchors] = useState(() => initialModel?.anchors || []);
    const [selectedIdx, setSelectedIdx] = useState(null);
    const [tool, setTool] = useState('select');
    const [showDiagnostics, setShowDiagnostics] = useState(false);
    const [drag, setDrag] = useState(null); // { type: 'anchor'|'c1'|'c2'|'placing', i, sx, sy }
    const svgRef = useRef(null);

    // History (undo/redo)
    const historyRef = useRef([]);
    const redoRef = useRef([]);
    const pushHistory = (snapshot) => {
        historyRef.current.push(JSON.parse(JSON.stringify(snapshot)));
        if (historyRef.current.length > 100) historyRef.current.shift();
        redoRef.current.length = 0;
    };
    const undo = () => {
        if (!historyRef.current.length) return;
        const prev = historyRef.current.pop();
        redoRef.current.push(JSON.parse(JSON.stringify(anchors)));
        setAnchors(prev);
        setSelectedIdx(null);
    };
    const redo = () => {
        if (!redoRef.current.length) return;
        const next = redoRef.current.pop();
        historyRef.current.push(JSON.parse(JSON.stringify(anchors)));
        setAnchors(next);
        setSelectedIdx(null);
    };

    // Mirror preview and lock-to-right
    const [mirror, setMirror] = useState(initialModel?.mirror !== false);
    const [lockRight, setLockRight] = useState(initialModel?.lockRight !== false);

    // Zoom/pan via viewBox
    const [viewBox, setViewBox] = useState({ x: 0, y: 0, w: 800, h: 600 });
    const panRef = useRef({ active: false, startX: 0, startY: 0, vbX: 0, vbY: 0 });
    const spaceDownRef = useRef(false);

    const fitDrawing = useCallback(() => {
        const svg = svgRef.current;
        if (!svg) return;
        const points = anchors.flatMap(a => [a, a.c1, a.c2].filter(Boolean));
        const minX = Math.min(0, ...points.map(p => mirror ? -Math.abs(p.x) : p.x));
        const maxX = Math.max(50, ...points.map(p => p.x));
        const minY = Math.min(0, ...points.map(p => p.y));
        const maxY = Math.max(100, ...points.map(p => p.y));
        const aspect = (svg.clientWidth || 800) / (svg.clientHeight || 600);
        const h = Math.max((maxY - minY) * 1.3, (maxX - minX) * 1.3 / aspect);
        const w = h * aspect;
        setViewBox({ x: (minX + maxX - w) / 2, y: (minY + maxY - h) / 2, w, h });
    }, [anchors, mirror]);
    const initialFit = useRef(fitDrawing);
    useEffect(() => { initialFit.current(); }, []);

    const sourceChanged = useMemo(() => {
        const original = initialModel?.anchors || [];
        const samePoint = (a,b) => (!a && !b) || (!!a && !!b && a.x === b.x && a.y === b.y);
        return original.length !== anchors.length || anchors.some((a,i) =>
            !samePoint(a,original[i]) || !samePoint(a.c1,original[i].c1) || !samePoint(a.c2,original[i].c2));
    }, [anchors, initialModel]);
    const sectionKind = initialModel?.sectionKind || (sourceChanged && anchors[0]?.x === 0 ? 'complete-exterior' : undefined);
    const model = useMemo(() => ({ ...initialModel, anchors, mirror, lockRight, ...(sectionKind ? {sectionKind} : {}) }), [initialModel, anchors, mirror, lockRight, sectionKind]);
    const latestModel = useRef(model);
    latestModel.current = model;
    const publishedModel = useRef(null);
    const publishModel = useCallback(() => {
        if (publishedModel.current !== latestModel.current) {
            publishedModel.current = latestModel.current;
            onChange?.(latestModel.current);
        }
    }, [onChange]);
    const inspected = useMemo(() => sectionKind ? inspectExteriorEditor(anchors) : {points:sampleEditorProfile(anchors)}, [anchors, sectionKind]);
    const validProfile = inspected.points;
    const valid = !!validProfile;
    // Coalesce continuous drags, but publish validity transitions immediately.
    useEffect(() => {
        publishModel();
        const timer = setInterval(publishModel, 120);
        return () => clearInterval(timer);
    }, [publishModel]);
    useEffect(() => { publishModel(); }, [valid, publishModel]);

    // Keybindings: Space (pan), Delete, Undo/Redo
    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.target.closest?.('input, textarea, select, button, [contenteditable]')) return;
            if (e.code === 'Space') { spaceDownRef.current = true; e.preventDefault(); }
            if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                if (e.shiftKey) redo(); else undo();
            }
            if ((e.key === 'Backspace' || e.key === 'Delete') && selectedIdx != null) {
                e.preventDefault();
                deleteSelected();
            }
        };
        const onKeyUp = (e) => { if (e.code === 'Space') spaceDownRef.current = false; };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
        };
    });

    const dFromModel = () => anchorsToPath(anchors);

    // Add anchor or insert on segment (Alt), or start pan (Space/middle mouse)
    const onCanvasMouseDown = (e) => {
        const svg = svgRef.current;
        if (!svg) return;

        svg.focus();
        // Start pan
        if (e.button === 1 || spaceDownRef.current || tool === 'pan') {
            panRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                vbX: viewBox.x,
                vbY: viewBox.y
            };
            return;
        }

        if (e.button !== 0) return;

        const pt = svg.createSVGPoint();
        pt.x = e.clientX; pt.y = e.clientY;
        const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
        const mx = loc.x, my = loc.y;

        if ((e.altKey || tool === 'insert') && anchors.length >= 2) {
            const hit = findNearestSegment(mx, my, anchors);
            if (hit && hit.dist < viewBox.w * 10 / (svg.clientWidth || 800)) {
                pushHistory(anchors);
                const next = splitSegmentAt(anchors, hit.i, hit.t);
                setAnchors(next);
                setSelectedIdx(hit.i + 1);
                return;
            }
        }

        if (tool !== 'draw') { setSelectedIdx(null); return; }

        // Click begins a new anchor. If user drags, we’ll create a curve (Illustrator-style).
        const nx = anchors.length === 0 ? 0 : lockRight ? Math.max(0, mx) : mx;
        pushHistory(anchors);
        setAnchors([...anchors, { x: nx, y: my }]);
        setSelectedIdx(anchors.length);
        setDrag({ type: 'placing', i: anchors.length, sx: mx, sy: my });
    };

    // Mouse wheel zoom
    const onWheel = useCallback((e) => {
        e.preventDefault();
        const svg = svgRef.current;
        if (!svg) return;
        const scale = Math.exp(-e.deltaY * 0.001); // smooth zoom
        const pt = svg.createSVGPoint();
        pt.x = e.clientX; pt.y = e.clientY;
        const p = pt.matrixTransform(svg.getScreenCTM().inverse());
        setViewBox(v => {
            const nw = Math.max(40, Math.min(10000, v.w * scale));
            const nh = nw * (v.h / v.w);
            const nx = p.x - (p.x - v.x) * (nw / v.w);
            const ny = p.y - (p.y - v.y) * (nh / v.h);
            return { x: nx, y: ny, w: nw, h: nh };
        });
    }, []);

    useEffect(() => {
        const svg = svgRef.current;
        svg.addEventListener('wheel', onWheel, { passive: false });
        return () => svg.removeEventListener('wheel', onWheel);
    }, [onWheel]);

    // Pan and drag interactions
    useEffect(() => {
        const onMove = (e) => {
            const svg = svgRef.current;
            if (!svg) return;

            // Pan
            if (panRef.current.active) {
                const scaleX = viewBox.w / (svg.clientWidth || 1);
                const scaleY = viewBox.h / (svg.clientHeight || 1);
                const dx = (e.clientX - panRef.current.startX) * scaleX;
                const dy = (e.clientY - panRef.current.startY) * scaleY;
                setViewBox(v => ({ ...v, x: panRef.current.vbX - dx, y: panRef.current.vbY - dy }));
                return;
            }

            if (!drag) return;

            // Pointer in SVG coords
            const pt = svg.createSVGPoint();
            pt.x = e.clientX; pt.y = e.clientY;
            const loc = pt.matrixTransform(svg.getScreenCTM().inverse());

            // Click-drag during placement: set incoming handle on new anchor and mirror outgoing on previous
            if (drag.type === 'placing') {
                setAnchors(prev => {
                    const next = prev.slice();
                    const i = drag.i;
                    const curr = { ...next[i] };
                    const prevA = i > 0 ? { ...next[i - 1] } : null;

                    const dx = loc.x - curr.x;
                    const dy = loc.y - curr.y;
                    const movedEnough = Math.hypot(dx, dy) > 1.5;

                    if (movedEnough) {
                        curr.c1 = { x: curr.x + dx, y: curr.y + dy };
                        if (prevA) {
                            // Mirror handle for smooth join
                            prevA.c2 = { x: prevA.x - dx, y: prevA.y - dy };
                            next[i - 1] = prevA;
                        }
                        next[i] = curr;
                    }
                    return next;
                });
                return;
            }

            // Dragging existing nodes/handles
            setAnchors(prev => {
                const next = prev.slice();
                const n = { ...next[drag.i] };
                if (drag.type === 'anchor') {
                    n.x = drag.i === 0 && (sectionKind || prev[0].x === 0) ? 0 : lockRight ? Math.max(0, loc.x) : loc.x;
                    const dx = n.x - prev[drag.i].x, dy = loc.y - n.y;
                    n.y = loc.y;
                    if (n.c1) n.c1 = { x: n.c1.x + dx, y: n.c1.y + dy };
                    if (n.c2) n.c2 = { x: n.c2.x + dx, y: n.c2.y + dy };
                } else if (drag.type === 'c1') {
                    n.c1 = { x: loc.x, y: loc.y };
                } else if (drag.type === 'c2') {
                    n.c2 = { x: loc.x, y: loc.y };
                }
                next[drag.i] = n;
                return next;
            });
        };

        const onUp = () => {
            if (panRef.current.active) panRef.current.active = false;
            if (drag) setDrag(null);
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [drag, viewBox, lockRight, sectionKind]);

    // Nearest segment (cubic if a.c2 && b.c1, else line)
    function findNearestSegment(mx, my, pts) {
        let best = null;
        for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], b = pts[i + 1];
            if (a.c2 && b.c1) {
                const curve = new Bezier(a.x, a.y, a.c2.x, a.c2.y, b.c1.x, b.c1.y, b.x, b.y);
                const proj = curve.project({ x: mx, y: my });
                const dist = Math.hypot(proj.x - mx, proj.y - my);
                if (!best || dist < best.dist) best = { i, mode: 'cubic', t: proj.t, x: proj.x, y: proj.y, dist };
            } else {
                const dx = b.x - a.x, dy = b.y - a.y;
                const len2 = dx * dx + dy * dy || 1;
                const t = Math.max(0, Math.min(1, ((mx - a.x) * dx + (my - a.y) * dy) / len2));
                const x = a.x + t * dx, y = a.y + t * dy;
                const dist = Math.hypot(x - mx, y - my);
                if (!best || dist < best.dist) best = { i, mode: 'line', t, x, y, dist };
            }
        }
        return best;
    }

    // Split segment i->i+1 at t, return new anchors array
    function splitSegmentAt(pts, i, t) {
        const a = pts[i], b = pts[i + 1];
        const next = pts.slice();

        if (a.c2 && b.c1) {
            const curve = new Bezier(a.x, a.y, a.c2.x, a.c2.y, b.c1.x, b.c1.y, b.x, b.y);
            const { left, right } = curve.split(t);
            const mid = { x: left.points[3].x, y: left.points[3].y };

            const a2 = { ...a, c2: { x: left.points[1].x, y: left.points[1].y } };
            const midA = {
                ...mid,
                c1: { x: left.points[2].x, y: left.points[2].y },   // mid incoming
                c2: { x: right.points[1].x, y: right.points[1].y }, // mid outgoing
            };
            const b2 = { ...b, c1: { x: right.points[2].x, y: right.points[2].y } };

            next.splice(i, 2, a2, midA, b2);
            return next;
        } else {
            const mx = a.x + (b.x - a.x) * t;
            const my = a.y + (b.y - a.y) * t;
            next.splice(i + 1, 0, { x: mx, y: my });
            return next;
        }
    }

    // Smooth the selected anchor (auto c1/c2) using a simple mirrored-handle rule
    const smoothSelected = (k = 0.3) => {
        const i = selectedIdx;
        if (i == null) return;
        const prev = anchors[i - 1], curr = anchors[i], next = anchors[i + 1];
        if (!prev || !next) return;
        const vx = next.x - prev.x, vy = next.y - prev.y;
        const len = Math.hypot(vx, vy) || 1;
        const ux = vx / len, uy = vy / len;
        const d = k * len;

        const c1 = { x: curr.x - ux * d, y: curr.y - uy * d };
        const c2 = { x: curr.x + ux * d, y: curr.y + uy * d };

        pushHistory(anchors);
        setAnchors(arr => {
            const copy = arr.slice();
            copy[i] = { ...curr, c1, c2 };
            copy[i - 1] = { ...prev, c2: prev.c2 || { x: prev.x + (curr.x - prev.x) / 3, y: prev.y + (curr.y - prev.y) / 3 } };
            copy[i + 1] = { ...next, c1: next.c1 || { x: curr.x + (next.x - curr.x) * 2 / 3, y: curr.y + (next.y - curr.y) * 2 / 3 } };
            return copy;
        });
    };

    // Convert selected join to curve (adds handles on both sides)
    const convertSelectedToCurve = () => {
        const i = selectedIdx; if (i == null) return;
        const prev = anchors[i - 1], curr = anchors[i], next = anchors[i + 1];
        if (!prev && !next) return;
        const copy = anchors.map(a => ({ ...a }));
        if (prev) {
            const dx = curr.x - prev.x, dy = curr.y - prev.y;
            copy[i - 1].c2 = { x: prev.x + dx * (1 / 3), y: prev.y + dy * (1 / 3) };
            copy[i].c1 = { x: prev.x + dx * (2 / 3), y: prev.y + dy * (2 / 3) };
        }
        if (next) {
            const dx = next.x - curr.x, dy = next.y - curr.y;
            copy[i].c2 = { x: curr.x + dx * (1 / 3), y: curr.y + dy * (1 / 3) };
            copy[i + 1].c1 = { x: curr.x + dx * (2 / 3), y: curr.y + dy * (2 / 3) };
        }
        pushHistory(anchors);
        setAnchors(copy);
    };

    // Convert selected join to straight line (clears handles around it)
    const convertSelectedToLine = () => {
        const i = selectedIdx; if (i == null) return;
        const copy = anchors.map(a => ({ ...a }));
        if (copy[i - 1]) copy[i - 1] = { ...copy[i - 1], c2: null };
        if (copy[i]) copy[i] = { ...copy[i], c1: null, c2: null };
        if (copy[i + 1]) copy[i + 1] = { ...copy[i + 1], c1: null };
        pushHistory(anchors);
        setAnchors(copy);
    };

    // Delete selected anchor
    const deleteSelected = () => {
        const i = selectedIdx; if (i == null) return;
        pushHistory(anchors);
        setAnchors(prev => {
            const next = prev.slice();
            next.splice(i, 1);
            return next;
        });
        setSelectedIdx(null);
    };

    const onDone = () => { if (validProfile) onApply?.(dFromModel(), model); };
    const onClear = () => { pushHistory(anchors); setAnchors([]); setSelectedIdx(null); };

    return (
        <div className={`profile-editor${preview ? ' profile-editor-split' : ''}`}>
            <div className="editor-chrome">
            <div className="toolbar" aria-label="Drawing tools">
                <div className="tool-group" role="group" aria-label="Tools">
                    {['select', 'draw', 'insert', 'pan'].map(mode => (
                        <button key={mode} aria-pressed={tool === mode} onClick={() => setTool(mode)}>
                            {{ select: 'Select', draw: 'Draw', insert: 'Insert point', pan: 'Pan' }[mode]}
                        </button>
                    ))}
                </div>
                {selectedIdx != null && <div className="tool-group" role="group" aria-label="Selected point">
                    <button onClick={() => smoothSelected()} disabled={selectedIdx == null || selectedIdx === 0 || selectedIdx === anchors.length - 1}>Smooth</button>
                    <button onClick={convertSelectedToCurve} disabled={selectedIdx == null}>Curve</button>
                    <button onClick={convertSelectedToLine} disabled={selectedIdx == null}>Line</button>
                    <button onClick={deleteSelected} disabled={selectedIdx == null}>Delete</button>
                </div>}
                <div className="tool-group" role="group" aria-label="History and canvas">
                    <button onClick={undo} disabled={!historyRef.current.length}>Undo</button>
                    <button onClick={redo} disabled={!redoRef.current.length}>Redo</button>
                    <button onClick={fitDrawing}>Fit</button>
                    {GeometryDiagnostics && <button aria-pressed={showDiagnostics} onClick={() => setShowDiagnostics(value => !value)}>
                        Geometry diagnostics
                    </button>}
                    <button onClick={onClear} disabled={!anchors.length}>Clear</button>
                </div>
            </div>
            <details className="editor-settings">
                <summary>Options</summary>
                <div className="editor-options">
                    <label><input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} /> Mirror preview</label>
                    <label><input type="checkbox" checked={lockRight} onChange={e => setLockRight(e.target.checked)} /> Keep right of axis</label>
                </div>
            </details>
                <div className="editor-actions">
                    <button onClick={onCancel}>Cancel</button>
                    <button className="apply-profile" onClick={onDone} disabled={!validProfile}>Apply profile</button>
                </div>

            </div>
            <section className="drawing-pane" aria-label="Profile drawing">
            <header className="drawing-heading">
                <span className="editor-eyebrow">2D profile</span>
            </header>
            <svg
                ref={svgRef}
                className={`editor-canvas tool-${tool}`}
                aria-label="Editable vessel profile"
                onMouseDown={onCanvasMouseDown}
                tabIndex={0}
                viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
                preserveAspectRatio="xMinYMin meet"
            >
                {/* axis line at x=0 */}
                <line className="guide-line" x1="0" y1={viewBox.y} x2="0" y2={viewBox.y + viewBox.h} />

                {/* Path preview */}
                <path className="path-preview" d={dFromModel()} />
                {mirror && (
                    <g transform="scale(-1,1)">
                        <path className="path-preview" d={dFromModel()} />
                    </g>
                )}
                {GeometryDiagnostics && showDiagnostics && <GeometryDiagnostics anchors={anchors}
                    thickness={diagnosticThickness} viewBox={viewBox} />}
                {/* Handles and anchors */}
                {anchors.map((p, i) => (
                    <g key={i}>
                        {p.c1 && <line className="handle-line" x1={p.x} y1={p.y} x2={p.c1.x} y2={p.c1.y} />}
                        {p.c2 && <line className="handle-line" x1={p.x} y1={p.y} x2={p.c2.x} y2={p.c2.y} />}

                        {p.c1 && (
                            <circle
                                className="handle"
                                cx={p.c1.x}
                                cy={p.c1.y}
                                r={viewBox.w / 140}
                                onMouseDown={(e) => { e.stopPropagation(); if (tool === 'pan' || spaceDownRef.current || e.button === 1) { onCanvasMouseDown(e); return; } if (e.button !== 0) return; svgRef.current.focus(); pushHistory(anchors); setDrag({ type: 'c1', i }); }}
                            />
                        )}
                        {p.c2 && (
                            <circle
                                className="handle"
                                cx={p.c2.x}
                                cy={p.c2.y}
                                r={viewBox.w / 140}
                                onMouseDown={(e) => { e.stopPropagation(); if (tool === 'pan' || spaceDownRef.current || e.button === 1) { onCanvasMouseDown(e); return; } if (e.button !== 0) return; svgRef.current.focus(); pushHistory(anchors); setDrag({ type: 'c2', i }); }}
                            />
                        )}

                        <circle
                            className={`anchor${i === selectedIdx ? ' selected' : ''}`}
                            cx={p.x}
                            cy={p.y}
                            r={viewBox.w / 110}
                            onMouseDown={(e) => { e.stopPropagation(); if (tool === 'pan' || spaceDownRef.current || e.button === 1) { onCanvasMouseDown(e); return; } if (e.button !== 0) return; svgRef.current.focus(); pushHistory(anchors); setSelectedIdx(i); setDrag({ type: 'anchor', i }); }}
                        />
                    </g>
                ))}
            </svg>
            <p className={`editor-hint${!validProfile ? ' editor-validation' : ''}`} role={!validProfile ? 'status' : undefined}>
                {!validProfile ? editorLimitError(anchors) || (inspected.validation ? `Invalid exterior: ${inspected.validation.reason.replace(/_/g, ' ')}. Your draft is retained; adjust the curve or cancel.` : 'Add a profile with both width and height to preview and apply.') : <>
                    {{ select: 'Drag points or handles to reshape.', draw: 'Click to add a point; drag to create a curve.', insert: 'Click near a segment to insert a point.', pan: 'Drag the canvas to move around.' }[tool]}
                    {' '}Scroll to zoom · Space + drag to pan
                </>}
            </p>
            </section>
            {preview}
        </div>
    );
}
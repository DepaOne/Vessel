import { MAX_PROFILE_SOURCE_POINTS } from '../utils/profileLimits';
import { normalizeExterior, validateExterior } from '../utils/orderedExternalProfile';
import React, { useState, useRef, useLayoutEffect, useMemo } from 'react';
import { sampleOrderedSvgPath } from '../utils/orderedSvgProfile';

function discardRead(pending) {
    const reader = pending.current;
    pending.current = null;
    reader?.abort?.();
}

function coordinate(token) {
    const number = Number(token);
    if (!Number.isFinite(number) || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token.trim())) {
        throw new Error('Invalid SVG coordinate. Use numeric coordinates in a single coordinate system.');
    }
    return number;
}

const SVGImporter = ({ onProfileImported, revision, editing, acceptedProfile, importing, importFailure }) => {
    const [importError, setImportError] = useState('');
    const [submission, setSubmission] = useState(null);
    const fileInputRef = useRef(null);

    // Enqueueing a candidate does not imply it was accepted. A no-op may
    // retain its revision. A changed success advances it by exactly one.
    const matches = useMemo(() => {
        if (!submission) return false;
        if (acceptedProfile === undefined) return true; // standalone synchronous consumer
        const { points } = submission;
        return acceptedProfile?.kind === 'sampled' && acceptedProfile.sectionKind === 'complete-exterior' &&
            acceptedProfile.points.length === points.length &&
            points.every((p, i) => p.x === acceptedProfile.points[i].x && p.y === acceptedProfile.points[i].y);
    }, [submission, acceptedProfile]);
    const awaiting = submission && !editing && revision === submission.revision && importing;
    const accepted = matches && !editing && !awaiting && !importFailure &&
        (revision === submission.revision || revision === submission.revision + 1);
    useLayoutEffect(() => {
        if (submission && (editing || (!awaiting && (importFailure || (revision !== submission.revision && !accepted))))) {
            setSubmission(null);
        }
    }, [submission, editing, awaiting, importFailure, revision, accepted]);

    const pendingReader = useRef(null);
    const importProfile = useRef(onProfileImported);
    useLayoutEffect(() => { importProfile.current = onProfileImported; }, [onProfileImported]);
    // A newer selection, design revision, draft or session supersedes this read.
    useLayoutEffect(() => () => discardRead(pendingReader), [revision, editing]);

    const handleFileUpload = (event) => {
        const file = event.target.files[0];
        event.target.value = '';
        if (file) {
            discardRead(pendingReader);
            setSubmission(null);
            setImportError('');
        }
        if (file && file.type === 'image/svg+xml') {
            const reader = new FileReader();
            pendingReader.current = reader;
            reader.onload = (e) => {
                if (pendingReader.current !== reader) return;
                pendingReader.current = null;
                parseProfile(e.target.result);
            };
            reader.onerror = () => {
                if (pendingReader.current !== reader) return;
                pendingReader.current = null;
                setImportError('Could not read SVG file.');
            };
            reader.readAsText(file);
        }
    };


    const parseProfile = (svgText) => {
        try {
            const parser = new DOMParser();
            const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');
            if (svgDoc.querySelector('parsererror')) throw new Error('Malformed SVG document.');
            if (svgDoc.querySelector('[transform]')) throw new Error('Apply SVG transforms before importing the exterior profile.');

            // Try to find different types of SVG elements
            let points = [];

            // 1. Try paths (choose the one with largest vertical span)
            const paths = svgDoc.querySelectorAll('path');
            if (paths.length > 0) {
                let best = null;
                paths.forEach((p, idx) => {
                    const d = p.getAttribute('d');
                    if (!d) return;
                    const pts = sampleOrderedSvgPath(d);
                    if (pts.length < 2) return;

                    const ys = pts.map(pt => pt.y);
                    const xs = pts.map(pt => pt.x);
                    const yRange = Math.max(...ys) - Math.min(...ys);
                    const xRange = Math.max(...xs) - Math.min(...xs);

                    // Prefer vertical span; tie-break by count
                    const score = yRange;
                    if (!best || score > best.score || (score === best.score && pts.length > best.points.length)) {
                        best = { points: pts, idx, yRange, xRange, score };
                    }
                });

                if (best) {
                    points = best.points;
                }
            }

            // 2. Try polylines
            if (points.length === 0) {
                const polylines = svgDoc.querySelectorAll('polyline');
                if (polylines.length > 0) {
                    const pointsAttr = polylines[0].getAttribute('points');
                    points = polylineToPoints(pointsAttr);
                }
            }

            // 3. Try polygons
            if (points.length === 0) {
                const polygons = svgDoc.querySelectorAll('polygon');
                if (polygons.length > 0) {
                    const pointsAttr = polygons[0].getAttribute('points');
                    points = polylineToPoints(pointsAttr);
                }
            }

            // 4. Try lines
            if (points.length === 0) {
                const lines = svgDoc.querySelectorAll('line');
                if (lines.length > 0) {
                    points = linesToPoints(lines);
                }
            }

            // 5. Try rectangles
            if (points.length === 0) {
                const rects = svgDoc.querySelectorAll('rect');
                if (rects.length > 0) {
                    points = rectToPoints(rects[0]);
                }
            }

            if (!points || points.length === 0) throw new Error('No supported exterior path found in SVG.');
            if (points && points.length > 0) {
                // SVG is explicitly y-down; the initial endpoint defines the axis.
                // Keep every sampled point in traversal order (no simplification).
                const raw = points;
                points = normalizeExterior(points, 'svg', points[0].x);
                if (points.length > MAX_PROFILE_SOURCE_POINTS) throw new Error('Imported profiles support up to 10,000 sampled points. No points have been removed.');
                const validation = validateExterior(points);
                if (!validation.valid) throw new Error(`Invalid exterior: ${validation.reason}`);
                if (importProfile.current(points, { sectionKind:'complete-exterior' }) === false) return;
                setImportError('');
                setSubmission({ points, raw, revision });
            }
        } catch (error) {
            setImportError(error.message);
        }
    };

    const polylineToPoints = (pointsAttr) => {
        if (!pointsAttr) return [];

        const coords = pointsAttr.trim().split(/\s*,\s*|\s+/).map(coordinate);
        if (coords.length % 2) throw new Error('SVG points require complete x and y pairs.');
        const points = [];

        for (let i = 0; i < coords.length; i += 2) {
            points.push({ x: coords[i], y: coords[i + 1] });
        }

        return points;
    };

    const linesToPoints = (lines) => {
        const points = [];

        Array.from(lines).forEach(line => {
            const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map(key => coordinate(line.getAttribute(key) ?? '0'));
            const last = points[points.length - 1];
            if (last && (last.x !== x1 || last.y !== y1)) throw new Error('SVG lines must form one connected path in order.');
            if (!last) points.push({ x: x1, y: y1 });
            points.push({ x: x2, y: y2 });
        });

        return points;
    };

    const rectToPoints = (rect) => {
        const x = parseFloat(rect.getAttribute('x') || 0);
        const y = parseFloat(rect.getAttribute('y') || 0);
        const width = parseFloat(rect.getAttribute('width') || 100);
        const height = parseFloat(rect.getAttribute('height') || 100);

        const points = [
            { x: x, y: y },
            { x: x + width, y: y },
            { x: x + width, y: y + height },
            { x: x, y: y + height }
        ];

        return points;
    };

    return (
        <div className="svg-importer">
            {importError && <p role="alert">{importError}</p>}
            <input
                type="file"
                ref={fileInputRef}
                accept=".svg"
                aria-label="Select SVG profile"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
            />
            <button
                onClick={() => fileInputRef.current?.click()}
            >
                Import SVG Profile
            </button>
            {awaiting && <div className="control-note" role="status">Checking imported profile…</div>}
            {accepted && (
                <div className="control-note" role="status">
                    SVG imported successfully
                </div>
            )}
            {accepted && (
                <div className="import-point-data">
                    <details>
                        <summary>Show Point Data</summary>
                        <div>
                            <strong>Raw Points:</strong>
                            <pre>{JSON.stringify(submission.raw, null, 2)}</pre>
                            <strong>Normalized Points:</strong>
                            <pre>{JSON.stringify(submission.points, null, 2)}</pre>
                        </div>
                    </details>
                </div>
            )}
        </div>
    );
};

export default SVGImporter;

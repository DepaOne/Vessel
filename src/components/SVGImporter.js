import { MAX_PROFILE_SOURCE_POINTS } from '../utils/profileLimits';
import { normalizeExterior, validateExterior } from '../utils/orderedExternalProfile';
import React, { useState, useRef } from 'react';
import { sampleOrderedSvgPath } from '../utils/orderedSvgProfile';

const SVGImporter = ({ onProfileImported }) => {
    const [importError, setImportError] = useState('');
    const [svgContent, setSvgContent] = useState('');
    const [rawPoints, setRawPoints] = useState([]);
    const [normalizedPoints, setNormalizedPoints] = useState([]);
    const fileInputRef = useRef(null);

    const handleFileUpload = (event) => {
        const file = event.target.files[0];
        if (file && file.type === 'image/svg+xml') {
            const reader = new FileReader();
            reader.onload = (e) => {
                const svgText = e.target.result;
                setSvgContent(svgText);
                parseProfile(svgText);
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
                    console.log('Found polyline elements:', polylines.length);
                    const pointsAttr = polylines[0].getAttribute('points');
                    points = polylineToPoints(pointsAttr);
                }
            }

            // 3. Try polygons
            if (points.length === 0) {
                const polygons = svgDoc.querySelectorAll('polygon');
                if (polygons.length > 0) {
                    console.log('Found polygon elements:', polygons.length);
                    const pointsAttr = polygons[0].getAttribute('points');
                    points = polylineToPoints(pointsAttr);
                }
            }

            // 4. Try lines
            if (points.length === 0) {
                const lines = svgDoc.querySelectorAll('line');
                if (lines.length > 0) {
                    console.log('Found line elements:', lines.length);
                    points = linesToPoints(lines);
                }
            }

            // 5. Try rectangles
            if (points.length === 0) {
                const rects = svgDoc.querySelectorAll('rect');
                if (rects.length > 0) {
                    console.log('Found rect elements:', rects.length);
                    points = rectToPoints(rects[0]);
                }
            }

            if (!points || points.length === 0) throw new Error('No supported exterior path found in SVG.');
            if (points && points.length > 0) {
                // SVG is explicitly y-down; the initial endpoint defines the axis.
                // Keep every sampled point in traversal order (no simplification).
                points = normalizeExterior(points, 'svg', points[0].x);
                if (points.length > MAX_PROFILE_SOURCE_POINTS) throw new Error('Imported profiles support up to 10,000 sampled points. No points have been removed.');
                const validation = validateExterior(points);
                if (!validation.valid) throw new Error(`Invalid exterior: ${validation.reason}`);
                setImportError('');

                // Update outputs
                setRawPoints(points);
                setNormalizedPoints(points);
                onProfileImported(points, { sectionKind:'complete-exterior' });
            }
        } catch (error) {
            setImportError(error.message);
            console.error('Error parsing SVG:', error);
        }
    };

    const polylineToPoints = (pointsAttr) => {
        if (!pointsAttr) return [];

        const coords = pointsAttr.trim().split(/[\s,]+/).map(v => parseFloat(v));
        const points = [];

        for (let i = 0; i < coords.length; i += 2) {
            if (i + 1 < coords.length) {
                points.push({ x: coords[i], y: coords[i + 1] });
            }
        }

        return points;
    };

    const linesToPoints = (lines) => {
        const points = [];

        Array.from(lines).forEach(line => {
            const x1 = parseFloat(line.getAttribute('x1') || 0);
            const y1 = parseFloat(line.getAttribute('y1') || 0);
            const x2 = parseFloat(line.getAttribute('x2') || 0);
            const y2 = parseFloat(line.getAttribute('y2') || 0);

            points.push({ x: x1, y: y1 });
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
                onChange={handleFileUpload}
                style={{ display: 'none' }}
            />
            <button
                onClick={() => fileInputRef.current?.click()}
            >
                Import SVG Profile
            </button>
            {svgContent && (
                <div className="control-note" role="status">
                    SVG imported successfully
                </div>
            )}
            {rawPoints.length > 0 && (
                <div className="import-point-data">
                    <details>
                        <summary>Show Point Data</summary>
                        <div>
                            <strong>Raw Points:</strong>
                            <pre>{JSON.stringify(rawPoints, null, 2)}</pre>
                            <strong>Normalized Points:</strong>
                            <pre>{JSON.stringify(normalizedPoints, null, 2)}</pre>
                        </div>
                    </details>
                </div>
            )}
        </div>
    );
};

export default SVGImporter;

import React, { useMemo } from 'react';
import { prepareDerivedGeometry } from '../rendering/derivedGeometryAdapter';
import { displayRings } from '../rendering/displayValidation';
import { dimensionLabel } from '../rendering/vesselBuffers';
import { createDefaultCupProfile } from '../utils/defaultCupProfile';
import { getCustomProfileInterior } from '../utils/customProfileCapacity';
import DimensionOverlay from './DimensionOverlay';

export function getSideProfileScale(viewWidth, viewHeight, height, diameter) {
  const aspectRatio = height / diameter;
  const fitRatio = aspectRatio < 1.25 ? 0.62 : 0.82;
  return Math.min(
    viewWidth * fitRatio / diameter,
    viewHeight * fitRatio / height
  );
}

export function buildSideProfilePath(profile, centerX, bottomY, scale, closed = true) {
  if (!Array.isArray(profile) || profile.length < 2) return '';

  let path = `M ${centerX + profile[0].x * scale} ${bottomY - profile[0].y * scale}`;
  profile.slice(1).forEach(point => {
    path += ` L ${centerX + point.x * scale} ${bottomY - point.y * scale}`;
  });
  return closed ? `${path} Z` : path;
}

function ContainerSVG({ display, derivedGeometry, height = 0, diameter = 0, strokeWidth, strokeColor, rimRadius = 0, customProfile = null, sectionKind, fillLine = null, showFillLine = false, viewportWidth, viewportHeight, showDimensions = false, zoom = 1 }) {
  const prepared = display !== undefined;
  const packet = display?.payload;
  const current = !prepared || display?.freshness === 'current';
  const adapted = useMemo(() => {
    if (!prepared) return derivedGeometry === undefined ? null : prepareDerivedGeometry(derivedGeometry);
    if (!packet?.ok) return { available: false };
    return { ...packet, available: true, rings: displayRings(packet) };
  }, [prepared, packet, derivedGeometry]);
  const physicalHeight = adapted ? adapted.measurements?.height ?? 0 : height;
  const physicalDiameter = adapted ? adapted.measurements?.diameter ?? 0 : diameter;
  const frameHeight = adapted?.available ? adapted.frame.height : height;
  const frameDiameter = adapted?.available ? adapted.frame.diameter : diameter;
  const viewWidth = Math.max(300, viewportWidth || 1000);
  const viewHeight = Math.max(300, viewportHeight || 800);
  const baseScale = getSideProfileScale(viewWidth, viewHeight, frameHeight || 1, frameDiameter || 1);
  const scale = baseScale * zoom;
  const centerX = viewWidth / 2;
  const bottomY = viewHeight / 2 + (adapted?.available ? adapted.frame.centerY : height / 2) * scale;

  const construction = !adapted && customProfile ? getCustomProfileInterior(customProfile, height, diameter, strokeWidth, rimRadius, sectionKind) : null;
  const openExterior = adapted ? !adapted.closed : construction?.status === 'unsupported-interior';
  const profile = adapted ? (adapted.available ? adapted.points : []) : construction ? construction.latheProfile : createDefaultCupProfile(height, diameter, strokeWidth, rimRadius).points;
  const rightPath = adapted?.rings
    ? adapted.rings.map(ring => buildSideProfilePath(ring, centerX, bottomY, scale, !openExterior)).join(' ')
    : buildSideProfilePath(profile, centerX, bottomY, scale, !openExterior);
  const visibleFillLine = !current || adapted?.ordered ? null :
    prepared ? adapted.fillLine : adapted ? (adapted.available ? adapted.fillLine ?? fillLine : null) : fillLine;
  const fillRadius = visibleFillLine?.radius || 0;

  const leftEdge = centerX - physicalDiameter * scale / 2;
  const rightEdge = centerX + physicalDiameter * scale / 2;
  const dimensionBottomY = bottomY - (adapted?.exteriorMinY ?? 0) * scale;
  const topY = dimensionBottomY - physicalHeight * scale;
  const diameterY = dimensionBottomY + 28;
  const heightX = rightEdge + 26;
  const dimensionLayout = {
    height: physicalHeight * scale >= 32 && heightX < viewWidth - 28 && topY > 12 && dimensionBottomY < viewHeight - 12 ? {
      path: `M${rightEdge + 7},${topY} H${heightX + 5} M${rightEdge + 7},${dimensionBottomY} H${heightX + 5} M${heightX},${topY} V${dimensionBottomY} M${heightX - 3},${topY + 3} l6,-6 M${heightX - 3},${dimensionBottomY + 3} l6,-6`,
      x: heightX + 12,
      y: (topY + dimensionBottomY) / 2
    } : null,
    diameter: physicalDiameter * scale >= 48 && leftEdge > 12 && rightEdge < viewWidth - 12 && diameterY < viewHeight - 60 ? {
      path: `M${leftEdge},${dimensionBottomY + 7} V${diameterY + 5} M${rightEdge},${dimensionBottomY + 7} V${diameterY + 5} M${leftEdge},${diameterY} H${rightEdge} M${leftEdge - 3},${diameterY + 3} l6,-6 M${rightEdge - 3},${diameterY + 3} l6,-6`,
      x: centerX,
      y: diameterY + 16
    } : null
  };

  return (
    <>
      <svg
        id="container"
        width="100%"
        height="100%"
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Side profile of vessel"
      >
        <g fill={openExterior ? "none" : strokeColor} stroke={openExterior ? strokeColor : "none"} strokeWidth={1}
          fillRule={adapted?.rings?.length > 1 ? 'evenodd' : undefined}>
          <path d={rightPath} />
          <path d={rightPath} transform={`translate(${centerX * 2} 0) scale(-1 1)`} />
        </g>

        {showFillLine && visibleFillLine && (
          <line
            x1={centerX - fillRadius * scale}
            x2={centerX + fillRadius * scale}
            y1={bottomY - visibleFillLine.y * scale}
            y2={bottomY - visibleFillLine.y * scale}
            stroke={strokeColor}
            strokeWidth={1}
            strokeDasharray="6 5"
            opacity={0.75}
          />
        )}

      </svg>
      <DimensionOverlay height={physicalHeight} diameter={physicalDiameter} visible={current && showDimensions && (!adapted || !!adapted.measurements)}
        label={prepared ? dimensionLabel(adapted.measurements?.basis) : ''} layout={dimensionLayout} />
    </>
  );
}

export default ContainerSVG;

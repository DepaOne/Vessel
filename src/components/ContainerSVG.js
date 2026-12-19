import React from 'react';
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

export function buildSideProfilePath(profile, centerX, bottomY, scale) {
  if (!Array.isArray(profile) || profile.length < 2) return '';

  let path = `M ${centerX + profile[0].x * scale} ${bottomY - profile[0].y * scale}`;
  profile.slice(1).forEach(point => {
    path += ` L ${centerX + point.x * scale} ${bottomY - point.y * scale}`;
  });
  return `${path} Z`;
}

function ContainerSVG({ height, diameter, strokeWidth, strokeColor, rimRadius = 0, customProfile = null, sectionKind, fillLine = null, showFillLine = false, viewportWidth, viewportHeight, showDimensions = false, zoom = 1 }) {
  const viewWidth = Math.max(300, viewportWidth || 1000);
  const viewHeight = Math.max(300, viewportHeight || 800);
  const baseScale = getSideProfileScale(viewWidth, viewHeight, height, diameter);
  const scale = baseScale * zoom;
  const centerX = viewWidth / 2;
  const bottomY = viewHeight / 2 + height * scale / 2;

  const construction = customProfile ? getCustomProfileInterior(customProfile, height, diameter, strokeWidth, rimRadius, sectionKind) : null;
  const openExterior = construction?.status === 'unsupported-interior';
  const profile = construction ? construction.latheProfile : createDefaultCupProfile(height, diameter, strokeWidth, rimRadius).points;
  const rightPath = buildSideProfilePath(profile, centerX, bottomY, scale).replace(openExterior ? / Z$/ : /$^/, '');
  const fillRadius = fillLine?.radius || 0;

  const leftEdge = centerX - diameter * scale / 2;
  const rightEdge = centerX + diameter * scale / 2;
  const topY = bottomY - height * scale;
  const dimensionBottomY = bottomY;
  const diameterY = dimensionBottomY + 28;
  const heightX = rightEdge + 26;
  const dimensionLayout = {
    height: height * scale >= 32 && heightX < viewWidth - 28 && topY > 12 && dimensionBottomY < viewHeight - 12 ? {
      path: `M${rightEdge + 7},${topY} H${heightX + 5} M${rightEdge + 7},${dimensionBottomY} H${heightX + 5} M${heightX},${topY} V${dimensionBottomY} M${heightX - 3},${topY + 3} l6,-6 M${heightX - 3},${dimensionBottomY + 3} l6,-6`,
      x: heightX + 12,
      y: (topY + dimensionBottomY) / 2
    } : null,
    diameter: diameter * scale >= 48 && leftEdge > 12 && rightEdge < viewWidth - 12 && diameterY < viewHeight - 60 ? {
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
        <g fill={openExterior ? "none" : strokeColor} stroke={openExterior ? strokeColor : "none"} strokeWidth={1}>
          <path d={rightPath} />
          <path d={rightPath} transform={`translate(${centerX * 2} 0) scale(-1 1)`} />
        </g>

        {showFillLine && fillLine && (
          <line
            x1={centerX - fillRadius * scale}
            x2={centerX + fillRadius * scale}
            y1={bottomY - fillLine.y * scale}
            y2={bottomY - fillLine.y * scale}
            stroke={strokeColor}
            strokeWidth={1}
            strokeDasharray="6 5"
            opacity={0.75}
          />
        )}

      </svg>
      <DimensionOverlay height={height} diameter={diameter} visible={showDimensions} layout={dimensionLayout} />
    </>
  );
}

export default ContainerSVG;
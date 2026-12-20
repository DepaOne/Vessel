import * as THREE from 'three';
import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import { createCustomCupLatheProfile } from '../utils/customProfileCapacity';
import { createDefaultCupProfile } from '../utils/defaultCupProfile';
import { applyRoughness, finalSectors } from './displayTreatments';
import { vesselShape } from './vesselBuffers';

// Compatibility for direct callers of the original viewport. App and the
// draft editor always supply a display, including explicit unavailability.
export function legacyVesselDisplay({ adapted, customProfile, height, diameter, sectionKind, thickness,
  rimRadius, roughness, renderMode, fillLine }) {
  if (adapted && !adapted.available) return null;
  const ordered = adapted ? adapted.ordered : sectionKind === 'complete-exterior';
  let profile;
  if (adapted) profile = adapted.points;
  else if (customProfile) {
    profile = createCustomCupLatheProfile(customProfile, height, diameter, thickness, rimRadius, sectionKind);
    if (!ordered && profile.length > 400) {
      profile = Array.from({ length: 400 }, (_, i) => profile[Math.round(i / 399 * (profile.length - 1))]);
    }
  } else profile = createDefaultCupProfile(height, diameter, thickness, rimRadius).points;
  const points = profile.map(point => new THREE.Vector2(point.x, point.y));
  const sectors = finalSectors(points.length);
  const geometry = ordered ? createOrderedLatheGeometry(adapted?.boundary || points, sectors) :
    new THREE.LatheGeometry(points, sectors);
  const frame = adapted?.frame ?? { centerY: height / 2, height, diameter };
  geometry.translate(0, -frame.centerY, 0);
  applyRoughness(geometry, roughness);
  geometry.computeBoundingBox();
  const edges = renderMode === 'surface' ? null : new THREE.EdgesGeometry(geometry, renderMode === 'technical' ? 18 : 1);
  if (adapted) return vesselShape(geometry, edges, { ...adapted, fillLine: adapted.fillLine ?? fillLine });
  const widestY = points.reduce((widest, point) => point.x > widest.x ? point : widest, points[0]).y - frame.centerY;
  return { geometry, edges, ordered, frame: { height, diameter }, centerY: frame.centerY, fillLine,
    dimensions: { height, diameter, bounds: geometry.boundingBox, widestY, centerY: 0 },
    shaderScale: { height, diameter } };
}

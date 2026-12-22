import { sampleExteriorEditor, exteriorBounds, COMPLETE_EXTERIOR } from './orderedExternalProfile';
import { editorLimitError } from './profileLimits';
import { svgPathToPoints, normalizeProfile } from './svgProfile';
import { getProfileBounds } from './profileDimensions';

export function anchorsToPath(anchors) {
  if (!anchors.length) return '';
  let path = `M${anchors[0].x},${anchors[0].y}`;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    path += a.c2 && b.c1
      ? ` C${a.c2.x},${a.c2.y},${b.c1.x},${b.c1.y},${b.x},${b.y}`
      : ` L${b.x},${b.y}`;
  }
  return path;
}

export function validateEditorModel(model) {
  const validPoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  if (!model || !Array.isArray(model.anchors) || model.anchors.length < 2 || editorLimitError(model.anchors) ||
      !model.anchors.every(a => validPoint(a) && (!a.c1 || validPoint(a.c1)) && (!a.c2 || validPoint(a.c2)))) return null;
  return JSON.parse(JSON.stringify(model));
}

export function sampleEditorProfile(anchors, sectionKind) {
  if (sectionKind === COMPLETE_EXTERIOR) return sampleExteriorEditor(anchors);
  if (editorLimitError(anchors) || anchors.length < 2) return null;
  const { points } = svgPathToPoints(anchorsToPath(anchors));
  const bounds = getProfileBounds(points);
  if (bounds.width < 0.001 || bounds.height < 0.001) return null;
  return normalizeProfile(points);
}

// Preserve curve handles while fitting the drawing to the current vessel dimensions.
export function createEditorModel(profile, savedModel, height, diameter, mirror = true, lockRight = true, sectionKind) {
  if (sectionKind === COMPLETE_EXTERIOR) {
    if (savedModel) {
      const points = sampleExteriorEditor(savedModel.anchors);
      if (!points) throw new Error('Invalid complete exterior editor');
      const b = exteriorBounds(points);
      const standing = points[0].y + savedModel.anchors[0].y;
      const minEditorY = standing - b.height;
      const elevation = (savedModel.datum ?? standing) - standing;
      const transform = p => ({ x:p.x*diameter/b.diameter, y:(p.y-minEditorY)*height/b.height - elevation });
      return { ...savedModel, sectionKind, anchors:savedModel.anchors.map(a=>({...a,...transform(a),...(a.c1?{c1:transform(a.c1)}:{}),...(a.c2?{c2:transform(a.c2)}:{})})) };
    }
    const b=exteriorBounds(profile);
    return { sectionKind, mirror, lockRight, anchors:profile.map(p=>({x:p.x*diameter/b.diameter,y:height-(p.y-b.standingY)*height/b.height})) };
  }
  const model = validateEditorModel(savedModel);
  if (model) {
    const { points } = svgPathToPoints(anchorsToPath(model.anchors));
    const bounds = getProfileBounds(points);
    if (bounds.width > 0 && bounds.height > 0) {
      const transform = p => ({ x: (p.x - bounds.minX) * diameter / (2 * bounds.width), y: (p.y - bounds.minY) * height / bounds.height });
      return { ...model, anchors: model.anchors.map(a => ({ ...a, ...transform(a), ...(a.c1 ? { c1: transform(a.c1) } : {}), ...(a.c2 ? { c2: transform(a.c2) } : {}) })) };
    }
  }
  const bounds = getProfileBounds(profile);
  const anchors = bounds.width > 0 && bounds.height > 0
    ? profile.map(p => ({ x: (p.x - bounds.minX) * diameter / (2 * bounds.width), y: height - (p.y - bounds.minY) * height / bounds.height }))
    : [{ x: 0, y: height }, { x: diameter / 2, y: height }, { x: diameter / 2, y: 0 }];
  return { anchors, mirror, lockRight, ...(!profile ? {sectionKind:COMPLETE_EXTERIOR} : {}) };
}

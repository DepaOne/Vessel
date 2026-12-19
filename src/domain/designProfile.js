import { sampleEditorProfile } from '../utils/editableProfile';
import { scaleProfilePoints } from '../utils/profileDimensions';

// Returns derived drawing points; never adds them to the persisted design.
export function getDesignProfilePoints(source) {
  switch (source.kind) {
    case 'default': return null;
    case 'sampled': return source.points;
    case 'bezier': return source.legacySamples || sampleEditorProfile(source.editor.anchors, source.sectionKind);
    default: throw new Error('Unsupported profile source');
  }
}

// Compare physical outlines, independent of sampling density. 0.01 mm matches
// the existing dimension resolution. Both directed distances must pass.
export function profilesAgree(samples, editor, height, diameter) {
  const reconstructed = sampleEditorProfile(editor.anchors);
  if (!reconstructed) return false;
  const a = scaleProfilePoints(samples, height, diameter), b = scaleProfilePoints(reconstructed, height, diameter);
  if (a.length === b.length && a.every((p,i) => p.x === b[i].x && p.y === b[i].y)) return true;
  const distance = (p, q, r) => {
    const dx = r.x-q.x, dy = r.y-q.y;
    const t = Math.max(0, Math.min(1, ((p.x-q.x)*dx+(p.y-q.y)*dy)/(dx*dx+dy*dy || 1)));
    return Math.hypot(p.x-q.x-t*dx, p.y-q.y-t*dy);
  };
  const within = (x,y) => x.every(p => {
    for (let i = 1; i < y.length; i++) if (distance(p,y[i-1],y[i]) <= .01) return true;
    return false;
  });
  return within(a,b) && within(b,a);
}

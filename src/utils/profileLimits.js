// A sampled source must fit in the editor without dropping any points.
export const MAX_PROFILE_SOURCE_POINTS = 10000;
export const MAX_CURVE_SAMPLES = 120;
// Retain approximately the old 1,000-anchor worst-case sampling workload,
// while allowing many more inexpensive straight segments.
export const MAX_EDITOR_SAMPLE_WORK = 120000;

export function editorLimitError(anchors) {
  if (!Array.isArray(anchors)) return 'Invalid profile anchors.';
  if (anchors.length > MAX_PROFILE_SOURCE_POINTS) {
    return `Profiles support up to ${MAX_PROFILE_SOURCE_POINTS.toLocaleString('en-GB')} anchors. Undo the last addition or cancel; no points have been removed.`;
  }
  let work = anchors.length ? 1 : 0;
  for (let i = 1; i < anchors.length; i++) {
    work += anchors[i - 1]?.c2 && anchors[i]?.c1 ? MAX_CURVE_SAMPLES : 1;
    if (work > MAX_EDITOR_SAMPLE_WORK) {
      return 'This profile exceeds the curve sampling budget. Undo the last edit or cancel; no points or handles have been removed.';
    }
  }
  return null;
}

// CSS pixels. The 1 px control outline sits on the edge of the 5 px square.
export const marker = {
  anchorWidth: 5, handleRadius: 2, insertionRadius: 3, hitRadius: 8, spacing: 9
};

// Keep the middle 30% of a short edge free for bending and insertion.
const endFraction = .35;
const distance = (a, b) => b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity;

export function drawingControls(anchors, selection, units) {
  const selected = new Set(selection.indices);
  let handles = [];
  const reach = marker.hitRadius * units;
  const spacing = marker.spacing * units;
  let last;
  const points = anchors.map((p, i) => {
    if (!selection.object && (selected.size || handles.length <= 4)) {
      for (const side of ['c1', 'c2']) {
        const h = p[side];
        if (!h || (h.x === p.x && h.y === p.y)) continue;
        const j = i + (side === 'c1' ? -1 : 1);
        if (selected.size && !selected.has(i) && !selected.has(j)) continue;
        const pair = anchors[j]?.[side === 'c1' ? 'c2' : 'c1'];
        const gap = Math.min(distance(p, h), distance(h, pair || anchors[j]));
        handles.push({ point: h, pointType: side, anchorIndex: i, reach: Math.min(reach, gap * endFraction),
          selected: selection.handle?.i === i && selection.handle.side === side });
      }
    }
    // Suppress overlapping marks at low zoom only. Every anchor remains
    // addressable and is revealed on hover, individual selection or zoom.
    const active = selected.has(i);
    const hidden = distance(p, last) < spacing && i + 1 < anchors.length &&
      !(active && !selected.has(i - 1));
    if (!hidden) last = p;
    const gap = Math.min(distance(p, anchors[i - 1]), distance(p, anchors[i + 1]));
    return { point: p, pointType: 'anchor', anchorIndex: i, selected: active,
      hidden, reach: Math.min(reach, gap * endFraction) };
  });
  // Simple curves keep their handles accessible without a selection.
  if (!selected.size && handles.length > 4) handles = [];
  for (const h of handles) {
    const a = points[h.anchorIndex];
    a.reach = Math.min(a.reach, distance(a.point, h.point) * endFraction);
  }
  return { points, handles, reach };
}

// Limit hits along a dense run, while keeping the target generous across it.
function beyondEnd(p, a, b) {
  if (!b) return false;
  const dx = b.x - a.x, dy = b.y - a.y;
  return (p.x - a.x) * dx + (p.y - a.y) * dy > endFraction * (dx * dx + dy * dy);
}

// Resolve overlapping hit areas by proximity instead of SVG paint order.
export function nearestControl({ points, handles, reach }, p) {
  let best, min = Infinity;
  for (const controls of [points, handles]) {
    for (const control of controls) {
      const dx = control.point.x - p.x, dy = control.point.y - p.y;
      const squared = dx * dx + dy * dy;
      if (squared < min) {
        min = squared;
        best = control;
      }
    }
  }
  if (!best || min > reach * reach) return null;
  if (min <= best.reach * best.reach) return best;
  if (best.pointType !== 'anchor') return null;
  const { point, anchorIndex: i } = best;
  return beyondEnd(p, point, points[i - 1]?.point) || beyondEnd(p, point, points[i + 1]?.point) ||
    beyondEnd(p, point, point.c1) || beyondEnd(p, point, point.c2) ? null : best;
}

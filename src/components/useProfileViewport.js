import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { gridBottom } from '../domain/profileConstruction';

export function drawingPoint(svg, event) {
  if (!svg.createSVGPoint) return { x: event.clientX, y: event.clientY };
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
}

function extent(svg) {
  return { w: svg.clientWidth || 800, h: svg.clientHeight || 600 };
}

function frame(x, y, units, size) {
  const w = size.w * units, h = size.h * units;
  return { x: x - w / 2, y: y - h / 2, w, h, units };
}

export default function useProfileViewport(draft, datum) {
  const svgRef = useRef(null);
  const [viewBox, setViewBox] = useState(() => frame(0, 50, 1, { w: 800, h: 600 }));
  function fit(grid = draft.construction, gridOnly = false) {
    const size = extent(svgRef.current);
    const includeGrid = gridOnly || grid.visible;
    let left = includeGrid ? -grid.width / 2 : 0, right = -left;
    let bottom = includeGrid ? gridBottom(grid, datum) : datum;
    let top = includeGrid ? bottom - grid.height : datum;
    if (!gridOnly) {
      for (const a of draft.anchors) {
        for (const p of [a, a.c1, a.c2]) {
          if (!p) continue;
          left = Math.min(left, p.x, draft.mirror ? -p.x : 0);
          right = Math.max(right, p.x);
          top = Math.min(top, p.y);
          bottom = Math.max(bottom, p.y);
        }
      }
    }
    const scale = Math.max((right - left) / size.w, (bottom - top) / size.h);
    setViewBox(frame((left + right) / 2, (top + bottom) / 2, 1.32 * (scale || 100 / size.h), size));
  }
  const initialFit = useRef(fit);
  const zoom = useCallback((point, factor) => {
    setViewBox(v => {
      const units = Math.max(0.00001, Math.min(10000, v.units * factor));
      const ratio = units / v.units;
      return { x: point.x + (v.x - point.x) * ratio, y: point.y + (v.y - point.y) * ratio,
        w: v.w * ratio, h: v.h * ratio, units };
    });
  }, []);
  const moving = useRef(false);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    initialFit.current();
    function wheel(e) {
      e.preventDefault();
      if (!moving.current) zoom(drawingPoint(svg, e), Math.exp(e.deltaY * (e.deltaMode ? .04 : .0015)));
    }
    svg.addEventListener('wheel', wheel, { passive: false });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      const size = extent(svg);
      setViewBox(v => frame(v.x + v.w / 2, v.y + v.h / 2, v.units, size));
    });
    observer?.observe(svg);
    return () => {
      observer?.disconnect();
      svg.removeEventListener('wheel', wheel);
    };
  }, [zoom]);
  return { svgRef, viewBox, setViewBox, zoom, fit, moving, units: viewBox.units };
}

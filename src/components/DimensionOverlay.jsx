import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

const DimensionOverlay = forwardRef(function DimensionOverlay({ height, diameter, visible, layout = null, label = '' }, ref) {
  const heightGroup = useRef(null), diameterGroup = useRef(null);
  const heightLine = useRef(null), diameterLine = useRef(null);
  const heightText = useRef(null), diameterText = useRef(null);

  useImperativeHandle(ref, () => ({
    update(layout) {
      for (const [placement, group, line, text, rotate] of [
        [layout?.height, heightGroup, heightLine, heightText, true],
        [layout?.diameter, diameterGroup, diameterLine, diameterText, false]
      ]) {
        if (!group.current) continue;
        group.current.style.display = placement ? '' : 'none';
        if (!placement) continue;
        line.current.setAttribute('d', placement.path);
        text.current.setAttribute('x', placement.x);
        text.current.setAttribute('y', placement.y);
        text.current.setAttribute('transform', rotate ? `rotate(-90 ${placement.x} ${placement.y})` : '');
      }
    }
  }), []);

  useEffect(() => {
    if (!layout) return;
    for (const [placement, group, line, text, rotate] of [
      [layout.height, heightGroup, heightLine, heightText, true],
      [layout.diameter, diameterGroup, diameterLine, diameterText, false]
    ]) {
      if (!group.current) continue;
      group.current.style.display = placement ? '' : 'none';
      if (!placement) continue;
      line.current.setAttribute('d', placement.path);
      text.current.setAttribute('x', placement.x);
      text.current.setAttribute('y', placement.y);
      text.current.setAttribute('transform', rotate ? `rotate(-90 ${placement.x} ${placement.y})` : '');
    }
  }, [layout]);

  return (
    <svg className="dimension-overlay" style={{ display: visible ? undefined : 'none' }}
      role="img" aria-label={`${label || 'Overall'} height ${height.toFixed(1)} millimetres; ${label.toLowerCase() || 'overall'} diameter ${diameter.toFixed(1)} millimetres`}>
      <g ref={heightGroup} style={{ display: 'none' }}>
        <path ref={heightLine} />
        <text ref={heightText}>{label && label + ' '}H {height.toFixed(1)} mm</text>
      </g>
      <g ref={diameterGroup} style={{ display: 'none' }}>
        <path ref={diameterLine} />
        <text ref={diameterText}>{label && label + ' '}Ø {diameter.toFixed(1)} mm</text>
      </g>
    </svg>
  );
});

export default DimensionOverlay;

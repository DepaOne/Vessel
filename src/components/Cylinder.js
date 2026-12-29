import React, { useRef, useLayoutEffect, useMemo, useState } from 'react';
import { prepareDerivedGeometry } from '../rendering/derivedGeometryAdapter';
import { createVesselScene } from '../rendering/vesselScene';
import { createVesselPresentation } from '../rendering/vesselPresentation';
import { bindDisplay, dimensionLabel } from '../rendering/vesselBuffers';
import { legacyVesselDisplay } from '../rendering/legacyVesselDisplay';
import './Cylinder.css';
import DimensionOverlay from './DimensionOverlay';
import { getDimensionLayout } from '../utils/dimensionLayout';

export default function Cylinder({
  display, derivedGeometry, diameter, height, thickness, rimRadius = 0,
  strokeColor, technicalFillColor = '#ffffff', technicalStippleColor = '#000000',
  renderMode = 'wireframe', technicalGrainIntensity = 1,
  technicalGrainScale = 0.8, technicalStippleDensity = 4, technicalShadingStrength = 1,
  showFillLine = false, showDimensions = false, onDimensionsChange, fillLine = null,
  roughness, zoom = 1, customProfile = null, sectionKind, preserveDraftView = false,
  opacity = 0.8, solid, lighting
}) {
  const mountRef = useRef(null);
  const overlay = useRef(null);
  const runtimeRef = useRef(null);
  const installed = useRef(null);
  const [failure, setFailure] = useState(null);
  const [degraded, setDegraded] = useState(false);
  const lastFallback = useRef(false);

  // Explicit null is an empty scene, including while the first reply is pending.
  const prepared = display !== undefined;
  const packet = display?.payload;
  const payload = packet?.ok && packet.mode !== 'section' ? packet : null;
  const current = !prepared || (payload && display.freshness === 'current');
  const adapted = useMemo(() => prepared || derivedGeometry === undefined ? null :
    prepareDerivedGeometry(derivedGeometry), [prepared, derivedGeometry]);
  const labels = prepared ? payload?.measurements : adapted ? adapted.measurements : { height, diameter };
  const guides = !!(current && labels && !failure && showDimensions);
  const mode = payload?.mode ?? renderMode;
  // Live Technical colour changes update the existing ink and outline in place.
  const materialColor = mode === 'technical' ? undefined : strokeColor;
  const style = useMemo(() => ({ renderMode: mode, strokeColor: materialColor, technicalGrainIntensity, technicalGrainScale,
    technicalStippleDensity, technicalShadingStrength, opacity }),
  [mode, materialColor, technicalGrainIntensity, technicalGrainScale, technicalStippleDensity,
    technicalShadingStrength, opacity]);

  useLayoutEffect(() => {
    const mount = mountRef.current;
    let runtime;
    try {
      runtime = createVesselScene(mount, (camera, presentation) => {
        const fallback = !!presentation?.solid?.degraded;
        if (fallback !== lastFallback.current) {
          lastFallback.current = fallback;
          setDegraded(fallback);
        }
        if (!presentation?.guides || !presentation.dimensions) return;
        camera.updateMatrixWorld();
        const d = presentation.dimensions;
        overlay.current?.update(getDimensionLayout(camera, d.bounds, d.height, d.diameter,
          d.widestY, mount.clientWidth, mount.clientHeight, d.centerY));
      }, () => {
        installed.current = null;
        setFailure('Unable to draw this view.');
      });
    } catch {
      setFailure('WebGL is unavailable. The profile remains editable.');
      return;
    }
    runtimeRef.current = runtime;
    return () => {
      runtime.dispose();
      runtimeRef.current = installed.current = null;
    };
  }, []);

  // Each committed React layout sees a single accepted packet. Keep renderer,
  // controls and technical passes across replacements of the same style.
  const fillY = fillLine?.y, fillRadius = fillLine?.radius;
  useLayoutEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    const previous = installed.current;
    if (prepared && previous?.style === style && previous.payload === payload) return;
    try {
      const shape = prepared ? (payload && bindDisplay(payload)) :
        legacyVesselDisplay({ adapted, height, diameter, thickness, rimRadius, sectionKind, customProfile,
          renderMode: mode, roughness, fillLine: { y: fillY, radius: fillRadius } });
      if (!shape) {
        runtime.setPresentation(null);
        installed.current = null;
      } else if (prepared && previous?.style === style) {
        previous.presentation.replace(shape);
        previous.payload = payload;
      } else {
        const presentation = createVesselPresentation(runtime, mountRef.current, style, shape);
        runtime.setPresentation(presentation);
        installed.current = { style, presentation, payload };
      }
      setFailure(null);
    } catch {
      runtime.setPresentation(null);
      installed.current = null;
      setFailure('Unable to install this view.');
    }
  }, [prepared, payload, adapted, height, diameter, thickness, rimRadius, sectionKind, customProfile,
    roughness, mode, fillY, fillRadius, style]);

  useLayoutEffect(() => {
    const presentation = installed.current?.presentation;
    if (!presentation) return;
    presentation.guides = guides;
    presentation.solid?.update(solid, lighting);
    presentation.setTechnicalColors(strokeColor || '#363636', technicalFillColor, technicalStippleColor);
    presentation.setFillVisible(!!current && showFillLine);
    runtimeRef.current.setFraming({ ...presentation.frame, ordered: presentation.ordered, zoom, preserveDraftView });
  });

  return (
    <div className="vessel-viewport" data-solid-light={mode === 'surface' ? lighting?.preset : undefined}>
      <div ref={mountRef} className="vessel-canvas" />
      {failure && <p className="preview-stale" role="alert">{failure}</p>}
      {!failure && degraded && mode === 'surface' &&
        <p className="preview-stale" role="status">Ceramic shading unavailable. Showing a basic matte finish.</p>}
      <DimensionOverlay ref={overlay} height={labels?.height ?? 0} diameter={labels?.diameter ?? 0}
        label={prepared ? dimensionLabel(labels?.basis) : ''} visible={guides} />
      <div className="camera-controls" role="group" aria-label="Camera view">
        <button onClick={() => runtimeRef.current?.setView('default')} title="Return to the default viewpoint">Default</button>
        <button onClick={() => runtimeRef.current?.setView('top')} title="Look down into the vessel">Top</button>
        <button onClick={() => runtimeRef.current?.setView('fit')} title="Fit the whole vessel while keeping the viewing angle">Fit</button>
        <button className="dimension-toggle" aria-pressed={showDimensions} onClick={() => onDimensionsChange?.(!showDimensions)}>
          {showDimensions ? 'Hide dimensions' : 'Show dimensions'}
        </button>
      </div>
    </div>
  );
}

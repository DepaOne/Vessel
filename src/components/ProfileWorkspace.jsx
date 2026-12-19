import { exteriorBounds } from '../utils/orderedExternalProfile';
import { getCustomProfileInterior } from '../utils/customProfileCapacity';
import React, { useCallback, useMemo, useState, useRef, useLayoutEffect, useEffect } from 'react';
import ProfileEditor from './ProfileEditor';
import { useGeometryOwnership } from '../hooks/useGeometryOwnership';
import Cylinder from './Cylinder';
import { createEditorModel, sampleEditorProfile } from '../utils/editableProfile';
import { getDiameterForProfileHeight } from '../utils/profileDimensions';
import { getCustomProfileCapacityMl, getCustomProfileFillLine } from '../utils/customProfileCapacity';

const PreviewCylinder = React.memo(Cylinder);

export default function ProfileWorkspace({ geometryDesign, geometrySessionId, customProfile, editableProfile, sectionKind, mirror, lockRight, height, diameter,
  thickness, rimRadius, fillLevel, showFillLine, onApply, onCancel, renderMode = 'wireframe', technicalGrainIntensity = 1, technicalGrainScale = 0.8, technicalStippleDensity = 4, technicalShadingStrength = 1, ...appearance }) {
  const [previewRenderMode, setPreviewRenderMode] = useState(renderMode);
  const [initialModel] = useState(() => createEditorModel(customProfile, editableProfile, height, diameter, mirror, lockRight, sectionKind));
  const [previewModel, setPreviewModel] = useState(initialModel);
  const onChange = useCallback(model => setPreviewModel(model), []);
  const sampled = useMemo(() => sampleEditorProfile(previewModel.anchors, previewModel.sectionKind), [previewModel.anchors, previewModel.sectionKind]);
  const candidate = useMemo(() => {
    const points = sampled;
    if (!points) return null;
    const complete = previewModel.sectionKind === 'complete-exterior';
    const bounds = exteriorBounds(points);
    const previewHeight = complete ? bounds.height : height;
    const previewDiameter = complete ? bounds.diameter : getDiameterForProfileHeight(points, height);
    const construction = getCustomProfileInterior(points, previewHeight, previewDiameter, thickness, rimRadius, previewModel.sectionKind);
    if (previewDiameter <= 0) return null;
    return {
      points, height: previewHeight, sectionKind: previewModel.sectionKind, reason: construction.reason, thickness, rimRadius,
      diameter: previewDiameter,
      capacity: getCustomProfileCapacityMl(points, previewHeight, previewDiameter, thickness, rimRadius, previewModel.sectionKind),
      fillLine: showFillLine ? getCustomProfileFillLine(points, previewHeight, previewDiameter, thickness, fillLevel, rimRadius, previewModel.sectionKind) : null
    };
  }, [sampled, previewModel.sectionKind, height, thickness, rimRadius, fillLevel, showFillLine]);
  const { publish: publishDraft } = useGeometryOwnership('draft');
  // previewModel is already published/coalesced by ProfileEditor (120 ms).
  // Keep this owner lazy until atomic production activation.
  useEffect(() => {
    if (!geometryDesign) return;
    publishDraft({ ...geometryDesign,
      profile: { id: geometryDesign.profile.id, kind: 'bezier', sectionKind: previewModel.sectionKind, editor: previewModel },
      dimensions: { ...geometryDesign.dimensions, height: candidate?.height ?? height,
        diameter: candidate?.diameter ?? diameter, thickness, rimRadius, fillLevel }
    }, { sessionId: geometrySessionId });
  }, [publishDraft, geometryDesign, geometrySessionId, previewModel, candidate, height, diameter, thickness, rimRadius, fillLevel]);
  const lastValidPreview = useRef(null);
  useLayoutEffect(() => { if (candidate) lastValidPreview.current = candidate; }, [candidate]);
  const preview = candidate || lastValidPreview.current;
  const stale = !candidate && !!preview;

  return (
    <div className="profile-workspace">
      <ProfileEditor diagnosticThickness={thickness} initialModel={initialModel} onChange={onChange} onApply={onApply} onCancel={onCancel} preview={(
        <section className="profile-live-preview" aria-label="Live vessel preview">
          <header className="preview-heading">
            <span className="editor-eyebrow">Live 3D preview</span>
            <div className="preview-mode-options" role="group" aria-label="3D preview mode">
              {[['wireframe', 'Wireframe'], ['surface', 'Solid'], ['technical', 'Technical']].map(([mode, label]) => (
                <button key={mode} aria-pressed={previewRenderMode === mode} onClick={() => setPreviewRenderMode(mode)}>
                  {label}
                </button>
              ))}
            </div>
          </header>
          <div className="preview-stage">
            {stale && <p className="preview-stale" role="status">Preview paused — showing the last valid exterior.</p>}
            {preview ? <PreviewCylinder {...appearance} preserveDraftView renderMode={previewRenderMode} technicalGrainIntensity={technicalGrainIntensity} technicalGrainScale={technicalGrainScale} technicalStippleDensity={technicalStippleDensity} technicalShadingStrength={technicalShadingStrength} height={preview.height} sectionKind={preview.sectionKind} diameter={preview.diameter} thickness={preview.thickness}
              rimRadius={preview.rimRadius} customProfile={preview.points} showFillLine={showFillLine} fillLine={preview.fillLine} />
              : <p className="preview-empty">Your vessel will appear here when the profile has width and height.</p>}
          </div>
          <footer className="preview-readout">
            {preview ? <><span>{stale ? 'Last valid preview: ' : ''}{preview.height.toFixed(1)} mm high × {preview.diameter.toFixed(1)} mm wide</span>
              <span>{stale ? 'Measurements unavailable while the draft is invalid.' : preview.capacity === null ? `Exterior only — no validated material thickness or capacity. ${preview.reason}` : `${(preview.capacity * fillLevel / 100).toFixed(1)} mL at ${fillLevel}% fill`}</span></> : <span>Waiting for a valid profile</span>}
            <span>Drag to orbit · Scroll to zoom · Fit to recentre</span>
          </footer>
        </section>
      )} />
    </div>
  );
}

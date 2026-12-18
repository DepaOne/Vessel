import React, { useCallback, useMemo, useState } from 'react';
import ProfileEditor from './ProfileEditor';
import Cylinder from './Cylinder';
import { createEditorModel, sampleEditorProfile } from '../utils/editableProfile';
import { getDiameterForProfileHeight } from '../utils/profileDimensions';
import { getCustomProfileCapacityMl, getCustomProfileFillLine } from '../utils/customProfileCapacity';

export default function ProfileWorkspace({ customProfile, editableProfile, mirror, lockRight, height, diameter,
  thickness, rimRadius, fillLevel, showFillLine, onApply, onCancel, renderMode = 'wireframe', technicalGrainIntensity = 1, technicalGrainScale = 0.8, technicalStippleDensity = 4, technicalShadingStrength = 1, ...appearance }) {
  const [previewRenderMode, setPreviewRenderMode] = useState(renderMode);
  const [initialModel] = useState(() => createEditorModel(customProfile, editableProfile, height, diameter, mirror, lockRight));
  const [previewModel, setPreviewModel] = useState(initialModel);
  const onChange = useCallback(model => setPreviewModel(model), []);
  const preview = useMemo(() => {
    const points = sampleEditorProfile(previewModel.anchors);
    if (!points) return null;
    const previewDiameter = getDiameterForProfileHeight(points, height);
    if (previewDiameter <= 0) return null;
    return {
      points,
      diameter: previewDiameter,
      capacity: getCustomProfileCapacityMl(points, height, previewDiameter, thickness, rimRadius),
      fillLine: showFillLine ? getCustomProfileFillLine(points, height, previewDiameter, thickness, fillLevel, rimRadius) : null
    };
  }, [previewModel, height, thickness, rimRadius, fillLevel, showFillLine]);

  return (
    <div className="profile-workspace">
      <ProfileEditor initialModel={initialModel} onChange={onChange} onApply={onApply} onCancel={onCancel} preview={(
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
          {preview ? <Cylinder {...appearance} renderMode={previewRenderMode} technicalGrainIntensity={technicalGrainIntensity} technicalGrainScale={technicalGrainScale} technicalStippleDensity={technicalStippleDensity} technicalShadingStrength={technicalShadingStrength} height={height} diameter={preview.diameter} thickness={thickness}
            rimRadius={rimRadius} customProfile={preview.points} showFillLine={showFillLine} fillLine={preview.fillLine} />
            : <p className="preview-empty">Your vessel will appear here when the profile has width and height.</p>}
        </div>
        <footer className="preview-readout">
          {preview ? <><span>{height.toFixed(1)} mm high × {preview.diameter.toFixed(1)} mm wide</span>
            <span>{(preview.capacity * fillLevel / 100).toFixed(1)} mL at {fillLevel}% fill</span></> : <span>Waiting for a valid profile</span>}
          <span>Drag to orbit · Scroll to zoom · Fit to recentre</span>
        </footer>
      </section>
      )} />
    </div>
  );
}

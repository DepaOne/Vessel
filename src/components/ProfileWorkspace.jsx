import React, { useCallback, useState, useRef, useLayoutEffect } from 'react';
import ProfileEditor from './ProfileEditor';
import Cylinder from './Cylinder';
import { createEditorModel } from '../utils/editableProfile';
import { identifyEditor } from '../utils/wareDocument';
import { exteriorBounds } from '../utils/orderedExternalProfile';
import { getDiameterForProfileHeight } from '../utils/profileDimensions';

const PreviewCylinder = React.memo(Cylinder);
const modes = [['wireframe', 'Wireframe'], ['surface', 'Solid'], ['technical', 'Technical']];
const explain = reason => reason?.replace(/[-_]/g, ' ');

function PreviewReadout({ snapshot, fillLevel }) {
  const { preview, display, displayError, pending, error } = snapshot;
  if (preview?.freshness === 'retained') return <span>Measurements unavailable while the draft is invalid.</span>;
  if (error && (snapshot.design.dimensionLocks || snapshot.lockedWorkingMl != null)) return (
    <span role="alert">This shape cannot keep the locked measurements. Adjust the drawing or cancel to change the locks.</span>
  );
  if (error) return <span role="alert">Unable to verify this profile ({explain(error)}). Adjust the drawing or cancel.</span>;
  if (pending || !preview?.measurements) return <span>Checking profile…</span>;
  if (displayError) return <span role="alert">Preview unavailable ({explain(displayError)}). The drawing is preserved.</span>;
  if (display?.freshness !== 'current' || display.measurements !== preview.measurements) return <span>Preparing preview…</span>;
  const m = preview.measurements, size = display.payload.measurements;
  const historical = !display.payload.ordered && snapshot.draft.profile.kind !== 'default';
  const working = m.capacity.workingMl ?? m.generated?.historicalWorkingMl;
  return <>
    <span>{size ? <>{size.basis === 'nominal' ? 'Nominal ' : !display.payload.closed ? 'Exterior ' : ''}
      {size.height.toFixed(1)} mm high × {size.diameter.toFixed(1)} mm wide</> : 'Physical dimensions unavailable'}</span>
    <span>{!display.payload.closed ? `Exterior only · ${explain(m.material.reason)}` :
      Number.isFinite(working) ? `${historical ? 'Historical estimate · ' : ''}${working.toFixed(1)} mL at ${fillLevel}% fill` :
      `Capacity unavailable · ${explain(m.capacity.reason || m.capacity.workingReason)}`}</span>
  </>;
}

export default function ProfileWorkspace({ host, snapshot, transaction, geometryDesign, customProfile, editableProfile, gridSeed,
  sectionKind, mirror, lockRight, height, diameter, thickness, fillLevel, onRenderModeChange, ...appearance }) {
  const { renderMode: mode = 'wireframe', roughness = 0 } = appearance;
  const initialMode = useRef(mode);
  const [initialModel] = useState(() => identifyEditor(
    createEditorModel(customProfile, editableProfile, height, diameter, mirror, lockRight, sectionKind)));
  const previous = useRef(initialModel);
  const adjacency = useRef(new WeakMap());
  const [replaceHistorical, setReplaceHistorical] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const locked = snapshot.lockedWorkingMl != null || !!geometryDesign.dimensionLocks;
  const { display, preview } = snapshot;
  const ready = !snapshot.pending && preview?.freshness === 'current' &&
    (snapshot.displayError || (display?.freshness === 'current' && preview.measurements === display.measurements));
  const retained = display?.freshness === 'retained';

  useLayoutEffect(() => { host.setPresentation({ mode, roughness }); }, [host, mode, roughness]);

  const onChange = useCallback((model, points, sourceChanged) => {
    setConfirm(false);
    setReplaceHistorical(!!(sourceChanged && !geometryDesign.profile.sectionKind &&
      geometryDesign.profile.kind !== 'default'));
    // A fitted drawing is a view of the source. On a no-op or full local
    // undo keep the exact original coordinates, IDs, dual sources and size.
    let { profile, dimensions } = geometryDesign;
    if (sourceChanged) {
      const segments = adjacency.current.get(model.anchors) || [...initialModel.segments, ...previous.current.segments];
      const editor = identifyEditor(model, { segments });
      // Keep the authored origin when the entire drawing sits above or below
      // the baseline. Material construction still uses its own standing plane.
      if (model.sectionKind && points) {
        if (height !== model.anchors[0].y + points[0].y) editor.datum = height;
        else delete editor.datum;
      }
      adjacency.current.set(model.anchors, editor.segments);
      previous.current = editor;
      profile = { kind: 'bezier', editor, ...(model.sectionKind && { sectionKind: model.sectionKind }) };
      if (points) {
        const size = model.sectionKind ? exteriorBounds(points) :
          { height: dimensions.height, diameter: getDiameterForProfileHeight(points, dimensions.height) };
        dimensions = { ...dimensions, height: size.height, diameter: size.diameter };
      }
    } else if (profile.editor && (model.mirror !== initialModel.mirror || model.lockRight !== initialModel.lockRight)) {
      profile = { ...profile, editor: { ...profile.editor, mirror: model.mirror, lockRight: model.lockRight } };
    }
    transaction.change({ ...geometryDesign, profile, dimensions,
      preferences: { ...geometryDesign.preferences,
        ...(model.mirror !== initialModel.mirror && { mirror: model.mirror }),
        ...(model.lockRight !== initialModel.lockRight && { lockRight: model.lockRight }) }
    }, { recordHistory: false });
  }, [transaction, geometryDesign, initialModel, height]);

  function cancel() {
    // Studio owns the live mode. Only Cancel rolls back that view preference.
    if (transaction.cancel()) onRenderModeChange(initialMode.current);
  }

  function apply(path, model) {
    if ((locked || replaceHistorical) && !confirm) {
      setConfirm(true);
      if (locked && !ready) transaction.apply();
      return;
    }
    if (locked && !ready) return;
    transaction.apply(locked ? preview : undefined, model?.construction);
  }

  return (
    <div className="profile-workspace">
      <ProfileEditor diagnosticThickness={thickness} initialModel={initialModel}
        datum={height} initialConstruction={geometryDesign.preferences?.construction} gridSeed={gridSeed}
        onChange={onChange} onFlush={transaction.flush} onApply={apply} onCancel={cancel}
        applyDisabled={snapshot.confirming || (confirm && locked && !ready)}
        applyLabel={!confirm ? 'Apply profile' : locked ? 'Confirm resized profile' : 'Confirm profile replacement'}
        preview={(
        <section className="profile-live-preview" aria-label="Live vessel preview">
          <header className="preview-heading">
            <span className="editor-eyebrow">Live 3D preview</span>
            <div className="preview-mode-options" role="group" aria-label="3D preview mode">
              {modes.map(([value, label]) => (
                <button key={value} aria-pressed={mode === value} onClick={() => onRenderModeChange(value)}>{label}</button>
              ))}
            </div>
          </header>
          <div className="preview-stage" data-validation-ms={display?.validationMs}
            data-revision={display?.freshness === 'current' ? display.ticket.requestId : ''}
            data-quality={display?.spec.quality}>
            {retained && <p className="preview-stale" role="status">Preview paused — showing the last valid exterior.</p>}
            {confirm && <p className="preview-stale" role="status">
              {replaceHistorical && <>
                Applying replaces the historical profile{geometryDesign.profile.conflict ? ' and its conflicting samples' : ''} with this edited curve.
                {snapshot.draft.profile.sectionKind && ' Ware will treat it as a complete exterior. Dimensions and capacity may change.'}
                {' '}Cancel to keep the original.
              </>}
              {locked && (ready ? <>
                Resize to {preview.measurements.material.height.toFixed(2)} × {preview.measurements.material.diameter.toFixed(2)} mm
                {snapshot.lockedWorkingMl != null && ` to keep ${snapshot.lockedWorkingMl.toFixed(2)} mL`}?
              </> : snapshot.error ? 'No verified resize is available.' : 'Checking the locked measurements…')}
            </p>}
            <PreviewCylinder {...appearance} preserveDraftView display={display} />
          </div>
          <footer className="preview-readout">
            <PreviewReadout snapshot={snapshot} fillLevel={fillLevel} />
            <span>Drag to orbit · Scroll to zoom · Fit to recentre</span>
          </footer>
        </section>
      )} />
    </div>
  );
}

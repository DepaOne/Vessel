import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import './styles/theme.css';
import './App.css';
import SliderWithInput from './components/SliderWithInput';
import WareNumberField from './components/WareNumberField';
import SolidControls, { defaultLighting } from './components/SolidControls';
import { defaultSolidAppearance, defaultSolidOverrides, getSolidAppearance, getSolidPiece,
  splitSolidPiece } from './domain/solidAppearance';
import { unitsPerPixelByParameter } from './components/numberScrubbing';
import ContainerSVG from './components/ContainerSVG';
import Cylinder from './components/Cylinder';
import SVGImporter from './components/SVGImporter';
import ProfileWorkspace from './components/ProfileWorkspace';
import ProjectFiles from './components/ProjectFiles';
import { createEditHost } from './execution/editHost';
import { createWorkerTransport } from './execution/workerTransport';
import { getDesignProfilePoints } from './domain/designProfile';
import { createConstruction } from './domain/profileConstruction';
import { roundnessPercent } from './domain/rimRoundness';
import { canUndoDesign, canRedoDesign } from './domain/designHistory';
import { updateDocument, validateDocument, versionDocument } from './utils/wareDocument';
import { exteriorBounds, validateExterior } from './utils/orderedExternalProfile';
import { getDiameterForProfileHeight } from './utils/profileDimensions';

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight });
function newProject() {
  // Existing startup vessel. Stored dimensions are inputs, never a resize on Open.
  const height = 105.11, diameter = 118.57;
  return updateDocument(null, {
    height, diameter, thickness: 1, volume: 1000, fillLevel: 90, rimRoundness: 0,
    construction: { ...createConstruction(), width: diameter, height }, solid: defaultSolidAppearance,
    activeView: '3D', zoom: 1, renderMode: 'wireframe', showFillLine: false, showDimensions: false,
    viewport: windowSize(), opacity: 0.8, metalness: 0.1, materialRoughness: 0.8, flatShading: false,
    mirror: true, lockRight: true, preserveProfileProportions: true,
    strokeColor: '#363636', pathStrokeColor: '#363636'
  });
}

const messages = {
  'rim-radius-cap-limit': 'The rim edges cannot meet at this setting. Reduce roundness or change the termination.',
  'rim-radius-wall-limit': 'There is too little wall for this combination of roundness and termination.',
  'rim-radius-collision': 'Rounding would intersect the wall. Reduce roundness or change the termination.',
  'rim-radius-unsupported': 'This section cannot support a rounded rim. Set roundness to zero.',
  'capacity-unavailable': 'Capacity unavailable. Check the profile and rim.',
  'material-unavailable': 'Overall dimensions need a supported material section.',
  'capacity-branch-changed': 'This shape cannot meet that Volume. Try a smaller change or adjust the profile.',
  'support-boundary': 'That size exceeds the available wall. Try a closer value.',
  'unsupported-combination': 'This shape cannot keep the current Volume. Try a different size or unlock Volume.',
  'lock-mismatch': 'The saved lock differs from the measured size. Unlock it and check the profile.',
  'precision-limit': 'Ware could not verify that size. Try a closer value.',
  'incompatible-constraints': 'These dimensions and locks conflict. Change a value or release a lock.',
  'initialization-failed': 'Geometry could not start. Reload Ware to retry.',
  'invalid-reply': 'The calculation could not be verified. The previous design is preserved.',
  'worker-error': 'The geometry worker stopped. Retry the edit.',
  'evaluation-limit': 'Sizing reached its calculation limit. Try a closer value.'
};
const explain = reason => reason && (messages[reason] || 'Edit unavailable · ' + reason.replaceAll('-', ' '));
const mm = number => Number(number.toFixed(5));

function ColorPicker({ id, label, value, onChange }) {
  return (
    <div className="control-group">
      <label htmlFor={id}>{label}</label>
      <div className="color-picker-wrapper">
        <input type="color" id={id} value={value} onChange={event => onChange(event.target.value)} />
        <span className="color-value">{value}</span>
      </div>
    </div>
  );
}

function App({ createTransport = createWorkerTransport }) {
  const [state, setState] = useState(null);
  useLayoutEffect(() => {
    const host = createEditHost({ document: newProject(), createTransport,
      presentation: { mode: 'wireframe' }, onChange: snapshot => setState({ host, snapshot }) });
    host.measure();
    return () => host.dispose();
  }, [createTransport]);
  return state && <Studio {...state} />;
}

function Studio({ host, snapshot }) {
  const { design, display, session: sessionId, lockedWorkingMl } = snapshot;
  const { profile, dimensions, preferences, dimensionLocks } = design;
  const { sectionKind } = profile;
  const { mirror, lockRight, preserveProfileProportions } = preferences;
  const customProfile = useMemo(() => getDesignProfilePoints(profile), [profile]);
  const editableProfile = profile.kind === 'bezier' ? profile.editor : null;
  const ordered = sectionKind === 'complete-exterior';
  const historical = !!customProfile && !ordered;
  const isEditing = !!snapshot.draft;
  const editorRef = useRef(null);
  // A file with no saved grid gets a reference at first editor entry. Keep
  // that reference for this document, including a Cancel or full local undo.
  const gridSeed = useRef(null);
  const gesture = useRef(null);
  const [notice, setNotice] = useState('');
  const [activeView, setActiveView] = useState('3D');
  const [strokeColor, setStrokeColor] = useState('#363636');
  const [pathStrokeColor, setPathStrokeColor] = useState('#363636');
  const [fillColor, setFillColor] = useState('#ffffff');
  const [matchStroke, setMatchStroke] = useState(false);
  const [technicalStippleColor, setTechnicalStippleColor] = useState('#000000');
  const technicalFillColor = matchStroke ? strokeColor : fillColor;
  const [zoom, setZoom] = useState(1);
  const [viewport, setViewport] = useState(windowSize);
  const [renderMode, setRenderMode] = useState('wireframe');
  const [technicalGrainIntensity, setTechnicalGrainIntensity] = useState(1);
  const [technicalGrainScale, setTechnicalGrainScale] = useState(0.8);
  const [technicalStippleDensity, setTechnicalStippleDensity] = useState(4);
  const [technicalShadingStrength, setTechnicalShadingStrength] = useState(1);
  const [showDimensions, setShowDimensions] = useState(false);
  const [showFillLine, setShowFillLine] = useState(false);
  const [roughness, setRoughness] = useState(0);
  const [opacity, setOpacity] = useState(0.8);
  const [lighting, setLighting] = useState(defaultLighting);
  const [solidPreview, setSolidPreview] = useState(null);
  const savedSolid = getSolidAppearance(design, host.document().workspace.theme.strokeColor);
  const { solidOverrides = defaultSolidOverrides } = snapshot;
  const solid = solidPreview ?? getSolidPiece(savedSolid, solidOverrides);
  const showingSolid = activeView === '3D' && renderMode === 'surface';
  // The shared roughness treatment displaces lathe vertices. Solid always
  // shows the original surface, including when opened from Section.
  const displayRoughness = (showingSolid || (isEditing && renderMode === 'surface')) ? 0 : roughness;
  const current = () => host.getSnapshot().session === sessionId;
  // A numerical field owns its raw input. Keep the last verified compensation visible
  // between samples, without feeding it back into the solver or history.
  const feedback = isEditing ? null : snapshot.rangeFeedback;
  const m = feedback?.measurements ?? snapshot.measurements;
  const shown = feedback?.patch.dimensions ?? dimensions;
  const { thickness, fillLevel, rimMode = 'normal', rimAngle = 0 } = shown;
  const rimRoundness = roundnessPercent(shown, m);
  const rimRadius = m?.rim.radiusMm ?? shown.rimRadius ?? 0;
  const height = m?.material.height ?? m?.exterior.height ?? shown.height;
  const diameter = m?.material.diameter ?? m?.exterior.diameter ?? shown.diameter;
  const calculatedCapacity = m?.capacity.brimMl ?? m?.generated?.historicalBrimMl ?? null;
  const achieved = m?.capacity.workingMl ?? m?.generated?.historicalWorkingMl ?? null;
  const fillLine = showFillLine && display?.freshness === 'current' ? display.payload.fillLine : null;
  const volume = historical ? shown.volume : achieved;
  const locked = lockedWorkingMl !== null;
  const conflict = snapshot.error === 'incompatible-constraints';
  const geometryError = notice ||
    (conflict && dimensionLocks?.height && dimensionLocks?.diameter && 'Unlock Height or Diameter to change Volume.') ||
    (conflict && ordered && preserveProfileProportions && 'The locks conflict. Turn off Preserve profile proportions or release a lock.') ||
    (conflict && locked && 'The locks conflict. Unlock Volume or a dimension to resize.') ||
    explain(snapshot.error);
  const waiting = snapshot.pending || snapshot.displayPending;
  const busy = snapshot.confirming;
  const appearance = { strokeColor, technicalFillColor, technicalStippleColor, zoom, renderMode, technicalGrainIntensity, technicalGrainScale,
    technicalStippleDensity, technicalShadingStrength, showFillLine, showDimensions,
    onDimensionsChange: setShowDimensions, roughness: displayRoughness, opacity, solid, lighting };

  useLayoutEffect(() => {
    if (!isEditing) host.setPresentation({ mode: activeView === '2D' ? 'section' : renderMode, roughness: displayRoughness });
  }, [host, activeView, renderMode, displayRoughness, isEditing]);

  function commitSolid(next, scene) {
    if (!current() || isEditing) return;
    setSolidPreview(null);
    if (!next) return;
    const { solid: material, overrides } = splitSolidPiece(next, savedSolid);
    if (material || Object.keys(overrides).some(key => overrides[key] !== solidOverrides[key])) {
      finishParameterTransaction();
      if (!host.setSolidAppearance(material, overrides)) {
        setNotice('Finish the pending edit first.');
        return;
      }
      setNotice('');
    }
    // Reapply the scene even when the piece already matches the preset.
    if (scene) setLighting(scene);
  }

  function getProject() {
    const live = host.getSnapshot();
    if (!current() || live.draft || live.confirming || gesture.current) throw new Error('Finish editing before saving.');
    const project = host.document();
    const active = live.design;
    const material = { ...active.material, opacity };
    const view = { activeView, zoom, renderMode, showFillLine, showDimensions, viewport };
    const designs = { ...project.designs, [active.id]: { ...active, material } };
    // Earlier files use the stroke as an implicit finish. Preserve that
    // appearance in the save copy before replacing the shared stroke.
    const original = project.workspace.theme.strokeColor;
    if (strokeColor !== original) {
      for (const piece of Object.values(designs)) {
        if (piece.material.solid) continue;
        const solid = getSolidAppearance(piece, original);
        designs[piece.id] = { ...piece, material: { ...piece.material, solid } };
      }
    }
    return validateDocument(versionDocument({ ...project, designs,
      workspace: { ...project.workspace, view, theme: { strokeColor, pathStrokeColor } } }));
  }

  function loadProject(patch) {
    if (!current() || !host.beginOpen().complete(patch.document)) return false;
    editorRef.current = gesture.current = null;
    gridSeed.current = null;
    setNotice('');
    setActiveView(patch.activeView);
    setZoom(patch.zoom);
    setRenderMode(patch.renderMode);
    setShowFillLine(patch.showFillLine);
    setShowDimensions(patch.showDimensions);
    setViewport(windowSize());
    setOpacity(patch.opacity);
    setSolidPreview(null);
    setLighting(defaultLighting);
    setStrokeColor(patch.strokeColor);
    setPathStrokeColor(patch.pathStrokeColor);
    setFillColor('#ffffff');
    setMatchStroke(false);
    setTechnicalStippleColor('#000000');
    const mode = patch.activeView === '2D' ? 'section' : patch.renderMode;
    host.setPresentation({ mode, roughness: mode === 'surface' ? 0 : roughness });
    host.measure();
    return true;
  }

  function beginParameterTransaction(parameter, pointer) {
    if (!current() || isEditing || gesture.current) return false;
    const controls = host.beginGesture(parameter, pointer);
    if (!controls) {
      setNotice('Finish the pending edit first.');
      return false;
    }
    setNotice('');
    gesture.current = { parameter, controls };
    return true;
  }
  function finishParameterTransaction(commit = true) {
    if (!current()) return;
    const previous = gesture.current;
    gesture.current = null;
    if (commit) previous?.controls.end();
    else previous?.controls.cancel();
  }
  function edit(parameter, value) {
    if (!current() || isEditing) return;
    setNotice('');
    if (gesture.current?.parameter === parameter) gesture.current.controls.input(value);
    else {
      finishParameterTransaction();
      if (!host.edit(parameter, value)) setNotice('Finish the pending edit first.');
    }
  }
  function field(parameter) {
    return {
      unitsPerPixel: unitsPerPixelByParameter[parameter],
      confirming: busy,
      onChange: next => edit(parameter, next),
      onInvalid: label => setNotice('Enter a number for ' + label + '.'),
      onInteractionStart: pointer => beginParameterTransaction(parameter, pointer),
      onInteractionEnd: finishParameterTransaction
    };
  }
  function axisField(axis, name) {
    const held = dimensionLocks?.[axis] != null;
    return { ...field(axis), disabled: held || (ordered && !m?.material.available),
      lock: !historical && { name, held, disabled: snapshot.pending || (!held && !m?.material.available),
        toggle: () => edit('lock' + name, !held) } };
  }
  const updateProfileProportionLock = value => edit('preserveProfileProportions', value);
  const undoDesign = () => { if (current()) { setNotice(''); finishParameterTransaction(); host.undo(); } };
  const redoDesign = () => { if (current()) { setNotice(''); finishParameterTransaction(); host.redo(); } };
  function beginProfileTransaction() {
    if (!current()) return;
    finishParameterTransaction();
    setNotice('');
    editorRef.current = host.beginDraft();
  }
  function replaceProfile(next, size) {
    if (!current() || isEditing || gesture.current) return false;
    const reader = host.beginImport();
    if (!reader) {
      setNotice(dimensionLocks ? 'Unlock the dimensions before replacing the profile.' :
        locked ? 'Unlock Volume before replacing the profile.' : 'Finish the pending edit first.');
      return false;
    }
    setNotice('');
    return reader.complete(next, size);
  }
  const resetToDefaultProfile = () => replaceProfile({ kind: 'default' });
  function handleProfileImported(points, metadata = {}) {
    const complete = metadata.sectionKind === 'complete-exterior';
    if (complete && !validateExterior(points).valid) throw new Error('Invalid external profile.');
    const bounds = complete && exteriorBounds(points);
    const h = dimensions.height;
    const d = complete ? h * bounds.diameter / bounds.height : getDiameterForProfileHeight(points, h);
    return replaceProfile({ kind: 'sampled', points, ...(complete && { sectionKind: metadata.sectionKind }) },
      { height: h, diameter: d });
  }

  useEffect(() => {
    document.documentElement.style.setProperty('--svg-stroke-color', strokeColor);
  }, [strokeColor]);

  useEffect(() => {
    const handleKeyDown = e => {
      if (isEditing || host.getSnapshot().session !== sessionId) return;
      const target = e.target;
      if (target?.isContentEditable || target?.tagName === 'TEXTAREA' ||
          (target?.tagName === 'INPUT' && target.type !== 'range' &&
           !target.matches('[name="solidFinish"], [name="solidLighting"], #ground-shadows'))) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        gesture.current = null;
        if (e.shiftKey) host.redo(); else host.undo();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        gesture.current = null;
        host.redo();
      } else if (e.key === '+' || e.key === '=') setZoom(z => Math.min(z + 0.1, 5));
      else if (e.key === '-') setZoom(z => Math.max(z - 0.1, 0.1));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [host, isEditing, sessionId]);

  useEffect(() => {
    if (activeView !== '2D') return undefined;

    const visualization = document.querySelector('.visualization-container');
    if (!visualization) return undefined;

    const handleWheel = (event) => {
      if (isEditing || event.target.closest?.('.controls, input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      const zoomFactor = Math.exp(-event.deltaY * 0.0015);
      setZoom(currentZoom => Math.max(0.5, Math.min(5, currentZoom * zoomFactor)));
    };

    visualization.addEventListener('wheel', handleWheel, { passive: false });
    return () => visualization.removeEventListener('wheel', handleWheel);
  }, [activeView, isEditing]);

  useEffect(() => {
    const handleResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const sharpPreview = m?.contourBounds && m.material.reason?.startsWith('rim-radius-');
  const status = snapshot.displayError ? 'Display unavailable · ' + snapshot.displayError.replaceAll('-', ' ') :
    waiting ? (snapshot.pending ? 'Calculating…' : 'Preparing view…') :
    sharpPreview ? 'Sharp rim preview · ' + explain(m.material.reason) :
    ordered && m && !m.material.available ? (m.contourBounds ?
      'Closed or multi-region section · physical sizing and capacity unavailable.' :
      'Exterior only · ' + (messages[m.material.reason] || m.material.reason.replaceAll('-', ' '))) :
    ordered && m?.diagnostics.annular ? 'Annular cavity · capacity unavailable.' : null;

  return (
    <div className="App">
      {isEditing && (
        <ProfileWorkspace key={sessionId} host={host} snapshot={snapshot} transaction={editorRef.current} gridSeed={gridSeed}
          geometryDesign={design} geometrySessionId={sessionId} customProfile={customProfile}
          sectionKind={sectionKind} editableProfile={editableProfile} mirror={mirror} lockRight={lockRight}
          height={dimensions.height} diameter={dimensions.diameter}
          thickness={thickness} rimRadius={rimRadius} fillLevel={fillLevel}
          onRenderModeChange={setRenderMode} {...appearance} />
      )}
      <div className="container" hidden={isEditing} style={isEditing ? { display: 'none' } : undefined}>
        <div className="visualization-container" aria-busy={waiting}
          data-validation-ms={display?.validationMs}
          data-revision={display?.freshness === 'current' ? display.ticket.requestId : ''}
          data-quality={display?.spec.quality}>
          {status && <p className="geometry-notice" role="status">{status}</p>}
          {isEditing ? null : activeView === '2D' ? (
            <div className="svg-container">
              <div className="camera-controls svg-camera-controls" role="group" aria-label="2D view controls">
                <button
                  className="dimension-toggle"
                  aria-pressed={showDimensions}
                  onClick={() => setShowDimensions(current => !current)}
                >
                  {showDimensions ? 'Hide dimensions' : 'Show dimensions'}
                </button>
              </div>
              <ContainerSVG display={display}
                height={height}
                diameter={diameter}
                strokeWidth={thickness}
                strokeColor={strokeColor}
                rimRadius={rimRadius}
                customProfile={customProfile} sectionKind={sectionKind}
                fillLine={fillLine}
                showFillLine={showFillLine}
                zoom={zoom}
                viewportWidth={viewport.width}
                viewportHeight={viewport.height}
                showDimensions={showDimensions}
              />
            </div>
          ) : (
            <div className="three-d-container">
              <Cylinder {...appearance} display={display}
                diameter={diameter}
                height={height}
                thickness={thickness}
                rimRadius={rimRadius}
                fillLine={fillLine}
                customProfile={customProfile} sectionKind={sectionKind}
              />
            </div>
          )}
        </div>
        <div className="controls">
          <h1 className="app-header">WARE</h1>
          <div className="inspector-view">
            <div className="control-group">
              <label>View</label>
              <div className="view-options" role="radiogroup" aria-label="View">
                <label><input type="radio" name="view" checked={activeView === '2D'} onChange={() => setActiveView('2D')} /> 2D</label>
                <label><input type="radio" name="view" checked={activeView === '3D'} onChange={() => setActiveView('3D')} /> 3D</label>
              </div>
              {geometryError && <p className="control-note" role="alert">{geometryError}</p>}
            </div>
          </div>
          {/* Discard local numeric text, native input undo and SVG state only on Open. */}
          <div className="inspector-content" key={sessionId}>
            <section className="inspector-section" aria-labelledby="section-profile">
              <h2 id="section-profile">Profile</h2>
              <button className="edit-profile-button" disabled={busy} onClick={beginProfileTransaction}>Edit profile</button>
              {customProfile && !editableProfile && <p className="control-note">Imported outlines reopen as editable points.</p>}
              <SVGImporter onProfileImported={handleProfileImported} acceptedProfile={profile}
                importing={snapshot.confirming} importFailure={snapshot.error}
                revision={snapshot.publicationRevision} editing={isEditing} />
              {customProfile && (
                <div>
                  <button disabled={busy} onClick={resetToDefaultProfile}>
                    Reset to Default Shape
                  </button>
                  <div className="control-note">
                    Custom profile active: {customProfile.length} points
                  </div>
                </div>
              )}
            </section>
            <section className="inspector-section" aria-labelledby="section-dimensions">
              <h2 id="section-dimensions">Dimensions</h2>
              <WareNumberField {...axisField('height', 'Height')} id="height" label="Overall height" unit="mm"
                min={10} max={1000} value={mm(height)} />
              <WareNumberField {...axisField('diameter', 'Diameter')} id="diameter" label="Overall diameter" unit="mm"
                min={10} max={1000} value={mm(diameter)} />
              {customProfile !== null && (
                <div className="control-group">
                  <label>
                    <input
                      type="checkbox"
                      checked={preserveProfileProportions}
                      onChange={event => updateProfileProportionLock(event.target.checked)}
                    />
                    Preserve profile proportions
                  </label>
                </div>
              )}
              <WareNumberField {...field('wallThickness')} id="thickness" label="Thickness" unit="mm"
                min={0.1} max={10} step={0.1} value={thickness} resetValue={1} />
              {(ordered || profile.kind === 'default') && <>
                <div className="control-group">
                  <label htmlFor="rim-mode">Rim termination</label>
                  <select id="rim-mode" value={rimMode} onChange={event => edit('rimMode', event.target.value)}>
                    <option value="normal">Normal</option>
                    <option value="horizontal">Horizontal</option>
                    <option value="custom">Custom angle</option>
                  </select>
                </div>
                {rimMode === 'custom' && <WareNumberField {...field('rimAngle')} id="rim-angle"
                  label="Termination angle" unit="°" min={-70} max={70} value={rimAngle} resetValue={0} />}
              </>}
              <WareNumberField {...field('rimRoundness')} id="rimRoundness"
                label="Rim roundness" unit="%" min={0} max={100} step={1}
                value={rimRoundness} scrubMin={snapshot.rimRoundnessMinimum} scrubMax={snapshot.rimRoundnessLimit} resetValue={0}
                rejectOutOfRange onInvalid={() => setNotice('Enter a rim roundness from 0 to 100%.')} />
              {shown.rimRadius > 0 && m && <p className="control-note">
                {rimRoundness == null
                  ? 'Saved ' + shown.rimRadius + ' mm rim has no equivalent percentage. Enter 0–100% to replace it.'
                  : 'Original rim position retained. Editing the rim or wall applies percentage rounding.'}
              </p>}
              {snapshot.rimRoundnessLimit != null && snapshot.rimRoundnessLimit < 100 &&
                <p className="control-note">This section allows up to {snapshot.rimRoundnessLimit}% roundness.</p>}
              {snapshot.rimRoundnessMinimum > 0 &&
                <p className="control-note">This cut needs at least {snapshot.rimRoundnessMinimum}% roundness.</p>}
              {ordered && !m?.material.available && <p className="control-note">
                {sharpPreview ? 'Roundness unavailable. Showing the sharp rim.' : 'Exterior measurements only'}
              </p>}
            </section>
            <section className="inspector-section" aria-labelledby="section-capacity">
              <h2 id="section-capacity">Capacity</h2>
              <WareNumberField {...field('targetUsableVolume')} id="volume" label="Volume" unit="mL"
                min={1} max={10000} value={volume === null ? null : mm(volume)}
                disabled={volume === null} />
              {!historical && (
                <div className="control-group">
                  <label><input type="checkbox" checked={locked} disabled={!locked && !(achieved > 0)}
                    onChange={event => edit('lockVolume', event.target.checked)} /> Lock Volume</label>
                </div>
              )}
              <WareNumberField {...field('fillPercentage')} id="fillLevel" label="Fill level" unit="%"
                min={1} max={100} value={fillLevel} resetValue={90} />
              <div className="control-group">
                <label>
                  <input
                    type="checkbox"
                    disabled={ordered}
                    checked={!ordered && showFillLine}
                    onChange={event => setShowFillLine(event.target.checked)}
                  />
                  Show fill line
                </label>
              </div>
              <div className="capacity-readout">
                {historical && <>Historical profile · nominal dimensions<br />Volume control sets the saved target.<br /></>}
                {calculatedCapacity === null ? <>Capacity unavailable{m?.capacity.reason &&
                  ' · ' + m.capacity.reason.replaceAll('-', ' ')}</> :
                  <>{ordered ? 'Geometric brim' : 'Calculated capacity'}: {calculatedCapacity.toFixed(1)} mL
                    <br />At {fillLevel}% fill: {achieved.toFixed(1)} mL</>}
                {locked && <><br />Locked Volume · {mm(lockedWorkingMl)} mL</>}
                {m?.spill.available && <><br />Spill height · {mm(m.spill.z)} mm
                  <br />Opening at spill · Ø {mm(2 * m.opening.radius)} mm</>}
                {m?.terminal.available && m.terminal.z !== null && <><br />Terminal · {mm(m.terminal.z)} mm</>}
              </div>
            </section>
            <section className="inspector-section" aria-labelledby="section-appearance">
              <h2 id="section-appearance">Appearance</h2>
              {activeView === '3D' && (<>
                <div className="control-group">
                  <label>Render mode</label>
                  <div className="render-mode-options">
                    <label>
                      <input type="radio" name="renderMode" checked={renderMode === 'surface'} onChange={() => setRenderMode('surface')} />Solid
                    </label>
                    <label>
                      <input type="radio" name="renderMode" checked={renderMode === 'wireframe'} onChange={() => setRenderMode('wireframe')} />Wireframe
                    </label>
                    <label>
                      <input type="radio" name="renderMode" checked={renderMode === 'technical'} onChange={() => setRenderMode('technical')} />Technical
                    </label>
                  </div>
                </div>
                {showingSolid ? <SolidControls solid={solid} lighting={lighting}
                  onPreview={setSolidPreview} onCommit={commitSolid} onLightingChange={setLighting}
                  disabled={busy || isEditing} /> : <SliderWithInput
                  id="opacity"
                  label="Opacity"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={setOpacity}
                />}
                {renderMode === 'technical' && (<>
                  <SliderWithInput
                    id="technicalGrainIntensity"
                    label="Stipple contrast"
                    min={0}
                    max={1}
                    step={0.01}
                    value={technicalGrainIntensity}
                    onChange={setTechnicalGrainIntensity}
                  />
                  <SliderWithInput
                    id="technicalGrainScale"
                    label="Stipple dot size"
                    min={0.05}
                    max={4}
                    step={0.05}
                    value={technicalGrainScale}
                    onChange={setTechnicalGrainScale}
                  />
                  <SliderWithInput
                    id="technicalStippleDensity"
                    label="Stipple density"
                    min={0}
                    max={30}
                    step={0.25}
                    value={technicalStippleDensity}
                    onChange={setTechnicalStippleDensity}
                  />
                  <SliderWithInput
                    id="technicalShadingStrength"
                    label="Directional stipple shading"
                    min={0}
                    max={3}
                    step={0.05}
                    value={technicalShadingStrength}
                    onChange={setTechnicalShadingStrength}
                  />
                  <p className="file-help">Density controls uniform marks; directional shading adds marks away from the virtual light. Set shading to 0 for a uniform surface. Dot size scales with the vessel; the same settings retain similar fineness across sizes.</p>
                </>)}
              </>)}
              {!showingSolid && <SliderWithInput
                id="roughness"
                label="Surface Roughness"
                min={0}
                max={0.1}
                step={0.005}
                value={roughness}
                onChange={setRoughness}
              />}
              {!showingSolid && <div className="appearance-colors">
                <ColorPicker id="strokeColor" label="Stroke Color" value={strokeColor} onChange={setStrokeColor} />
                {activeView === '3D' && renderMode === 'technical' && (<>
                  <ColorPicker id="technicalFillColor" label="Fill Color" value={technicalFillColor}
                    onChange={color => { setFillColor(color); setMatchStroke(false); }} />
                  <ColorPicker id="technicalStippleColor" label="Stipple Color" value={technicalStippleColor}
                    onChange={setTechnicalStippleColor} />
                  <div className="control-group">
                    <label><input type="checkbox" checked={matchStroke}
                      onChange={event => setMatchStroke(event.target.checked)} /> Match stroke</label>
                  </div>
                </>)}
              </div>}
            </section>
            <section className="inspector-section" aria-labelledby="section-viewport">
              <h2 id="section-viewport">Viewport</h2>
              <SliderWithInput
                id="zoom"
                label="Zoom"
                min={0.5}
                max={2}
                step={0.1}
                value={Number(zoom.toFixed(2))}
                onChange={(newZoom) => setZoom(Number(newZoom.toFixed(2)))}
              />
            </section>
          </div>
          <ProjectFiles sessionId={sessionId} getProject={getProject} onLoad={loadProject} />
          <div className="inspector-view">
            <div className="history-controls" role="group" aria-label="Design history">
              <button type="button" onClick={undoDesign} disabled={!canUndoDesign(host.history(), design.id)}>Undo</button>
              <button type="button" onClick={redoDesign} disabled={!canRedoDesign(host.history(), design.id)}>Redo</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;

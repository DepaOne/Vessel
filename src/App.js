import { exteriorBounds, validateExterior } from './utils/orderedExternalProfile';
import { getCustomProfileInterior } from './utils/customProfileCapacity';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import './styles/theme.css';
import './App.css';
import SliderWithInput from './components/SliderWithInput';
import ContainerSVG from './components/ContainerSVG';
import Cylinder from './components/Cylinder';
import SVGImporter from './components/SVGImporter';
import ProfileWorkspace from './components/ProfileWorkspace';
import { useGeometryOwnership } from './hooks/useGeometryOwnership';
import { sampleEditorProfile } from './utils/editableProfile';
import { updateDocument, identifyEditor } from './utils/wareDocument';
import ProjectFiles from './components/ProjectFiles';
import { resolveParameterEdit } from './domain/parameterEditing';
import {
  beginDesignTransaction,
  commitDesignTransaction,
  createDesignHistory,
  pushDesignEdit,
  undoDesignHistory,
  redoDesignHistory,
  canUndoDesign,
  canRedoDesign
} from './domain/designHistory';
import { getDesignProfilePoints } from './domain/designProfile';
import {
  getCapacityForUsableVolumeMl,
  getDimensionsForCapacity,
  getFilledVolumeMl,
  getDefaultCupFillLine,
  getInternalCapacityMl
} from './utils/vesselCapacity';
import {
  getDiameterForProfileHeight
} from './utils/profileDimensions';
import {
  getCustomProfileCapacityMl,
  getCustomProfileFillLine
} from './utils/customProfileCapacity';

const initialDimensions = getDimensionsForCapacity(
  getCapacityForUsableVolumeMl(1000, 90), 100, 112.8, 1
);

function App() {
  const [volume, setVolume] = useState(1000);
  const [height, setHeight] = useState(initialDimensions.height);
  const [diameter, setDiameter] = useState(initialDimensions.diameter);
  const [thickness, setThickness] = useState(1);
  const [rimRadius, setRimRadius] = useState(0);
  const [fillLevel, setFillLevel] = useState(90);
  const [activeView, setActiveView] = useState('3D');
  const [strokeColor, setStrokeColor] = useState('#363636');
  const [pathStrokeColor, setPathStrokeColor] = useState('#363636');
  const [zoom, setZoom] = useState(1);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [renderMode, setRenderMode] = useState('wireframe');
  const [technicalGrainIntensity, setTechnicalGrainIntensity] = useState(1);
  const [technicalGrainScale, setTechnicalGrainScale] = useState(0.8);
  const [technicalStippleDensity, setTechnicalStippleDensity] = useState(4);
  const [technicalShadingStrength, setTechnicalShadingStrength] = useState(1);
  const [showDimensions, setShowDimensions] = useState(false);
  const [showFillLine, setShowFillLine] = useState(false);
  const [roughness, setRoughness] = useState(0.00);
  const [editableProfile, setEditableProfile] = useState(null);
  const [editorTransaction, setEditorTransaction] = useState(null);
  const isEditing = editorTransaction !== null;
  const [sectionKind, setSectionKind] = useState(undefined);
  const [geometryError, setGeometryError] = useState('');
  const [customProfile, setCustomProfile] = useState(null); // expect { type:'svg-path', d: '...' }
  const [opacity, setOpacity] = useState(0.8);
  const [metalness, setMetalness] = useState(0.1);
  const [materialRoughness, setMaterialRoughness] = useState(0.8);
  const [flatShading, setFlatShading] = useState(false);
  const [preserveProfileProportions, setPreserveProfileProportions] = useState(true);

  // Editor preferences (optional if you store them globally)
  const [mirror, setMirror] = useState(true);
  const [lockRight, setLockRight] = useState(true);

  const documentRef = useRef(null);
  const documentSession = useRef(0);
  const { snapshot: geometrySnapshot, publish: publishGeometry } = useGeometryOwnership('current');
  // Rendered callbacks belong to this publication. Invalidate them synchronously
  // at replacement, even before React unmounts the old controls and draft.
  const sessionId = geometrySnapshot?.sessionId ?? 0;
  const publishDocumentGeometry = useCallback(document => {
    const placement = document?.placements.find(p => p.id === document.workspace.activePlacementId);
    const design = placement && document.designs[placement.designId];
    if (design) publishGeometry(design, { sessionId: documentSession.current });
  }, [publishGeometry]);
  const historyRef = useRef(createDesignHistory(100));
  const parameterRef = useRef(null);
  const editorRef = useRef(null);
  const [, setHistoryRevision] = useState(0);

  const activeDesignId = () => {
    const document = documentRef.current;
    const placement = document?.placements?.find(p => p.id === document.workspace.activePlacementId);
    return placement?.designId || null;
  };

  const currentDesignSnapshot = () => {
    const document = getProject();
    const designId = activeDesignId();
    return designId ? document.designs[designId] : null;
  };

  const replaceActiveDesignSnapshot = (design) => {
    if (!design || !documentRef.current) return;
    const document = documentRef.current;
    const placement = document.placements.find(p => p.id === document.workspace.activePlacementId);
    if (!placement) return;
    documentRef.current = {
      ...document,
      designs: { ...document.designs, [placement.designId]: design }
    };
    publishDocumentGeometry(documentRef.current);
  };

  const applyDesignSnapshot = (design) => {
    replaceActiveDesignSnapshot(design);
    setCustomProfile(design.profile.kind === 'default' ? null : getDesignProfilePoints(design.profile));
    setSectionKind(design.profile.sectionKind);
    setEditableProfile(design.profile.kind === 'bezier' ? design.profile.editor : null);
    setHeight(design.dimensions.height);
    setDiameter(design.dimensions.diameter);
    setVolume(design.dimensions.volume);
    setThickness(design.dimensions.thickness);
    setRimRadius(design.dimensions.rimRadius);
    setFillLevel(design.dimensions.fillLevel);
    setMirror(design.preferences.mirror);
    setLockRight(design.preferences.lockRight);
    setPreserveProfileProportions(design.preferences.preserveProfileProportions);
    setOpacity(design.material.opacity);
    setMetalness(design.material.metalness);
    setMaterialRoughness(design.material.roughness);
    setFlatShading(design.material.flatShading);
  };

  const setHistoryAndRef = (nextHistory) => {
    historyRef.current = nextHistory;
    setHistoryRevision(revision => revision + 1);
  };

  // Save to file
  const getProject = useCallback(() => {
    if (sessionId !== documentSession.current) throw new Error('The document has changed.');
    documentRef.current = updateDocument(documentRef.current, {
      customProfile, editableProfile, sectionKind,
      mirror, lockRight, preserveProfileProportions,
      volume, height, diameter, thickness, fillLevel, rimRadius,
      activeView, zoom, renderMode, showFillLine, showDimensions, viewport,
      opacity, metalness, materialRoughness, flatShading,
      strokeColor, pathStrokeColor,
    });
    publishDocumentGeometry(documentRef.current);
    return documentRef.current;
  }, [
    publishDocumentGeometry, sessionId,
    customProfile, editableProfile, sectionKind, mirror, lockRight, preserveProfileProportions,
    volume, height, diameter, thickness, fillLevel, rimRadius,
    activeView, zoom, renderMode, showFillLine, showDimensions, viewport,
    opacity, metalness, materialRoughness, flatShading,
    strokeColor, pathStrokeColor
  ]);

  // Publish authored state only. No unified derivation is activated here yet.
  const latestProject = useRef(getProject);
  latestProject.current = getProject;
  useEffect(() => {
    if (sessionId !== documentSession.current) return;
    if (!documentRef.current) latestProject.current();
    const document = documentRef.current;
    const placement = document.placements.find(p => p.id === document.workspace.activePlacementId);
    const design = document.designs[placement.designId];
    publishGeometry({ ...design,
      dimensions: { ...design.dimensions, height, diameter, thickness, rimRadius, fillLevel, volume },
      preferences: { ...design.preferences, mirror, lockRight, preserveProfileProportions },
      material: { ...design.material, opacity, metalness, roughness: materialRoughness, flatShading }
    }, { sessionId: documentSession.current });
  }, [publishGeometry, sessionId, height, diameter, thickness, rimRadius, fillLevel, volume,
    mirror, lockRight, preserveProfileProportions, opacity, metalness, materialRoughness, flatShading]);

  const loadProject = (patch) => {
    // ProjectFiles has fully decoded and validated the incoming document.
    // Reopening the very same project also starts with no past or future.
    if (sessionId !== documentSession.current) return false;
    documentSession.current++;
    parameterRef.current = null;
    editorRef.current = null;
    setHistoryAndRef(createDesignHistory(100));
    setGeometryError('');
    documentRef.current = patch.document;
    publishDocumentGeometry(patch.document);
    // Apply to state
    setCustomProfile(patch.customProfile);
    setSectionKind(patch.sectionKind);
    setEditableProfile(patch.editableProfile);
    setEditorTransaction(null);
    setMirror(patch.mirror);
    setLockRight(patch.lockRight);
    setPreserveProfileProportions(patch.preserveProfileProportions);

    setVolume(patch.volume);
    setHeight(patch.height);
    setDiameter(patch.diameter);
    setThickness(patch.thickness);
    setFillLevel(patch.fillLevel);
    setRimRadius(patch.rimRadius);

    setActiveView(patch.activeView);
    setZoom(patch.zoom);
    setRenderMode(patch.renderMode);
    setShowFillLine(patch.showFillLine);
    setShowDimensions(patch.showDimensions);
    if (patch.viewport) setViewport(patch.viewport);

    setOpacity(patch.opacity);
    setMetalness(patch.metalness);
    setMaterialRoughness(patch.materialRoughness);
    setFlatShading(patch.flatShading);

    setStrokeColor(patch.strokeColor);
    setPathStrokeColor(patch.pathStrokeColor);
  };

  const beginParameterTransaction = (parameter) => {
    if (sessionId !== documentSession.current || editorRef.current || parameterRef.current) return;
    const design = currentDesignSnapshot();
    if (!design) return;
    const labels = {
      height: 'Change height',
      diameter: 'Change diameter',
      targetUsableVolume: 'Change usable volume',
      wallThickness: 'Change wall thickness',
      rimRadius: 'Change rim roundness',
      fillPercentage: 'Change fill percentage',
      preserveProfileProportions: 'Change proportion lock'
    };
    parameterRef.current = beginDesignTransaction(design.id, design, labels[parameter] || 'Change design');
  };

  const commitParameterTransaction = () => {
    if (sessionId !== documentSession.current || !parameterRef.current) return;
    const designId = parameterRef.current.designId;
    const after = documentRef.current?.designs?.[designId] || null;
    if (after) setHistoryAndRef(commitDesignTransaction(historyRef.current, parameterRef.current, after));
    parameterRef.current = null;
  };

  const ownsDraft = () => sessionId === documentSession.current && editorTransaction && editorRef.current === editorTransaction;

  const cancelProfileTransaction = () => {
    if (!ownsDraft()) return;
    editorRef.current = null;
    setEditorTransaction(null);
  };

  // Keep the existing React state/view bridge for Step 2A. Document identity is
  // established once; individual adjustments neither clone nor derive the file.
  const applyParameterEdit = (parameter, value) => {
    if (sessionId !== documentSession.current || editorRef.current) return;
    try {
      const directBefore = parameterRef.current ? null : currentDesignSnapshot();
      const document = documentRef.current || getProject();
      const placement = document.placements.find(p => p.id === document.workspace.activePlacementId);
      const current = {
        id: placement.designId,
        dimensions: { volume, height, diameter, thickness, rimRadius, fillLevel, volumeMode: 'usable' },
        preferences: { mirror, lockRight, preserveProfileProportions },
        profile: { sectionKind }
      };
      const next = resolveParameterEdit(current, {
        type: 'set-parameter', designId: current.id, parameter, value
      }, customProfile);
      const afterDocument = updateDocument(documentRef.current, {
        customProfile, editableProfile, sectionKind,
        mirror, lockRight, preserveProfileProportions: next.preferences.preserveProfileProportions,
        volume: next.dimensions.volume,
        height: next.dimensions.height,
        diameter: next.dimensions.diameter,
        thickness: next.dimensions.thickness,
        fillLevel: next.dimensions.fillLevel,
        rimRadius: next.dimensions.rimRadius,
        activeView, zoom, renderMode, showFillLine, showDimensions, viewport,
        opacity, metalness, materialRoughness, flatShading,
        strokeColor, pathStrokeColor,
      });
      documentRef.current = afterDocument;
      publishDocumentGeometry(afterDocument);
      setHeight(next.dimensions.height);
      setDiameter(next.dimensions.diameter);
      setVolume(next.dimensions.volume);
      setThickness(next.dimensions.thickness);
      setRimRadius(next.dimensions.rimRadius);
      setFillLevel(next.dimensions.fillLevel);
      setPreserveProfileProportions(next.preferences.preserveProfileProportions);

      if (!parameterRef.current && directBefore) {
        const afterDesign = afterDocument.designs[activeDesignId()];
        if (afterDesign) {
          const labels = {
            height: 'Change height', diameter: 'Change diameter', targetUsableVolume: 'Change usable volume',
            wallThickness: 'Change wall thickness', rimRadius: 'Change rim roundness',
            fillPercentage: 'Change fill percentage', preserveProfileProportions: 'Change proportion lock'
          };
          setHistoryAndRef(pushDesignEdit(historyRef.current, activeDesignId(), directBefore, afterDesign, labels[parameter] || 'Change design'));
        }
      }
      setGeometryError('');
    } catch (error) { setGeometryError(error.message); }
  };

  const updateDiameterFromHeight = value => applyParameterEdit('height', value);
  const updateHeightFromDiameter = value => applyParameterEdit('diameter', value);
  const updateFromVolume = value => applyParameterEdit('targetUsableVolume', value);
  const updateThickness = value => applyParameterEdit('wallThickness', value);
  const updateRimRadius = value => applyParameterEdit('rimRadius', value);
  const updateFillLevel = value => applyParameterEdit('fillPercentage', value);
  const updateProfileProportionLock = value => applyParameterEdit('preserveProfileProportions', value);

  const beginProfileTransaction = () => {
    if (sessionId !== documentSession.current || editorRef.current) return;
    commitParameterTransaction();
    const design = currentDesignSnapshot();
    if (!design) return;
    editorRef.current = beginDesignTransaction(design.id, design, 'Apply profile edit');
    setEditorTransaction(editorRef.current);
  };

  const commitDirectDesignChange = (before, label, nextState) => {
    if (!before) return;
    const afterDocument = updateDocument(documentRef.current, nextState);
    documentRef.current = afterDocument;
    publishDocumentGeometry(afterDocument);
    const designId = activeDesignId();
    const afterDesign = designId ? afterDocument.designs[designId] : null;
    if (afterDesign) setHistoryAndRef(pushDesignEdit(historyRef.current, designId, before, afterDesign, label));
  };

  const undoDesign = () => {
    if (sessionId !== documentSession.current || editorRef.current) return;
    commitParameterTransaction();
    const designId = activeDesignId();
    if (!designId) return;
    const result = undoDesignHistory(historyRef.current, designId);
    if (!result.changed) return;
    setHistoryAndRef(result.history);
    applyDesignSnapshot(result.design);
  };

  const redoDesign = () => {
    if (sessionId !== documentSession.current || editorRef.current) return;
    commitParameterTransaction();
    const designId = activeDesignId();
    if (!designId) return;
    const result = redoDesignHistory(historyRef.current, designId);
    if (!result.changed) return;
    setHistoryAndRef(result.history);
    applyDesignSnapshot(result.design);
  };

  const resetToDefaultProfile = () => {
    if (sessionId !== documentSession.current || editorRef.current) return;
    commitParameterTransaction();
    const before = currentDesignSnapshot();
    const targetCapacity = getCapacityForUsableVolumeMl(volume, fillLevel);
    const dimensions = getDimensionsForCapacity(targetCapacity, height, diameter, thickness, rimRadius);
    setCustomProfile(null);
    setSectionKind(undefined);
    setEditableProfile(null);
    setHeight(dimensions.height);
    setDiameter(dimensions.diameter);
    commitDirectDesignChange(before, 'Reset to default profile', {
      customProfile: null, editableProfile: null,
      mirror, lockRight, preserveProfileProportions,
      volume, height: dimensions.height, diameter: dimensions.diameter,
      thickness, fillLevel, rimRadius,
      activeView, zoom, renderMode, showFillLine, showDimensions, viewport,
      opacity, metalness, materialRoughness, flatShading,
      strokeColor, pathStrokeColor
    });
  };

  const toggleView = () => {
    setActiveView(prevView => prevView === '3D' ? '2D' : '3D');
  };

  const handleColorChange = (e) => {
    setPathStrokeColor(e.target.value);
  };

  const handleZoomChange = (e) => {
    setZoom(parseFloat(e.target.value));
  };

  useEffect(() => {
    document.documentElement.style.setProperty('--svg-stroke-color', strokeColor);
  }, [strokeColor]);

  // Zoom controls: + to zoom in, - to zoom out
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (sessionId !== documentSession.current || editorRef.current) return;
      const target = e.target;
      const nativeTextInput = target?.isContentEditable || target?.tagName === 'TEXTAREA' ||
        (target?.tagName === 'INPUT' && ['text', 'number', 'email', 'search', 'tel', 'url', 'password'].includes(target.type));
      if (nativeTextInput) {
        if (target?.tagName === 'INPUT' && target.type === 'number' && e.key === 'Enter') {
          e.preventDefault();
          commitParameterTransaction();
          target.blur();
        }
        return;
      }

      const modifier = e.metaKey || e.ctrlKey;
      if (modifier && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoDesign(); else undoDesign();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoDesign();
        return;
      }
      if (e.key === '+' || e.key === '=') setZoom(z => Math.min(z + 0.1, 5));
      if (e.key === '-') setZoom(z => Math.max(z - 0.1, 0.1));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditing, sessionId]);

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

  // Add this useEffect to debug state changes:
  useEffect(() => {
    console.log('🔄 customProfile state changed:', customProfile);
  }, [customProfile]);

  const handleProfileImported = (points, metadata = {}) => {
    if (sessionId !== documentSession.current || editorRef.current || parameterRef.current) return false;
    const importedKind = metadata.sectionKind;
    if (importedKind && !validateExterior(points).valid) throw new Error('Invalid external profile.');
    const before = currentDesignSnapshot();
    const nextDiameter = getDiameterForProfileHeight(points, height) || diameter;
    const capacity = getCustomProfileCapacityMl(points, height, nextDiameter, thickness, rimRadius, importedKind);
    const nextVolume = capacity === null ? volume : Math.max(1, getFilledVolumeMl(capacity, fillLevel));
    // Validate and commit before replacing any current working state.
    commitDirectDesignChange(before, 'Import profile', {
      customProfile: points, editableProfile: null, sectionKind: importedKind,
      mirror, lockRight, preserveProfileProportions,
      volume: nextVolume, height, diameter: nextDiameter,
      thickness, fillLevel, rimRadius,
      activeView, zoom, renderMode, showFillLine, showDimensions, viewport,
      opacity, metalness, materialRoughness, flatShading,
      strokeColor, pathStrokeColor
    });
    setSectionKind(importedKind);
    setCustomProfile(points);
    setEditableProfile(null);
    setDiameter(nextDiameter);
    setVolume(nextVolume);
    setGeometryError('');
  };

  const handleProfileFromEditor = (pathData, model) => {
    if (!ownsDraft()) return;
    const { svgPathToPoints, normalizeProfile } = require('./utils/svgProfile');
    const norm = model ? sampleEditorProfile(model.anchors, model.sectionKind) : normalizeProfile(svgPathToPoints(pathData).points);
    if (!norm || norm.length < 2) return;
    const nextEditable = model ? identifyEditor(model, editableProfile) : null;

    const nextKind = model?.sectionKind;
    const bounds = exteriorBounds(norm);
    let nextHeight = nextKind ? bounds.height : height;
    let nextDiameter = diameter;
    let nextVolume = volume;
    const profileDiameter = nextKind ? bounds.diameter : getDiameterForProfileHeight(norm, height);
    if (profileDiameter > 0) {
      nextDiameter = profileDiameter;
      const capacity = getCustomProfileCapacityMl(norm, nextHeight, profileDiameter, thickness, rimRadius, nextKind);
      nextVolume = capacity === null ? volume : Math.max(1, getFilledVolumeMl(capacity, fillLevel));
    }
    const nextDocument = updateDocument(documentRef.current, {
      customProfile: norm, editableProfile: nextEditable, sectionKind: nextKind,
      mirror: model?.mirror ?? mirror, lockRight: model?.lockRight ?? lockRight,
      preserveProfileProportions,
      volume: nextVolume, height: nextHeight, diameter: nextDiameter,
      thickness, fillLevel, rimRadius,
      activeView: '3D', zoom, renderMode, showFillLine, showDimensions, viewport,
      opacity, metalness, materialRoughness, flatShading,
      strokeColor, pathStrokeColor
    });
    documentRef.current = nextDocument;
    publishDocumentGeometry(nextDocument);
    setSectionKind(nextKind);
    setCustomProfile(norm);
    setEditableProfile(nextEditable);
    setHeight(nextHeight); setDiameter(nextDiameter); setVolume(nextVolume);
    if (model) { setMirror(model.mirror); setLockRight(model.lockRight); }
    setEditorTransaction(null); setActiveView('3D');
    const designId = activeDesignId();
    const after = designId ? nextDocument.designs[designId] : null;
    if (after) setHistoryAndRef(commitDesignTransaction(historyRef.current, editorTransaction, after));
    editorRef.current = null;
  };

  const construction = customProfile && sectionKind ? getCustomProfileInterior(customProfile, height, diameter, thickness, rimRadius, sectionKind) : null;
  const calculatedCapacity = customProfile
    ? getCustomProfileCapacityMl(customProfile, height, diameter, thickness, rimRadius, sectionKind)
    : getInternalCapacityMl(height, diameter, thickness, rimRadius);
  const fillLine = showFillLine
    ? customProfile
      ? getCustomProfileFillLine(customProfile, height, diameter, thickness, fillLevel, rimRadius, sectionKind)
      : getDefaultCupFillLine(height, diameter, thickness, rimRadius, fillLevel)
    : null;

  return (
    <div className="App">
      {isEditing ? (
        <ProfileWorkspace geometryDesign={geometrySnapshot?.design} geometrySessionId={geometrySnapshot?.sessionId} customProfile={customProfile} sectionKind={sectionKind} editableProfile={editableProfile}
          mirror={mirror} lockRight={lockRight} height={height} diameter={diameter}
          thickness={thickness} rimRadius={rimRadius} fillLevel={fillLevel}
          strokeColor={strokeColor} zoom={zoom} renderMode={renderMode} technicalGrainIntensity={technicalGrainIntensity} technicalGrainScale={technicalGrainScale} technicalStippleDensity={technicalStippleDensity} technicalShadingStrength={technicalShadingStrength} showFillLine={showFillLine} showDimensions={showDimensions} onDimensionsChange={value => { if (ownsDraft()) setShowDimensions(value); }}
          roughness={roughness} opacity={opacity} metalness={metalness}
          materialRoughness={materialRoughness} flatShading={flatShading}
          onApply={handleProfileFromEditor} onCancel={cancelProfileTransaction} />
      ) : null}
      <div className="container" hidden={isEditing} style={isEditing ? { display: 'none' } : undefined}>
        <div className="visualization-container">
          {construction?.status === 'unsupported-interior' && <p className="geometry-notice" role="status">Exterior only · material thickness and capacity are not validated.</p>}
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
              <ContainerSVG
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
              {console.log('App.js - Rendering Cylinder with customProfile:', customProfile)}
              <Cylinder
                diameter={diameter}
                height={height}
                thickness={thickness}
                rimRadius={rimRadius}
                strokeColor={strokeColor}
                zoom={zoom}  // Pass zoom for 3D camera control
                renderMode={renderMode}
                technicalGrainIntensity={technicalGrainIntensity} technicalGrainScale={technicalGrainScale} technicalStippleDensity={technicalStippleDensity} technicalShadingStrength={technicalShadingStrength}
                showFillLine={showFillLine} showDimensions={showDimensions} onDimensionsChange={setShowDimensions}
                fillLine={fillLine}
                roughness={roughness}
                customProfile={customProfile} sectionKind={sectionKind}
                opacity={opacity}
                metalness={metalness}
                materialRoughness={materialRoughness}
                flatShading={flatShading}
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
              <div className="history-controls" role="group" aria-label="Design history">
                <button type="button" onClick={undoDesign} disabled={!canUndoDesign(historyRef.current, activeDesignId())}>Undo</button>
                <button type="button" onClick={redoDesign} disabled={!canRedoDesign(historyRef.current, activeDesignId())}>Redo</button>
              </div>
            </div>
          </div>
          {/* Discard local numeric text, native input undo and SVG state only on Open. */}
          <div className="inspector-content" key={sessionId}>
            <section className="inspector-section" aria-labelledby="section-profile">
              <h2 id="section-profile">Profile</h2>
              <button className="edit-profile-button" onClick={beginProfileTransaction}>Edit profile</button>
              {customProfile && !editableProfile && <p className="control-note">Imported outlines reopen as editable points.</p>}
              <SVGImporter onProfileImported={handleProfileImported} revision={geometrySnapshot?.revision} editing={isEditing} />
              {customProfile && (
                <div>
                  <button onClick={resetToDefaultProfile}>
                    Reset to Default Shape
                  </button>
                  <div className="control-note">
                    Custom profile active: {customProfile.length} points
                  </div>
                </div>
              )}
            </section>
            <section className="inspector-section" aria-labelledby="section-capacity">
              <h2 id="section-capacity">Capacity</h2>
              {geometryError && <p role="alert">{geometryError}</p>}
              <SliderWithInput
                id="volume"
                label="Usable volume (mL)"
                min={1}
                max={10000}
                value={volume}
                onChange={updateFromVolume}
                onInteractionStart={() => beginParameterTransaction('targetUsableVolume')}
                onInteractionEnd={commitParameterTransaction}
              />
              <div className="capacity-readout">
                {calculatedCapacity === null ? `Exterior only — no validated material thickness. Capacity unavailable: ${construction?.reason}` : `Calculated capacity: ${calculatedCapacity.toFixed(1)} mL`}
                <br />
                {calculatedCapacity !== null && <>At {fillLevel}% fill: {getFilledVolumeMl(calculatedCapacity, fillLevel).toFixed(1)} mL</>}
              </div>
              <SliderWithInput
                id="fillLevel"
                label="Fill level (%)"
                min={1}
                max={100}
                value={fillLevel}
                onChange={updateFillLevel}
                onInteractionStart={() => beginParameterTransaction('fillPercentage')}
                onInteractionEnd={commitParameterTransaction}
              />
              <div className="control-group">
                <label>
                  <input
                    type="checkbox"
                    checked={showFillLine}
                    onChange={event => setShowFillLine(event.target.checked)}
                  />
                  Show fill line
                </label>
              </div>
            </section>
            <section className="inspector-section" aria-labelledby="section-dimensions">
              <h2 id="section-dimensions">Dimensions</h2>
              <SliderWithInput
                id="height"
                label="Overall height (mm)"
                min={10}
                max={1000}
                step={0.1}
                value={height}
                onChange={updateDiameterFromHeight}
                onInteractionStart={() => beginParameterTransaction('height')}
                onInteractionEnd={commitParameterTransaction}
              />
              <SliderWithInput
                id="diameter"
                label="Overall diameter (mm)"
                min={10}
                max={1000}
                step={0.1}
                value={diameter}
                onChange={updateHeightFromDiameter}
                onInteractionStart={() => beginParameterTransaction('diameter')}
                onInteractionEnd={commitParameterTransaction}
              />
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
              <SliderWithInput
                id="thickness"
                label="Thickness (mm)"
                min={0.1}
                max={10}
                step={0.1}
                value={thickness}
                onChange={updateThickness}
                onInteractionStart={() => beginParameterTransaction('wallThickness')}
                onInteractionEnd={commitParameterTransaction}
              />
              <SliderWithInput
                id="rimRadius"
                label="Rim roundness (mm)"
                min={0}
                max={10}
                step={0.1}
                value={rimRadius}
                onChange={updateRimRadius}
                onInteractionStart={() => beginParameterTransaction('rimRadius')}
                onInteractionEnd={commitParameterTransaction}
              />
              <SliderWithInput
                id="roughness"
                label="Surface Roughness"
                min={0}
                max={0.1}
                step={0.005}
                value={roughness}
                onChange={setRoughness}
              />
            </section>
            <section className="inspector-section" aria-labelledby="section-appearance">
              <h2 id="section-appearance">Appearance</h2>
              {activeView === '3D' && (<>
                <div className="control-group">
                  <label>Render mode</label>
                  <div className="render-mode-options">
                    <label>
                      <input type="radio" name="renderMode" checked={renderMode === 'surface'} onChange={() => setRenderMode('surface')} />Surface
                    </label>
                    <label>
                      <input type="radio" name="renderMode" checked={renderMode === 'wireframe'} onChange={() => setRenderMode('wireframe')} />Wireframe
                    </label>
                    <label>
                      <input type="radio" name="renderMode" checked={renderMode === 'technical'} onChange={() => setRenderMode('technical')} />Technical
                    </label>
                  </div>
                </div>
                <SliderWithInput
                  id="opacity"
                  label="Opacity"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={setOpacity}
                />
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
                {renderMode === 'surface' && (<>
                  <SliderWithInput
                    id="metalness"
                    label="Metalness"
                    min={0}
                    max={1}
                    step={0.05}
                    value={metalness}
                    onChange={setMetalness}
                  />
                  <SliderWithInput
                    id="materialRoughness"
                    label="Material Roughness"
                    min={0}
                    max={1}
                    step={0.05}
                    value={materialRoughness}
                    onChange={setMaterialRoughness}
                  />
                  <div className="control-group">
                    <label>
                      <input
                        type="checkbox"
                        checked={flatShading}
                        onChange={e => setFlatShading(e.target.checked)}
                      />
                      Flat Shading
                    </label>
                  </div>
                </>)}
              </>)}
              <div className="control-group">
                <label htmlFor="strokeColor">Stroke Color</label>
                <div className="color-picker-wrapper">
                  <input
                    type="color"
                    id="strokeColor"
                    value={strokeColor}
                    onChange={(e) => setStrokeColor(e.target.value)}
                  />
                  <span className="color-value">{strokeColor}</span>
                </div>
              </div>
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
        </div>
      </div>
    </div>
  );
}

export default App;
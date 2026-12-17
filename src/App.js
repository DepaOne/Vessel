import React, { useState, useEffect, useCallback, useRef } from 'react';
import './styles/theme.css';
import './App.css';
import SliderWithInput from './components/SliderWithInput';
import ContainerSVG from './components/ContainerSVG';
import Cylinder from './components/Cylinder';
import SVGImporter from './components/SVGImporter';
import ProfileWorkspace from './components/ProfileWorkspace';
import { sampleEditorProfile } from './utils/editableProfile';
import { updateDocument, identifyEditor } from './utils/wareDocument';
import ProjectFiles from './components/ProjectFiles';
import {
  getCapacityForUsableVolumeMl,
  getDiameterForCapacity,
  getDimensionsForCapacity,
  getFilledVolumeMl,
  getDefaultCupFillLine,
  getHeightForCapacity,
  getInternalCapacityMl
} from './utils/vesselCapacity';
import {
  getDiameterForProfileHeight,
  getHeightForProfileDiameter
} from './utils/profileDimensions';
import {
  getCustomProfileCapacityMl,
  getCustomProfileFillLine,
  getDimensionsForCustomProfileCapacity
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
  const [showDimensions, setShowDimensions] = useState(false);
  const [showFillLine, setShowFillLine] = useState(false);
  const [roughness, setRoughness] = useState(0.00);
  const [editableProfile, setEditableProfile] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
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

  // Save to file
  const getProject = useCallback(() => {
    documentRef.current = updateDocument(documentRef.current, {
      customProfile, editableProfile,
      mirror, lockRight, preserveProfileProportions,
      volume, height, diameter, thickness, fillLevel, rimRadius,
      activeView, zoom, renderMode, showFillLine, showDimensions, viewport,
      opacity, metalness, materialRoughness, flatShading,
      strokeColor, pathStrokeColor,
    });
    return documentRef.current;
  }, [
    customProfile, editableProfile, mirror, lockRight, preserveProfileProportions,
    volume, height, diameter, thickness, fillLevel, rimRadius,
    activeView, zoom, renderMode, showFillLine, showDimensions, viewport,
    opacity, metalness, materialRoughness, flatShading,
    strokeColor, pathStrokeColor
  ]);

  const loadProject = (patch) => {
    documentRef.current = patch.document;
    // Apply to state
    setCustomProfile(patch.customProfile);
    setEditableProfile(patch.editableProfile);
    setIsEditing(false);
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

  const updateFromVolume = (newVolume) => {
    const targetCapacity = getCapacityForUsableVolumeMl(newVolume, fillLevel);
    if (customProfile !== null) {
      const dimensions = getDimensionsForCustomProfileCapacity(
        targetCapacity, customProfile, height, diameter, thickness, rimRadius
      );
      setHeight(dimensions.height);
      setDiameter(dimensions.diameter);
      setVolume(newVolume);
      return;
    }

    const dimensions = getDimensionsForCapacity(targetCapacity, height, diameter, thickness, rimRadius);
    setHeight(dimensions.height);
    setDiameter(dimensions.diameter);
    setVolume(newVolume);
  };

  const updateDiameterFromHeight = (newHeight) => {
    if (customProfile !== null) {
      setHeight(newHeight);
      let nextDiameter = diameter;
      if (preserveProfileProportions) {
        nextDiameter = getDiameterForProfileHeight(customProfile, newHeight);
        setDiameter(nextDiameter);
      }
      const capacity = getCustomProfileCapacityMl(customProfile, newHeight, nextDiameter, thickness, rimRadius);
      setVolume(Math.max(1, getFilledVolumeMl(capacity, fillLevel)));
      return;
    }

    const overallHeight = Math.max(newHeight, thickness + 0.1);
    setHeight(overallHeight);
    setDiameter(getDiameterForCapacity(
      getCapacityForUsableVolumeMl(volume, fillLevel), overallHeight, thickness, rimRadius
    ));
  };

  const updateHeightFromDiameter = (newDiameter) => {
    if (customProfile !== null) {
      setDiameter(newDiameter);
      let nextHeight = height;
      if (preserveProfileProportions) {
        nextHeight = getHeightForProfileDiameter(customProfile, newDiameter);
        setHeight(nextHeight);
      }
      const capacity = getCustomProfileCapacityMl(customProfile, nextHeight, newDiameter, thickness, rimRadius);
      setVolume(Math.max(1, getFilledVolumeMl(capacity, fillLevel)));
      return;
    }

    const overallDiameter = Math.max(newDiameter, thickness * 2 + 0.2);
    setDiameter(overallDiameter);
    setHeight(getHeightForCapacity(
      getCapacityForUsableVolumeMl(volume, fillLevel), overallDiameter, thickness, rimRadius
    ));
  };

  const updateThickness = (newThickness) => {
    const targetCapacity = getCapacityForUsableVolumeMl(volume, fillLevel);
    if (customProfile !== null) {
      const dimensions = getDimensionsForCustomProfileCapacity(
        targetCapacity, customProfile, height, diameter, newThickness, rimRadius
      );
      setThickness(newThickness);
      setHeight(dimensions.height);
      setDiameter(dimensions.diameter);
      return;
    }

    const dimensions = getDimensionsForCapacity(targetCapacity, height, diameter, newThickness, rimRadius);
    setThickness(newThickness);
    setHeight(dimensions.height);
    setDiameter(dimensions.diameter);
  };

  const updateFillLevel = (newFillLevel) => {
    const safeFillLevel = Math.max(1, newFillLevel);
    const targetCapacity = getCapacityForUsableVolumeMl(volume, safeFillLevel);
    if (customProfile !== null) {
      const dimensions = getDimensionsForCustomProfileCapacity(
        targetCapacity, customProfile, height, diameter, thickness, rimRadius
      );
      setFillLevel(safeFillLevel);
      setHeight(dimensions.height);
      setDiameter(dimensions.diameter);
      return;
    }

    const dimensions = getDimensionsForCapacity(targetCapacity, height, diameter, thickness, rimRadius);
    setFillLevel(safeFillLevel);
    setHeight(dimensions.height);
    setDiameter(dimensions.diameter);
  };

  const updateRimRadius = (newRimRadius) => {
    const targetCapacity = getCapacityForUsableVolumeMl(volume, fillLevel);
    if (customProfile !== null) {
      const dimensions = getDimensionsForCustomProfileCapacity(
        targetCapacity, customProfile, height, diameter, thickness, newRimRadius
      );
      setRimRadius(newRimRadius);
      setHeight(dimensions.height);
      setDiameter(dimensions.diameter);
      return;
    }

    const dimensions = getDimensionsForCapacity(targetCapacity, height, diameter, thickness, newRimRadius);
    setRimRadius(newRimRadius);
    setHeight(dimensions.height);
    setDiameter(dimensions.diameter);
  };

  const updateProfileProportionLock = (preserve) => {
    setPreserveProfileProportions(preserve);
    if (preserve && customProfile) {
      const nextDiameter = getDiameterForProfileHeight(customProfile, height);
      setDiameter(nextDiameter);
      const capacity = getCustomProfileCapacityMl(customProfile, height, nextDiameter, thickness, rimRadius);
      setVolume(Math.max(1, getFilledVolumeMl(capacity, fillLevel)));
    }
  };

  const resetToDefaultProfile = () => {
    const targetCapacity = getCapacityForUsableVolumeMl(volume, fillLevel);
    const dimensions = getDimensionsForCapacity(targetCapacity, height, diameter, thickness, rimRadius);
    setCustomProfile(null);
    setEditableProfile(null);
    setHeight(dimensions.height);
    setDiameter(dimensions.diameter);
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
      if (isEditing || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      if (e.key === '+' || e.key === '=') setZoom(z => Math.min(z + 0.1, 5));
      if (e.key === '-') setZoom(z => Math.max(z - 0.1, 0.1));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditing]);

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

  // Also, let's make sure the handleProfileImported doesn't get recreated on every render:
  const handleProfileImported = useCallback((points) => {
    console.log('App.js - Profile imported:', points);
    setCustomProfile(points);
    setEditableProfile(null);
    const profileDiameter = getDiameterForProfileHeight(points, height);
    if (profileDiameter > 0) {
      setDiameter(profileDiameter);
      const capacity = getCustomProfileCapacityMl(points, height, profileDiameter, thickness, rimRadius);
      setVolume(Math.max(1, getFilledVolumeMl(capacity, fillLevel)));
    }
    console.log('App.js - customProfile state set to:', points);
  }, [height, thickness, fillLevel, rimRadius]);

  const handleProfileFromEditor = useCallback((pathData, model) => {
    const { svgPathToPoints, normalizeProfile } = require('./utils/svgProfile');
    const { points } = svgPathToPoints(pathData);
    const norm = model ? sampleEditorProfile(model.anchors) : normalizeProfile(points);
    if (!norm || norm.length < 2) return;
    setEditableProfile(model ? identifyEditor(model, editableProfile) : null);
    if (model) { setMirror(model.mirror); setLockRight(model.lockRight); }
    setCustomProfile(norm);
    const profileDiameter = getDiameterForProfileHeight(norm, height);
    if (profileDiameter > 0) {
      setDiameter(profileDiameter);
      const capacity = getCustomProfileCapacityMl(norm, height, profileDiameter, thickness, rimRadius);
      setVolume(Math.max(1, getFilledVolumeMl(capacity, fillLevel)));
    }
    setIsEditing(false);
    setActiveView('3D');
  }, [height, thickness, fillLevel, rimRadius, editableProfile]);

  const calculatedCapacity = customProfile
    ? getCustomProfileCapacityMl(customProfile, height, diameter, thickness, rimRadius)
    : getInternalCapacityMl(height, diameter, thickness, rimRadius);
  const fillLine = showFillLine
    ? customProfile
      ? getCustomProfileFillLine(customProfile, height, diameter, thickness, fillLevel, rimRadius)
      : getDefaultCupFillLine(height, diameter, thickness, rimRadius, fillLevel)
    : null;

  return (
    <div className="App">
      {isEditing ? (
        <ProfileWorkspace customProfile={customProfile} editableProfile={editableProfile}
          mirror={mirror} lockRight={lockRight} height={height} diameter={diameter}
          thickness={thickness} rimRadius={rimRadius} fillLevel={fillLevel}
          strokeColor={strokeColor} zoom={zoom} renderMode={renderMode} showFillLine={showFillLine} showDimensions={showDimensions} onDimensionsChange={setShowDimensions}
          roughness={roughness} opacity={opacity} metalness={metalness}
          materialRoughness={materialRoughness} flatShading={flatShading}
          onApply={handleProfileFromEditor} onCancel={() => setIsEditing(false)} />
      ) : null}
      <div className="container" hidden={isEditing} style={isEditing ? { display: 'none' } : undefined}>
        <div className="visualization-container">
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
                customProfile={customProfile}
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
                showFillLine={showFillLine} showDimensions={showDimensions} onDimensionsChange={setShowDimensions}
                fillLine={fillLine}
                roughness={roughness}
                customProfile={customProfile}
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
            </div>
          </div>
          <div className="inspector-content">
            <section className="inspector-section" aria-labelledby="section-profile">
              <h2 id="section-profile">Profile</h2>
              <button className="edit-profile-button" onClick={() => setIsEditing(true)}>Edit profile</button>
              {customProfile && !editableProfile && <p className="control-note">Imported outlines reopen as editable points.</p>}
              <SVGImporter onProfileImported={handleProfileImported} />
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
              <SliderWithInput
                id="volume"
                label="Usable volume (mL)"
                min={1}
                max={10000}
                value={volume}
                onChange={updateFromVolume}
              />
              <div className="capacity-readout">
                Calculated capacity: {calculatedCapacity.toFixed(1)} mL
                <br />
                At {fillLevel}% fill: {getFilledVolumeMl(calculatedCapacity, fillLevel).toFixed(1)} mL
              </div>
              <SliderWithInput
                id="fillLevel"
                label="Fill level (%)"
                min={1}
                max={100}
                value={fillLevel}
                onChange={updateFillLevel}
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
              />
              <SliderWithInput
                id="diameter"
                label="Overall diameter (mm)"
                min={10}
                max={1000}
                step={0.1}
                value={diameter}
                onChange={updateHeightFromDiameter}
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
              />
              <SliderWithInput
                id="rimRadius"
                label="Rim roundness (mm)"
                min={0}
                max={10}
                step={0.1}
                value={rimRadius}
                onChange={updateRimRadius}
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
          <ProjectFiles getProject={getProject} onLoad={loadProject} />
        </div>
      </div>
    </div>
  );
}

export default App;
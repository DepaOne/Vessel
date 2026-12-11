import React, { useState, useEffect, useCallback, useRef } from 'react';
import './styles/theme.css';
import './App.css';
import SliderWithInput from './components/SliderWithInput';
import ContainerSVG from './components/ContainerSVG';
import Cylinder from './components/Cylinder';
import SVGImporter from './components/SVGImporter';
import ProfileEditor from './components/ProfileEditor';
import { serializeProject, deserializeProject } from './utils/saveLoad';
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
  const [showFillLine, setShowFillLine] = useState(false);
  const [roughness, setRoughness] = useState(0.00);
  const [customProfile, setCustomProfile] = useState(null); // expect { type:'svg-path', d: '...' }
  const [opacity, setOpacity] = useState(0.8);
  const [metalness, setMetalness] = useState(0.1);
  const [materialRoughness, setMaterialRoughness] = useState(0.8);
  const [flatShading, setFlatShading] = useState(false);
  const [preserveProfileProportions, setPreserveProfileProportions] = useState(true);

  // Editor preferences (optional if you store them globally)
  const [mirror, setMirror] = useState(true);
  const [lockRight, setLockRight] = useState(true);

  // Save to file
  const saveProject = useCallback(() => {
    const data = serializeProject({
      customProfile,
      mirror, lockRight, preserveProfileProportions,
      volume, height, diameter, thickness, fillLevel, rimRadius,
      activeView, zoom, renderMode, showFillLine, viewport,
      opacity, metalness, materialRoughness, flatShading,
      strokeColor, pathStrokeColor,
    });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    a.href = url;
    a.download = `vessel-${ts}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [
    customProfile, mirror, lockRight, preserveProfileProportions,
    volume, height, diameter, thickness, fillLevel, rimRadius,
    activeView, zoom, renderMode, showFillLine, viewport,
    opacity, metalness, materialRoughness, flatShading,
    strokeColor, pathStrokeColor
  ]);

  // Load from file
  const fileInputRef = useRef(null);
  const requestLoad = () => fileInputRef.current?.click();
  const handleLoadFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const patch = deserializeProject(json);

      // Apply to state
      setCustomProfile(patch.customProfile);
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
      if (patch.viewport) setViewport(patch.viewport);

      setOpacity(patch.opacity);
      setMetalness(patch.metalness);
      setMaterialRoughness(patch.materialRoughness);
      setFlatShading(patch.flatShading);

      setStrokeColor(patch.strokeColor);
      setPathStrokeColor(patch.pathStrokeColor);
    } catch (err) {
      console.error('Load failed:', err);
      alert('Failed to load project: ' + err.message);
    } finally {
      e.target.value = ''; // allow re-selecting same file
    }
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
      if (e.key === '+' || e.key === '=') setZoom(z => Math.min(z + 0.1, 5));
      if (e.key === '-') setZoom(z => Math.max(z - 0.1, 0.1));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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
    const profileDiameter = getDiameterForProfileHeight(points, height);
    if (profileDiameter > 0) {
      setDiameter(profileDiameter);
      const capacity = getCustomProfileCapacityMl(points, height, profileDiameter, thickness, rimRadius);
      setVolume(Math.max(1, getFilledVolumeMl(capacity, fillLevel)));
    }
    console.log('App.js - customProfile state set to:', points);
  }, [height, thickness, fillLevel, rimRadius]);

  const handleProfileFromEditor = useCallback((pathData) => {
    const { svgPathToPoints, normalizeProfile } = require('./utils/svgProfile');
    const { points } = svgPathToPoints(pathData);
    const norm = normalizeProfile(points);
    setCustomProfile(norm);
    const profileDiameter = getDiameterForProfileHeight(norm, height);
    if (profileDiameter > 0) {
      setDiameter(profileDiameter);
      const capacity = getCustomProfileCapacityMl(norm, height, profileDiameter, thickness, rimRadius);
      setVolume(Math.max(1, getFilledVolumeMl(capacity, fillLevel)));
    }
    setActiveView('3D');
  }, [height, thickness, fillLevel, rimRadius]);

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
      {/* Hidden input for loading */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json"
        onChange={handleLoadFile}
        style={{ display: 'none' }}
      />

      <div className="container">
        <div className="visualization-container" style={{
          transform: activeView === '2D' ? `scale(${zoom})` : 'none',
          transformOrigin: 'center center'
        }}>
          {activeView === 'DRAW' ? (
            <ProfileEditor onApply={handleProfileFromEditor} onCancel={() => setActiveView('3D')} />
          ) : activeView === '2D' ? (
            <div className="svg-container">
              <ContainerSVG
                height={height}
                diameter={diameter}
                strokeWidth={thickness}
                strokeColor={strokeColor}
                zoom={zoom}
                viewportWidth={viewport.width}
                viewportHeight={viewport.height}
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
                showFillLine={showFillLine}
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
          <h1 className="app-header">VESSEL</h1>
          <SVGImporter onProfileImported={handleProfileImported} />
          {customProfile && (
            <div>
              <button onClick={resetToDefaultProfile}>
                Reset to Default Shape
              </button>
              <div style={{ fontSize: '12px', color: '#666' }}>
                Custom profile active: {customProfile.length} points
              </div>
            </div>
          )}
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
          <SliderWithInput
            id="zoom"
            label="Zoom"
            min={0.5}
            max={2}
            step={0.1}
            value={Number(zoom.toFixed(2))}
            onChange={(newZoom) => setZoom(Number(newZoom.toFixed(2)))}
          />
          <SliderWithInput
            id="opacity"
            label="Opacity"
            min={0.1}
            max={1}
            step={0.05}
            value={opacity}
            onChange={setOpacity}
          />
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
          <div className="control-group">
            <label>View</label>
            <div>
              <label><input type="radio" checked={activeView === '2D'} onChange={() => setActiveView('2D')} /> 2D</label>
              <label style={{ marginLeft: 12 }}><input type="radio" checked={activeView === '3D'} onChange={() => setActiveView('3D')} /> 3D</label>
              <label style={{ marginLeft: 12 }}><input type="radio" checked={activeView === 'DRAW'} onChange={() => setActiveView('DRAW')} /> Draw</label>
            </div>
          </div>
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
          <button onClick={saveProject}>Save Project</button>
          <button onClick={requestLoad}>Load Project</button>
        </div>
      </div>
    </div>
  );
}

export default App;
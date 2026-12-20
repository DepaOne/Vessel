import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import React, { useRef, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass';
import { createDefaultCupProfile } from '../utils/defaultCupProfile';
import { createCustomCupLatheProfile } from '../utils/customProfileCapacity';
import { prepareDerivedGeometry } from '../rendering/derivedGeometryAdapter';
import { createVesselScene, disposePresentation } from '../rendering/vesselScene';
import './Cylinder.css';
import DimensionOverlay from './DimensionOverlay';
import { getDimensionLayout } from '../utils/dimensionLayout';
import { createTechnicalStippleMaterial } from '../rendering/technicalStippleMaterial';

const Cylinder = ({
  derivedGeometry,
  diameter,
  height,
  thickness,
  rimRadius = 0,
  strokeColor,
  renderMode = 'wireframe',
  technicalGrainIntensity = 1,
  technicalGrainScale = 0.8,
  technicalStippleDensity = 4,
  technicalShadingStrength = 1,
  showFillLine = false,
  showDimensions = false,
  onDimensionsChange,
  fillLine = null,
  roughness,
  zoom = 1,
  customProfile = null, sectionKind, preserveDraftView = false,
  opacity = 0.8,
  metalness = 0.1,
  materialRoughness = 0.8,
  flatShading = false
}) => {
  const fillY = fillLine?.y, fillRadius = fillLine?.radius;
  const mountRef = useRef(null);
  const dimensionOverlayRef = useRef(null);
  const dimensionsVisibleRef = useRef(showDimensions);
  dimensionsVisibleRef.current = showDimensions;
  const runtimeRef = useRef(null);
  const currentFrameRef = useRef(null);
  const adapted = useMemo(() => derivedGeometry === undefined ? null : prepareDerivedGeometry(derivedGeometry), [derivedGeometry]);
  const physicalHeight = adapted ? adapted.measurements?.height ?? 0 : height;
  const physicalDiameter = adapted ? adapted.measurements?.diameter ?? 0 : diameter;
  const viewSettings = useRef({ zoom, preserveDraftView });
  viewSettings.current = { zoom, preserveDraftView };

  useEffect(() => {
    const mount = mountRef.current;
    const runtime = createVesselScene(mount, (camera, presentation) => {
      if (!dimensionsVisibleRef.current || !presentation?.dimensions) return;
      camera.updateMatrixWorld();
      const d = presentation.dimensions;
      dimensionOverlayRef.current?.update(getDimensionLayout(camera, d.bounds, d.height, d.diameter,
        d.widestY, mount.clientWidth, mount.clientHeight, d.centerY));
    });
    runtimeRef.current = runtime;
    return () => { runtime.dispose(); runtimeRef.current = null; };
  }, []);

  useEffect(() => {
    const runtime = runtimeRef.current;
    const mount = mountRef.current;
    if (!runtime || !mount || (adapted && !adapted.available)) return;
    const { scene, camera, renderer } = runtime;
    const group = new THREE.Group();
    let points = [];
    let outlineComposer = null;
    let outlinePass = null;

    if (adapted) {
      points = adapted.points.map(point => new THREE.Vector2(point.x, point.y));
    } else {
      if (customProfile && customProfile.length > 0) {
        console.log('Using custom profile with', customProfile.length, 'points:', customProfile);
        // Use imported SVG profile
        try {
          const validProfile = sectionKind === 'complete-exterior' ? customProfile : customProfile
            .filter(point => point && typeof point.x === 'number' && typeof point.y === 'number')
            .map(point => ({ x: Math.abs(point.x), y: point.y }));

          console.log('Converted profile points:', validProfile);

          if (validProfile.length > 0) {
            points = createCustomCupLatheProfile(validProfile, height, diameter, thickness, rimRadius, sectionKind)
              .map(point => new THREE.Vector2(point.x, point.y));
            console.log('After validation:', points);
          } else {
            throw new Error('No valid points in custom profile');
          }
        } catch (error) {
          console.warn('Invalid custom profile, using default:', error);
          points = createDefaultProfile();
        }
      } else {
        console.log('No custom profile, using default');
        points = createDefaultProfile();
      }

      // Validate that all points are proper THREE.Vector2 objects
      const validPoints = points.filter(point =>
        point instanceof THREE.Vector2 &&
        typeof point.x === 'number' &&
        typeof point.y === 'number' &&
        !isNaN(point.x) && !isNaN(point.y)
      );

      console.log('Valid points for LatheGeometry:', validPoints);

      if (validPoints.length < 3) {
        console.warn('Not enough valid points, using default profile');
        points = createDefaultProfile();
      } else {
        points = validPoints;
      }

      console.log('Final points passed to LatheGeometry:', points.map(p => `(${p.x}, ${p.y})`));

      // Hard-cap profile density to avoid huge vertical face counts
      const MAX_PROFILE_POINTS = 400; // adjust as needed (lower => fewer vertical faces)
      if (sectionKind !== 'complete-exterior' && points.length > MAX_PROFILE_POINTS) {
        const decimated = [];
        for (let i = 0; i < MAX_PROFILE_POINTS; i++) {
          const idx = Math.round((i / (MAX_PROFILE_POINTS - 1)) * (points.length - 1));
          decimated.push(points[idx]);
        }
        points = decimated;
        console.warn(`[Lathe] Decimated profile to ${points.length} points`);
      }

    }

    // Before creating LatheGeometry (right above new THREE.LatheGeometry)
    const MAX_VERTS = 160000;       // was 80000
    let radialSegments = 64;        // was 32/48/128 depending on your last edit
    let estVerts = (points?.length || 0) * radialSegments;
    if (estVerts > MAX_VERTS && points?.length) {
      radialSegments = Math.max(12, Math.floor(MAX_VERTS / points.length));
    }

    // Create geometry using LatheGeometry
    const ordered = adapted ? adapted.ordered : sectionKind === 'complete-exterior';
    const geometry = ordered ? createOrderedLatheGeometry(adapted?.boundary || points, radialSegments) : new THREE.LatheGeometry(points, radialSegments);
    const centerY = adapted ? adapted.frame.centerY : height / 2;
    geometry.translate(0, -centerY, 0);
    const visibleFillLine = adapted?.ordered ? null : adapted?.fillLine ?? { y: fillY, radius: fillRadius };

    if (showFillLine && visibleFillLine?.radius > 0) {
      const radius = Math.max(0, visibleFillLine.radius - 0.05);
      const ringPoints = [];
      for (let i = 0; i < 128; i++) {
        const angle = (i / 128) * Math.PI * 2;
        ringPoints.push(new THREE.Vector3(
          radius * Math.cos(angle),
          visibleFillLine.y - centerY,
          radius * Math.sin(angle)
        ));
      }
      const ringGeometry = new THREE.BufferGeometry().setFromPoints(ringPoints);
      const ringMaterial = new THREE.LineBasicMaterial({
        color: strokeColor || 0x363636,
        transparent: opacity < 1,
        opacity
      });
      group.add(new THREE.LineLoop(ringGeometry, ringMaterial));
    }

    // Add surface roughness using deterministic noise
    if (roughness > 0) {
      const positionAttribute = geometry.getAttribute('position');
      const vertex = new THREE.Vector3();

      for (let i = 0; i < positionAttribute.count; i++) {
        vertex.fromBufferAttribute(positionAttribute, i);

        const seed = i * 0.1;
        const noise1 = Math.sin(seed * 12.9898) * 43758.5453;
        const noise2 = Math.sin(seed * 78.233) * 43758.5453;
        const noise3 = Math.sin(seed * 39.346) * 43758.5453;

        const noiseX = (noise1 - Math.floor(noise1) - 0.5) * roughness;
        const noiseZ = (noise2 - Math.floor(noise2) - 0.5) * roughness;
        const noiseY = (noise3 - Math.floor(noise3) - 0.5) * roughness * 0.5;

        vertex.x += vertex.x * noiseX;
        vertex.z += vertex.z * noiseZ;
        vertex.y += noiseY;

        positionAttribute.setXYZ(i, vertex.x, vertex.y, vertex.z);
      }

      positionAttribute.needsUpdate = true;
      geometry.computeVertexNormals();
    }

    geometry.computeBoundingBox();
    const widestPoint = points.reduce((widest, point) => point.x > widest.x ? point : widest, points[0]);
    const widestY = (adapted ? adapted.widestY : widestPoint.y) - centerY;

    if (renderMode === 'surface') {
      const material = new THREE.MeshStandardMaterial({
        color: strokeColor || 0x888888,
        metalness: metalness,
        roughness: materialRoughness,
        side: THREE.DoubleSide,
        transparent: opacity < 1,
        opacity: opacity,
        flatShading: flatShading,
      });
      const mesh = new THREE.Mesh(geometry, material);
      group.add(mesh);
    } else if (renderMode === 'technical') {
      const technicalMesh = new THREE.Mesh(geometry, createTechnicalStippleMaterial({
        height: physicalHeight, diameter: physicalDiameter, dotSize: technicalGrainScale, density: technicalStippleDensity,
        contrast: technicalGrainIntensity, shadingStrength: technicalShadingStrength
      }));

      group.add(technicalMesh);

      const featureEdges = new THREE.EdgesGeometry(geometry, 18);
      group.add(new THREE.LineSegments(featureEdges, new THREE.LineBasicMaterial({
        color: strokeColor || 0x363636,
        transparent: opacity < 1,
        opacity: opacity
      })));

      outlineComposer = new EffectComposer(renderer);
      outlineComposer.addPass(new RenderPass(scene, camera));
      outlinePass = new OutlinePass(
        new THREE.Vector2(mount.clientWidth, mount.clientHeight),
        scene,
        camera,
        [technicalMesh]
      );
      outlinePass.edgeStrength = 2;
      outlinePass.edgeThickness = 1;
      outlinePass.edgeGlow = 0;
      outlinePass.visibleEdgeColor.set(strokeColor || '#363636');
      outlinePass.hiddenEdgeColor.set('#8b8b8b');
      // With no patternTexture assigned, Three samples its black fallback.
      // The additive pattern term then fills the vessel with white, hiding the
      // surface colour underneath. Keep this disabled for surface stippling.
      outlinePass.usePatternTexture = false;
      outlineComposer.addPass(outlinePass);
      outlineComposer.addPass(new OutputPass());
    } else {
      const edges = new THREE.EdgesGeometry(geometry);
      const material = new THREE.LineBasicMaterial({
        color: strokeColor || 0x000000,
        linewidth: 1
      });
      const wireframe = new THREE.LineSegments(edges, material);
      group.add(wireframe);
    }

    const drawableBox = geometry.boundingBox;
    const frame = adapted ? {
      height: drawableBox.max.y - drawableBox.min.y,
      diameter: 2 * Math.max(Math.abs(drawableBox.min.x), Math.abs(drawableBox.max.x), Math.abs(drawableBox.min.z), Math.abs(drawableBox.max.z))
    } : { height, diameter };
    const dimensionBounds = adapted ? new THREE.Box3(
      new THREE.Vector3(-physicalDiameter / 2, adapted.exteriorMinY - centerY, -physicalDiameter / 2),
      new THREE.Vector3(physicalDiameter / 2, adapted.exteriorMinY + physicalHeight - centerY, physicalDiameter / 2)
    ) : drawableBox;
    let disposed = false;
    const presentation = {
      group, composer: outlineComposer, frame, ordered,
      dimensions: (!adapted || adapted.measurements) ? { bounds: dimensionBounds, height: physicalHeight, diameter: physicalDiameter,
        widestY, centerY: adapted ? adapted.exteriorMinY + physicalHeight / 2 - centerY : 0 } : null,
      dispose() {
        if (disposed) return;
        disposed = true;
        disposePresentation(group, [geometry], outlineComposer);
      }
    };
    runtime.setPresentation(presentation);
    runtime.setFraming({ ...frame, ordered, ...viewSettings.current });
    currentFrameRef.current = { ...frame, ordered };
    return () => { runtime.clearPresentation(presentation); currentFrameRef.current = null; };

    function createDefaultProfile() {
      return createDefaultCupProfile(height, diameter, thickness, rimRadius).points
        .map(point => new THREE.Vector2(point.x, point.y));
    }

  }, [diameter, height, thickness, rimRadius, strokeColor, renderMode, technicalGrainIntensity, technicalGrainScale, technicalStippleDensity, technicalShadingStrength, roughness, customProfile, sectionKind, adapted, physicalHeight, physicalDiameter, opacity, metalness, materialRoughness, flatShading, showFillLine, fillY, fillRadius]);

  useEffect(() => {
    if (currentFrameRef.current) runtimeRef.current?.setFraming({ ...currentFrameRef.current, zoom, preserveDraftView });
  }, [zoom, preserveDraftView]);

  return (
    <div className="vessel-viewport">
      <div ref={mountRef} className="vessel-canvas" />
      <DimensionOverlay ref={dimensionOverlayRef} height={physicalHeight} diameter={physicalDiameter} visible={showDimensions && (!adapted || !!adapted.measurements)} />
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
};

export default Cylinder;

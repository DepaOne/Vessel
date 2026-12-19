import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import React, { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass';
import { createDefaultCupProfile } from '../utils/defaultCupProfile';
import { createCustomCupLatheProfile } from '../utils/customProfileCapacity';
import { configureVesselCamera, setVesselCameraView } from '../utils/cameraView';
import './Cylinder.css';
import DimensionOverlay from './DimensionOverlay';
import { getDimensionLayout } from '../utils/dimensionLayout';
import { createTechnicalStippleMaterial } from '../rendering/technicalStippleMaterial';

const Cylinder = ({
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
  const mountRef = useRef(null);
  const dimensionOverlayRef = useRef(null);
  const dimensionsVisibleRef = useRef(showDimensions);
  dimensionsVisibleRef.current = showDimensions;
  const rendererRef = useRef(null);
  const rafRef = useRef(0); // track animation frame
  const cameraViewRef = useRef(null);
  const viewControlRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    console.log('Cylinder useEffect - customProfile:', customProfile);



    // Scene, Camera, Renderer
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight), 0.1, 1000);
    const renderer = rendererRef.current || new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance"
    });
    rendererRef.current = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    // Add this line to update camera aspect ratio:
    camera.aspect = Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight);
    camera.updateProjectionMatrix();

    // Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.25;

    // Keep all orbit gestures anchored to the centred vessel.
    controls.enablePan = false;
    controls.minPolarAngle = 0.001;
    controls.maxPolarAngle = sectionKind === 'complete-exterior' ? Math.PI - .001 : Math.PI / 2;
    controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
    let framing = configureVesselCamera(camera, controls, {
      height, diameter, zoom, savedView: cameraViewRef.current,
      preserveVisualScale: true, preserveDraftView
    });
    viewControlRef.current = view => setVesselCameraView(camera, controls, framing, view);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
    directionalLight.position.set(0, height, Math.max(diameter, height));
    scene.add(directionalLight);

    let points = [];
    let outlineComposer = null;
    let outlinePass = null;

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

    // Before creating LatheGeometry (right above new THREE.LatheGeometry)
    const MAX_VERTS = 160000;       // was 80000
    let radialSegments = 64;        // was 32/48/128 depending on your last edit
    let estVerts = (points?.length || 0) * radialSegments;
    if (estVerts > MAX_VERTS && points?.length) {
      radialSegments = Math.max(12, Math.floor(MAX_VERTS / points.length));
    }

    // Create geometry using LatheGeometry
    const geometry = sectionKind === 'complete-exterior' ? createOrderedLatheGeometry(points, radialSegments) : new THREE.LatheGeometry(points, radialSegments);
    geometry.translate(0, -height / 2, 0);

    if (showFillLine && fillLine?.radius > 0) {
      const radius = Math.max(0, fillLine.radius - 0.05);
      const ringPoints = [];
      for (let i = 0; i < 128; i++) {
        const angle = (i / 128) * Math.PI * 2;
        ringPoints.push(new THREE.Vector3(
          radius * Math.cos(angle),
          fillLine.y - height / 2,
          radius * Math.sin(angle)
        ));
      }
      const ringGeometry = new THREE.BufferGeometry().setFromPoints(ringPoints);
      const ringMaterial = new THREE.LineBasicMaterial({
        color: strokeColor || 0x363636,
        transparent: opacity < 1,
        opacity
      });
      scene.add(new THREE.LineLoop(ringGeometry, ringMaterial));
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
    const widestY = widestPoint.y - height / 2;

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
      scene.add(mesh);
    } else if (renderMode === 'technical') {
      const technicalMesh = new THREE.Mesh(geometry, createTechnicalStippleMaterial({
        height, diameter, dotSize: technicalGrainScale, density: technicalStippleDensity,
        contrast: technicalGrainIntensity, shadingStrength: technicalShadingStrength
      }));

      scene.add(technicalMesh);

      const featureEdges = new THREE.EdgesGeometry(geometry, 18);
      scene.add(new THREE.LineSegments(featureEdges, new THREE.LineBasicMaterial({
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
      scene.add(wireframe);
    }

    const resize = () => {
      const width = mount.clientWidth, viewportHeight = mount.clientHeight;
      if (!width || !viewportHeight) return;
      const savedView = {
        offset: camera.position.clone().sub(controls.target).toArray(),
        fitDistance: framing.distance,
        zoom
      };
      camera.aspect = width / viewportHeight;
      framing = configureVesselCamera(camera, controls, { height, diameter, zoom, savedView, preserveDraftView });
      renderer.setSize(width, viewportHeight);
      outlineComposer?.setSize(width, viewportHeight);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    // Animation Loop
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate); // store id
      controls.update();
      if (dimensionsVisibleRef.current) {
        camera.updateMatrixWorld();
        dimensionOverlayRef.current?.update(getDimensionLayout(
          camera, geometry.boundingBox, height, diameter, widestY, mount.clientWidth, mount.clientHeight
        ));
      }
      if (outlineComposer) outlineComposer.render();
      else renderer.render(scene, camera);
    };
    animate();

    // Cleanup
    return () => {
      cameraViewRef.current = {
        offset: camera.position.clone().sub(controls.target).toArray(),
        fitDistance: framing.distance,
        zoom,
        dimensions: { height, diameter }
      };
      cancelAnimationFrame(rafRef.current); // stop loop
      rafRef.current = 0;
      outlinePass?.dispose?.();
      outlineComposer?.dispose();
      observer.disconnect();
      controls.dispose();
      viewControlRef.current = null;
      scene.traverse(object => {
        object.geometry?.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => material?.dispose());
      });
    };

    function createDefaultProfile() {
      return createDefaultCupProfile(height, diameter, thickness, rimRadius).points
        .map(point => new THREE.Vector2(point.x, point.y));
    }

  }, [diameter, height, thickness, rimRadius, strokeColor, renderMode, technicalGrainIntensity, technicalGrainScale, technicalStippleDensity, technicalShadingStrength, roughness, zoom, customProfile, sectionKind, preserveDraftView, opacity, metalness, materialRoughness, flatShading, showFillLine, fillLine?.y, fillLine?.radius]);

  useEffect(() => () => {
    const renderer = rendererRef.current;
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer?.domElement.remove();
    rendererRef.current = null;
  }, []);

  return (
    <div className="vessel-viewport">
      <div ref={mountRef} className="vessel-canvas" />
      <DimensionOverlay ref={dimensionOverlayRef} height={height} diameter={diameter} visible={showDimensions} />
      <div className="camera-controls" role="group" aria-label="Camera view">
        <button onClick={() => viewControlRef.current?.('default')} title="Return to the default viewpoint">Default</button>
        <button onClick={() => viewControlRef.current?.('top')} title="Look down into the vessel">Top</button>
        <button onClick={() => viewControlRef.current?.('fit')} title="Fit the whole vessel while keeping the viewing angle">Fit</button>
        <button className="dimension-toggle" aria-pressed={showDimensions} onClick={() => onDimensionsChange?.(!showDimensions)}>
          {showDimensions ? 'Hide dimensions' : 'Show dimensions'}
        </button>
      </div>
    </div>
  );
};

export default Cylinder;

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass';
import { createTechnicalStippleMaterial, updateStippleScale } from './technicalStippleMaterial';
import { disposePresentation } from './vesselScene';

function addOutline(presentation, { scene, camera, renderer }, mount, mesh, strokeColor) {
  const composer = presentation.composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const outline = new OutlinePass(new THREE.Vector2(mount.clientWidth, mount.clientHeight), scene, camera, [mesh]);
  outline.edgeStrength = 2;
  outline.edgeThickness = 1;
  outline.edgeGlow = 0;
  outline.visibleEdgeColor.set(strokeColor || '#363636');
  outline.hiddenEdgeColor.set('#8b8b8b');
  // With no pattern texture, the additive pattern term hides the stippling.
  outline.usePatternTexture = false;
  composer.addPass(outline);
  composer.addPass(new OutputPass());
  return outline;
}

function fillGeometry(line, centerY) {
  const radius = Math.max(0, line.radius - 0.05);
  const points = [];
  for (let i = 0; i < 128; i++) {
    const angle = (i / 128) * Math.PI * 2;
    points.push(new THREE.Vector3(radius * Math.cos(angle), line.y - centerY, radius * Math.sin(angle)));
  }
  return new THREE.BufferGeometry().setFromPoints(points);
}

// Main-thread styling shared by the existing viewport and the isolated
// prepared path. With a stable style only buffers and scale uniforms change.
// Keep the mesh instance selected by OutlinePass and all render targets live.
export function createVesselPresentation(runtime, mount, {
  renderMode, strokeColor, technicalGrainIntensity = 1, technicalGrainScale = 0.8,
  technicalStippleDensity = 4, technicalShadingStrength = 1, opacity = 0.8, metalness = 0.1,
  materialRoughness = 0.8, flatShading = false
}, initial) {
  const group = new THREE.Group();
  const ink = () => new THREE.LineBasicMaterial({ color: strokeColor || 0x363636, transparent: opacity < 1, opacity });
  const technical = renderMode === 'technical';
  let disposed = false, base = null, mesh = null, lines = null, ring = null, outline = null;

  const presentation = {
    group, composer: null, replace,
    setTechnicalColors(stroke, fill, stipple) {
      if (!technical) return;
      outline.visibleEdgeColor.set(stroke);
      lines?.material.color.set(stroke);
      ring?.material.color.set(stroke);
      mesh.material.uniforms.uFillColor.value.set(fill);
      mesh.material.uniforms.uStippleColor.value.set(stipple);
    },
    setFillVisible(visible) { if (ring) ring.visible = visible; },
    dispose() {
      if (disposed) return;
      disposed = true;
      disposePresentation(group, base ? [base] : [], presentation.composer);
    }
  };

  function replace({ geometry, edges, frame, ordered, dimensions, shaderScale, centerY, fillLine }) {
    base?.dispose();
    base = geometry;
    Object.assign(presentation, { frame, ordered, dimensions });
    if (ring) {
      group.remove(ring);
      ring.geometry.dispose();
      ring.material.dispose();
      ring = null;
    }
    if (fillLine?.radius > 0) {
      ring = new THREE.LineLoop(fillGeometry(fillLine, centerY), ink());
      group.add(ring);
    }
    if (mesh) {
      mesh.geometry = geometry;
      if (technical) updateStippleScale(mesh.material.uniforms, shaderScale, technicalGrainScale);
    } else if (renderMode === 'surface') {
      mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color: strokeColor || 0x888888, metalness, roughness: materialRoughness,
        side: THREE.DoubleSide, transparent: opacity < 1, opacity, flatShading
      }));
      group.add(mesh);
    } else if (technical) {
      mesh = new THREE.Mesh(geometry, createTechnicalStippleMaterial({
        ...shaderScale, dotSize: technicalGrainScale, density: technicalStippleDensity,
        contrast: technicalGrainIntensity, shadingStrength: technicalShadingStrength
      }));
      group.add(mesh);
      outline = addOutline(presentation, runtime, mount, mesh, strokeColor);
    }
    if (lines) {
      lines.geometry.dispose();
      lines.geometry = edges;
    } else if (edges) {
      const material = technical ? ink() : new THREE.LineBasicMaterial({ color: strokeColor || 0x000000, linewidth: 1 });
      lines = new THREE.LineSegments(edges, material);
      group.add(lines);
    }
  }

  try { replace(initial); }
  catch (error) { presentation.dispose(); throw error; }
  return presentation;
}

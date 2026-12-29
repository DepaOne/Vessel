import * as THREE from 'three';
import { defaultSolidPiece, getSolidPiece } from '../domain/solidAppearance';
import { defaultLighting } from '../domain/solidLooks';
import { createSolidLens } from './solidLens';
import { groundFragment, groundVertex, solidFragment, solidVertex } from './solidShaders';

const finishes = ['porcelain', 'red-oxide', 'charcoal', 'warm-white', 'terracotta', 'custom'];
const fallbackColors = [0xd0cdc7, 0xc43202, 0x2b2a29, 0xddc9a9, 0xb55f3d];
const presets = {
  studio: [0, 0xf2f1ed], daylight: [1, 0xf3f5f6], gallery: [2, 0x252524]
};

function srgb(target, hex) {
  target.set((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

function shader(name, uniforms, vertexShader, fragmentShader, options) {
  return new THREE.ShaderMaterial({
    name, uniforms, vertexShader, fragmentShader, glslVersion: THREE.GLSL3,
    toneMapped: false, ...options
  });
}

// The vessel and its contact receiver share a light direction and physical
// size. The scene's existing renderer, projection and orbit controls stay live.
export function createSolidSurface(group, geometry) {
  const background = new THREE.Color();
  const uniforms = {
    sizeMM: { value: new THREE.Vector3() }, bottom: { value: 0 }, cavity: { value: 0 },
    lightRotation: { value: new THREE.Vector2(1, 0) }, lighting: { value: 0 },
    paper: { value: new THREE.Vector3() }, exposure: { value: 0 },
    elevation: { value: 0 }, wheelAmount: { value: 0 },
    tone: { value: new THREE.Vector4(1, 0, 0, 0) }, grade: { value: new THREE.Vector2(0, 1) },
    finish: { value: 0 }, tint: { value: new THREE.Vector3() }, grain: { value: 1 },
    particleParams: { value: new THREE.Vector2() }
  };
  const view = new THREE.Vector3();
  let receiver, degraded = false, shadows = true, color = fallbackColors[0];
  let lens, fillLine, blurPx = 0;
  const mesh = new THREE.Mesh(geometry, null);
  group.add(mesh);

  // The group owns mesh and receiver resources. The full-screen passes
  // live outside it, and must also be released if shader linking fails.
  function dispose() {
    lens?.dispose();
    lens = null;
  }

  function fallback() {
    if (degraded) return;
    degraded = true;
    dispose();
    const side = mesh.material?.side ?? THREE.DoubleSide;
    mesh.material?.dispose();
    mesh.material = new THREE.MeshStandardMaterial({ color, side, roughness: .93 });
    if (receiver) {
      group.remove(receiver);
      receiver.geometry.dispose();
      receiver.material.dispose();
      receiver = null;
    }
  }
  try {
    mesh.material = shader('Ware matte ceramic', uniforms, solidVertex, solidFragment, { side: THREE.DoubleSide });
    const ground = shader('Ware contact shadow', uniforms, groundVertex, groundFragment, { depthWrite: false });
    receiver = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ground);
    receiver.rotation.x = -Math.PI / 2;
    receiver.renderOrder = -1;
    group.add(receiver);
  } catch {
    fallback();
  }

  function replace(meta, exteriorOnly, ring) {
    fillLine = ring;
    // Looking through an open exterior should reveal the background. The
    // reverse of the outer wall and underside are not an inner lining.
    const side = exteriorOnly ? THREE.FrontSide : THREE.DoubleSide;
    if (mesh.material.side !== side) {
      mesh.material.side = side;
      mesh.material.needsUpdate = true;
    }
    const radius = Math.max(.001, meta?.radius || .001);
    const height = Math.max(.001, meta?.height || .001);
    const bottom = meta?.bottom ?? -height / 2;
    const foot = THREE.MathUtils.clamp(meta?.foot || 0, 0, radius);
    uniforms.sizeMM.value.set(radius, height, foot);
    uniforms.bottom.value = bottom;
    uniforms.cavity.value = meta?.cavity ?? 0;
    if (receiver) {
      receiver.scale.set(2.1 * radius, 2.1 * radius, 1);
      receiver.position.y = bottom - Math.min(.01, .0001 * height);
      receiver.visible = shadows && foot > 0;
    }
  }

  function update(appearance = defaultSolidPiece, settings) {
    const piece = getSolidPiece(appearance);
    const lighting = { ...defaultLighting, ...settings };
    const [index, paper] = presets[lighting.preset] ?? presets.studio;
    const angle = THREE.MathUtils.degToRad(lighting.direction);
    uniforms.lightRotation.value.set(Math.cos(angle), Math.sin(angle));
    uniforms.exposure.value = lighting.exposure;
    uniforms.tone.value.set(lighting.contrast, lighting.shadowLift, lighting.haze, lighting.lightSoftness)
      .multiplyScalar(.01);
    uniforms.grade.value.set(lighting.highlightRollOff, lighting.saturation).multiplyScalar(.01);
    uniforms.wheelAmount.value = piece.wheelMarks / 100;
    blurPx = lighting.blurPx;
    uniforms.lighting.value = index;
    background.setHex(paper);
    srgb(uniforms.paper.value, paper);
    const finish = finishes.indexOf(piece.finish);
    const custom = parseInt(piece.customColor.slice(1), 16);
    color = fallbackColors[finish] ?? custom;
    if (degraded) mesh.material.color.setHex(color);
    uniforms.finish.value = finish;
    srgb(uniforms.tint.value, custom);
    uniforms.grain.value = piece.grainStrength;
    uniforms.particleParams.value.set(piece.particleSize, piece.particleDensity);
    shadows = lighting.shadows !== false;
    if (receiver) receiver.visible = shadows && uniforms.sizeMM.value.z > 0;
  }

  // Three reports WebGL link failures through its debug callback, even
  // when render() itself doesn't throw. Scope that callback to this draw and
  // retry with the same geometry before the failed frame reaches the user.
  let failed = false;
  const markFailure = () => { failed = true; };
  function draw(renderer, scene, camera) {
    const debug = renderer.debug;
    if (degraded) return renderer.render(scene, camera);
    // OrbitControls points down the camera's local -Z axis, even after a pan.
    view.set(0, 0, 1).applyQuaternion(camera.quaternion);
    uniforms.elevation.value = Math.asin(THREE.MathUtils.clamp(view.y, -1, 1));
    const previous = debug?.onShaderError;
    if (debug) debug.onShaderError = markFailure;
    try {
      if (blurPx > 0) {
        lens ??= createSolidLens();
        lens.draw(renderer, scene, camera, blurPx, fillLine);
      } else renderer.render(scene, camera);
    } catch (error) {
      if (!failed && !/shader|linkProgram/i.test(error.message)) throw error;
      failed = true;
    } finally {
      if (debug) debug.onShaderError = previous;
    }
    if (failed) {
      fallback();
      renderer.render(scene, camera);
    }
  }

  return { mesh, background, replace, update, draw, dispose, get degraded() { return degraded; } };
}

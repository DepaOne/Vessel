import * as THREE from 'three';

// Combine adjacent Gaussian taps into one bilinear sample per side.
export function lensKernel(sigma) {
  const taps = new Float32Array(28);
  if (!(sigma > 0)) return { taps, pairs: 0, weight: 1 };
  const pairs = Math.min(14, Math.ceil(sigma * 1.5));
  const value = i => Math.exp(-.5 * (i / sigma) ** 2);
  let total = 1;
  for (let k = 0; k < pairs; k++) {
    const i = 2 * k + 1, x = value(i), y = value(i + 1), z = x + y;
    taps[2 * k] = i + (z > 0 ? y / z : 0);
    taps[2 * k + 1] = z;
    total += 2 * z;
  }
  for (let i = 1; i < 2 * pairs; i += 2) taps[i] /= total;
  return { taps, pairs, weight: 1 / total };
}

const vertexShader = `
  in vec3 position;
  out vec2 uv;
  void main() {
    uv = .5 * position.xy + .5;
    gl_Position = vec4(position, 1.);
  }
`;

const fragmentShader = `
  precision highp float;
  uniform highp sampler2D frame;
  uniform vec2 axis;
  uniform int pairs;
  uniform float weight;
  uniform vec2 taps[14];
  in vec2 uv;
  out vec4 frag;
  void main() {
    vec3 c = texture(frame, uv).rgb * weight;
    for (int i = 0; i < 14; i++) {
      if (i >= pairs) break;
      vec2 delta = taps[i].x * axis;
      c += taps[i].y * (texture(frame, uv - delta).rgb + texture(frame, uv + delta).rgb);
    }
    frag = vec4(c, 1.);
  }
`;

// The ceramic and shadow shaders already emit display sRGB. Keep those
// numbers unchanged in the textures, through filtering and on the canvas.
function target(depthBuffer) {
  return new THREE.WebGLRenderTarget(1, 1, {
    colorSpace: THREE.NoColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer, resolveDepthBuffer: false, samples: depthBuffer ? 2 : 0
  });
}

export function createSolidLens() {
  const source = target(true), horizontal = target(false);
  const css = new THREE.Vector2(), buffer = new THREE.Vector2(), paper = new THREE.Color();
  const eye = new THREE.Camera();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = {
    frame: { value: null }, axis: { value: new THREE.Vector2() },
    pairs: { value: 0 }, weight: { value: 1 }, taps: { value: null }
  };
  const material = new THREE.RawShaderMaterial({
    name: 'Ware Solid lens', glslVersion: THREE.GLSL3, uniforms, vertexShader, fragmentShader,
    toneMapped: false, depthTest: false, depthWrite: false, blending: THREE.NoBlending
  });
  const triangle = new THREE.Mesh(geometry, material);
  triangle.frustumCulled = false;
  let vertical, sigma, kernel, depthOnly;

  function draw(renderer, scene, camera, blurPx, ring) {
    if (!(blurPx > 0)) return renderer.render(scene, camera);
    renderer.getSize(css);
    if (css.x < 1 || css.y < 1) return renderer.render(scene, camera);
    // A quarter CSS pixel needs at least two samples per CSS pixel even
    // on a 1x screen. Bound oversized windows and use the actual density.
    const limit = renderer.capabilities.maxTextureSize;
    const scale = Math.min(2, limit / Math.max(css.x, css.y), 4096 / Math.sqrt(css.x * css.y));
    const w = Math.max(1, Math.floor(css.x * scale)), h = Math.max(1, Math.floor(css.y * scale));
    source.setSize(w, h);
    horizontal.setSize(w, h);
    const next = blurPx * w / css.x;
    if (sigma !== next) {
      sigma = next;
      kernel = lensKernel(sigma);
      uniforms.taps.value = kernel.taps;
    }
    const previous = renderer.getRenderTarget();
    const background = scene.background;
    const showFill = ring?.visible;
    const override = scene.overrideMaterial, autoClear = renderer.autoClear;
    if (previous) buffer.set(previous.width, previous.height);
    else renderer.getDrawingBufferSize(buffer);
    const resolve = w !== buffer.x || h !== buffer.y;
    try {
      if (showFill) ring.visible = false;
      renderer.setRenderTarget(source);
      // Three converts the clear colour for screen draws only. Give the
      // offscreen clear the identical values used by the shadow shader.
      if (background?.isColor) scene.background = paper.copyLinearToSRGB(background);
      renderer.render(scene, camera);
      uniforms.frame.value = source.texture;
      uniforms.pairs.value = kernel.pairs;
      uniforms.weight.value = kernel.weight;
      uniforms.axis.value.set(1 / w, 0);
      renderer.setRenderTarget(horizontal);
      renderer.render(triangle, eye);

      // Evaluate both axes at texel centres. Downsampling between taps
      // would change the fractional Gaussian on a lower density canvas.
      if (resolve) {
        vertical ??= target(false);
        vertical.setSize(w, h);
      }
      uniforms.frame.value = horizontal.texture;
      uniforms.axis.value.set(0, 1 / h);
      renderer.setRenderTarget(resolve ? vertical : previous);
      renderer.render(triangle, eye);
      if (resolve) {
        uniforms.frame.value = vertical.texture;
        uniforms.pairs.value = 0;
        uniforms.weight.value = 1;
        renderer.setRenderTarget(previous);
        renderer.render(triangle, eye);
      }
      if (showFill) {
        // The legacy fill line is a 3D overlay. Restore only vessel depth
        // at output resolution so the sharp line stays behind the wall.
        depthOnly ??= new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
        renderer.autoClear = false;
        scene.background = null;
        scene.overrideMaterial = depthOnly;
        renderer.render(scene, camera);
        ring.visible = true;
        renderer.render(ring, camera);
      }
    } finally {
      if (showFill) {
        ring.visible = true;
        renderer.autoClear = autoClear;
        scene.overrideMaterial = override;
      }
      scene.background = background;
      if (renderer.getRenderTarget() !== previous) renderer.setRenderTarget(previous);
    }
  }

  return {
    draw,
    dispose() {
      source.dispose();
      horizontal.dispose();
      vertical?.dispose();
      depthOnly?.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}

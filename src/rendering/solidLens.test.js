/** @jest-environment node */
import * as THREE from 'three';
import { createSolidLens, lensKernel } from './solidLens';

test.each([0, .02, .5, 1.8, 6])('paired taps reproduce the normalized discrete Gaussian at sigma %s', sigma => {
  const { weight, pairs, taps } = lensKernel(sigma);
  expect(pairs).toBe(Math.ceil(sigma * 1.5));
  expect(taps).toHaveLength(28);
  let sum = weight;
  for (let i = 0; i < pairs; i++) {
    const j = 2 * i + 1;
    const fraction = taps[2 * i] - j, pair = taps[2 * i + 1];
    expect(pair * (1 - fraction)).toBeCloseTo(weight * Math.exp(-.5 * (j / sigma) ** 2), 6);
    expect(pair * fraction).toBeCloseTo(weight * Math.exp(-.5 * ((j + 1) / sigma) ** 2), 6);
    sum += 2 * pair;
  }
  expect(sum).toBeCloseTo(1, 6);
});

function viewport(density) {
  const lens = createSolidLens(), camera = new THREE.Camera(), scene = new THREE.Scene();
  const background = scene.background = new THREE.Color(0xf2f1ed);
  const css = new THREE.Vector2(640, 417);
  const renders = [];
  let target = null;
  const renderer = {
    capabilities: { maxTextureSize: 8192 },
    getSize: out => out.copy(css),
    getDrawingBufferSize: out => out.copy(css).multiplyScalar(density),
    getRenderTarget: () => target,
    setRenderTarget: jest.fn(next => { target = next; }),
    render(object, eye) {
      if (object === scene) {
        renders.push({ target, eye, paper: object.background.toArray().map(c => Math.round(255 * c)) });
      } else {
        const { frame, axis, pairs, weight, taps } = object.material.uniforms;
        renders.push({ target, object, input: frame.value, axis: axis.value.toArray(), pairs: pairs.value,
          weight: weight.value, taps: taps.value });
      }
    }
  };
  return { scene, background, camera, css, renderer, renders, lens,
    draw: blurPx => lens.draw(renderer, scene, camera, blurPx) };
}

test.each([1, 2])('0.25 CSS px gives a 0.5 pixel kernel on %sx displays', density => {
  const { draw, scene, background, renderer, camera, renders, lens } = viewport(density);
  draw(.25);
  const [source, x, y, resolve] = renders;
  expect(source.eye).toBe(camera);
  expect(source.paper).toEqual([242, 241, 237]);
  expect(scene.background).toBe(background);
  expect(source.target).toMatchObject({ width: 1280, height: 834, depthBuffer: true, samples: 2 });
  expect(source.target.texture).toMatchObject({ colorSpace: THREE.NoColorSpace, generateMipmaps: false,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  expect(x.input).toBe(source.target.texture);
  expect(y.input).toBe(x.target.texture);
  expect(y.target).not.toBe(x.target);
  expect(x.axis).toEqual([1 / 1280, 0]);
  expect(y.axis).toEqual([0, 1 / 834]);
  expect(x.weight).toBeCloseTo(.7865707, 6);
  expect(y.weight).toBe(x.weight);
  expect(y.pairs).toBe(1);
  expect(y.taps).toBe(x.taps);
  expect(renders).toHaveLength(density === 1 ? 4 : 3);
  expect(resolve?.input).toBe(y.target?.texture);
  expect(resolve && [resolve.pairs, resolve.weight]).toEqual(density === 1 ? [0, 1] : undefined);
  expect(renders.at(-1).target).toBeNull();
  expect(renderer.getRenderTarget()).toBeNull();
  lens.dispose();
});

test('zero blur skips both passes and leaves the normal draw alone', () => {
  const { draw, renderer, renders, camera, lens } = viewport(1);
  draw(0);
  expect(renders).toHaveLength(1);
  expect(renders[0].eye).toBe(camera);
  expect(renderer.setRenderTarget).not.toHaveBeenCalled();
  lens.dispose();
});

test('reuses the Solid targets, resizes within device limits and disposes every resource', () => {
  const { draw, css, renderer, renders, lens } = viewport(1);
  draw(.25);
  const [source, x, y] = renders;
  draw(.25);
  expect(renders[5].taps).toBe(x.taps);
  css.set(1800, 900);
  renderer.capabilities.maxTextureSize = 2700;
  draw(3);
  const [resized, first, second] = renders.slice(8);
  expect(resized.target).toBe(source.target);
  expect(first.target).toBe(x.target);
  expect(second.target).toBe(y.target);
  expect(first.object).toBe(x.object);
  expect(first.weight).toBe(lensKernel(4.5).weight);
  expect(first.axis).toEqual([1 / 2700, 0]);
  expect(second.axis).toEqual([0, 1 / 1350]);
  const released = [source.target, x.target, y.target, x.object.geometry, x.object.material]
    .map(resource => jest.spyOn(resource, 'dispose'));
  lens.dispose();
  released.forEach(dispose => expect(dispose).toHaveBeenCalledTimes(1));
});

test('a failed lens pass restores the original framebuffer and scene colour before fallback', () => {
  const { draw, renderer, scene, background, lens } = viewport(2);
  const destination = new THREE.WebGLRenderTarget(1280, 834);
  renderer.setRenderTarget(destination);
  renderer.render = object => { if (object !== scene) throw new Error('shader failure'); };
  expect(() => draw(.25)).toThrow('shader failure');
  expect(scene.background).toBe(background);
  expect(renderer.getRenderTarget()).toBe(destination);
  lens.dispose();
  destination.dispose();
});

test('the visible fill line is composited sharply with depth, and hidden lines cost no extra draws', () => {
  const { lens, scene, camera, renderer, background } = viewport(1);
  const ring = new THREE.LineLoop();
  scene.add(ring);
  renderer.autoClear = true;
  const draws = [];
  renderer.render = object => draws.push({
    object, target: renderer.getRenderTarget(), visible: ring.visible,
    autoClear: renderer.autoClear, override: scene.overrideMaterial
  });
  lens.draw(renderer, scene, camera, .25, ring);
  expect(draws).toHaveLength(6);
  expect(draws[0].object).toBe(scene);
  expect(draws[0].visible).toBe(false);
  expect(draws[4].object).toBe(scene);
  expect(draws[4]).toMatchObject({ target: null, visible: false, autoClear: false });
  expect(draws[4].override).toMatchObject({ colorWrite: false, depthWrite: true });
  expect(draws[5].object).toBe(ring);
  expect(draws[5]).toMatchObject({ target: null, visible: true, autoClear: false });
  const dispose = jest.spyOn(draws[4].override, 'dispose');
  expect(scene.background).toBe(background);
  expect(scene.overrideMaterial).toBeNull();
  expect(renderer.autoClear).toBe(true);
  ring.visible = false;
  draws.length = 0;
  lens.draw(renderer, scene, camera, .25, ring);
  expect(draws).toHaveLength(4);
  expect(ring.visible).toBe(false);
  lens.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

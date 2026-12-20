import { installGrowthRuntime } from '../domain/growth/runtime';

// Emit the locked ESM wrapper and WASM as local assets. Native import keeps
// Emscripten's Node-only dynamic imports out of CRA's browser dependency graph.
export async function loadManifold() {
  const script = new URL('manifold-3d/manifold.js', import.meta.url);
  const binary = new URL('manifold-3d/manifold.wasm', import.meta.url);
  const { default: create } = await import(/* webpackIgnore: true */ script.href);
  const runtime = await create({ locateFile: () => binary.href });
  runtime.setup();
  installGrowthRuntime(runtime);
}

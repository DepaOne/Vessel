/* eslint-env node */
import { installGrowthRuntime } from '../domain/growth/runtime';

// Node 22 loads the installed ESM package in its native realm. CRA's Jest
// transformer otherwise attempts to compile the generated Emscripten loader.
let loading;
export async function installTestGrowth() {
  if (!loading) {
    const load = process.getBuiltinModule('module').createRequire(__filename);
    loading = load('manifold-3d/manifold.js').default().then(runtime => {
      runtime.setup();
      installGrowthRuntime(runtime);
      return runtime;
    });
  }
  return loading;
}

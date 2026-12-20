// Install once, after WASM setup, in the worker that owns all construction.
// No asynchronous startup, cloning or native objects in geometry snapshots.
let installed = null;

export function installGrowthRuntime(runtime) {
  if (typeof runtime?.CrossSection !== 'function') throw new Error('Missing Manifold CrossSection');
  if (installed && installed.CrossSection !== runtime.CrossSection) throw new Error('Manifold already installed');
  installed = Object.freeze({ CrossSection: runtime.CrossSection });
}

export const isGrowthInstalled = () => !!installed;
export const growthRuntime = () => installed;

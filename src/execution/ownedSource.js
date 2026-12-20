import { immutableGeometrySnapshot } from '../domain/geometryOwnership';

// Only privately marked snapshots are trusted. Shallow Object.freeze on a
// caller's profile cannot guarantee immutable points, handles and adjacency.
const owned = new WeakSet();

export function ownSource(profile) {
  if (!profile || typeof profile !== 'object' || owned.has(profile)) return profile;
  const snapshot = immutableGeometrySnapshot(profile);
  owned.add(snapshot);
  return snapshot;
}

// The worker exclusively owns a fresh structured clone. The transport must
// call this only for that copy, never for a main-thread design or history.
export function adoptOwnedSource(profile) {
  function seal(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
    Object.freeze(value);
    Object.values(value).forEach(seal);
  }
  if (profile && typeof profile === 'object') {
    seal(profile);
    owned.add(profile);
  }
  return profile;
}

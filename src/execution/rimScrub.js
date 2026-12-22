// Rounding can put a contact below the floor. On a steep cut a longer
// flat can do the same when reducing roundness. Bracket a failed sample
// with ordinary verified edits. Only the final position is publishable.
const barriers = new Set(['support-boundary', 'below-minimum', 'rim-radius-wall-limit',
  'rim-radius-cap-limit', 'rim-radius-collision', 'clamped-default-rim',
  'Trim exceeds the local wall run', 'Face crosses the terminal exterior',
  'Face touches another material region', 'Horizontal face exceeds the local wall run']);
const ticks = 100000;
const sample = value => Math.min(100, Math.max(0, Number(value.toFixed(5))));

export function createRimScrub() {
  let lowest, highest, peak = 0, trough = 100, target, rejected;
  function input(value) {
    peak = value === 0 ? 0 : Math.max(peak, value);
    trough = value === 100 ? 100 : Math.min(trough, value);
  }
  function begin(start, value, min, max, locked) {
    lowest ??= start;
    highest ??= start;
    rejected = null;
    // A previous confirmation may have tightened a stop in the meantime.
    if (peak > max) value = value === peak ? max : sample(value - (peak - max));
    if (trough < min) value = value === trough ? min : sample(value + (min - trough));
    peak = Math.min(peak, max);
    trough = Math.max(trough, min);
    target = Math.max(min, Math.min(value, max));
    // The worker can be a frame behind. Verify unconfirmed travel to an
    // endpoint even if the last pixel before release reversed direction.
    if (target < lowest && trough < target) return trough;
    return locked && peak > highest ? peak : target;
  }
  function check(value, result) {
    if (result.ok) {
      lowest = Math.min(lowest, value);
      highest = Math.max(highest, value);
      if (rejected == null) return value === target ? {} : { retry: target };
    } else {
      const blocked = barriers.has(result.reason) || result.reason?.startsWith('Face intersects exterior segment ');
      if (!blocked || (value >= lowest && value <= highest)) return {};
      rejected = value;
    }
    const lower = rejected < lowest;
    const limit = lower ? lowest : highest;
    const lo = Math.floor(Math.min(limit, rejected) * ticks + 1e-8);
    const hi = Math.ceil(Math.max(limit, rejected) * ticks - 1e-8);
    if (hi - lo > 1) return { retry: Math.floor((lo + hi) / 2) / ticks };

    const excess = lower ? Math.min(0, trough - limit) : Math.max(0, peak - limit);
    if (lower) trough = limit;
    else peak = limit;
    rejected = null;
    target = lower ? Math.max(limit, sample(target - excess)) : Math.min(limit, sample(target - excess));
    return { limit, lower, excess, retry: result.ok && value === target ? null : target };
  }
  return { input, begin, check };
}

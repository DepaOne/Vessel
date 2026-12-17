// Synthetic straight-sided source; no client geometry.
export const denseProfile = count => Array.from({ length: count }, (_, i) => ({
  x: i === 0 ? 0 : 40,
  y: i < 2 ? 0 : (i - 1) * 100 / (count - 2)
}));

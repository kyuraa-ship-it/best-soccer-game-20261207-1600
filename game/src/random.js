// Deterministic seeded randomness (mulberry32). The simulation keeps its
// generator state inside the match state, so a seed plus an input script
// always replays the same match — that is what the fuzz gate relies on.

export function seedState(seed) {
  const s = (seed >>> 0) || 1;
  return s;
}

export function nextRandom(state) {
  // Advances state.rngState and returns a float in [0, 1).
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomRange(state, min, max) {
  return min + nextRandom(state) * (max - min);
}

export function randomSign(state) {
  return nextRandom(state) < 0.5 ? -1 : 1;
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function distance(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return Math.hypot(dx, dy);
}

export function angleTo(x1, y1, x2, y2) {
  return Math.atan2(y2 - y1, x2 - x1);
}

export function angleDifference(a, b) {
  // Smallest signed difference a-b, wrapped to [-PI, PI].
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

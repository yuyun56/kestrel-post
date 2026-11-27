// random.js — deterministic seeded randomness and gentle value noise.
// The whole archipelago is built from one seed so screenshot scenes and
// repeat sorties always show the same islands.

export function createRng(seed) {
  let state = (seed >>> 0) || 1;
  // mulberry32: small, fast, good enough for terrain decoration.
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    range(min, max) {
      return min + (max - min) * next();
    },
    int(min, max) {
      return Math.floor(min + next() * (max - min + 1));
    },
    pick(list) {
      return list[Math.floor(next() * list.length) % list.length];
    },
    chance(p) {
      return next() < p;
    },
  };
}

// Smooth pseudo-noise from summed sines — cheap rolling variation for
// island outlines and plateau heights without a noise texture.
export function rollingNoise(x, z, seed) {
  const s = seed * 0.137;
  const a = Math.sin(x * 0.011 + s) * Math.cos(z * 0.013 - s);
  const b = Math.sin((x + z) * 0.004 + s * 2.1) * 0.6;
  const c = Math.sin(Math.hypot(x, z) * 0.002 - s) * 0.4;
  return (a + b + c) / 2; // roughly -1..1
}

export function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Smallest signed difference between two headings, in radians.
export function angleDifference(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function degrees(radians) {
  return (radians * 180) / Math.PI;
}

export function radians(deg) {
  return (deg * Math.PI) / 180;
}

// Compass label for a heading in radians (0 = north, clockwise).
export function compassLabel(heading) {
  const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const deg = ((degrees(heading) % 360) + 360) % 360;
  return labels[Math.round(deg / 45) % 8];
}

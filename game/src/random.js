// Seeded random numbers (mulberry32). Every AI decision in a match draws from
// one of these, so a match started with the same seed and the same inputs plays
// out the same way — which is what makes ?shot= screenshots and tests repeatable.

export function makeRng(seed = 1) {
  let s = (seed >>> 0) || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
    /** Roughly bell-shaped in -1..1 (sum of two uniforms), for aim errors. */
    tri: () => next() + next() - 1,
  };
}

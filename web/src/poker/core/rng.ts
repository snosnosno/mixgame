/**
 * Seeded randomness. Every generated problem takes an Rng so the same seed
 * always reproduces the same deal (daily mix, share links, bug reports).
 */

/** Returns a float in [0, 1). Math.random satisfies this type. */
export type Rng = () => number;

/** mulberry32: small, fast 32-bit PRNG (public domain). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32-bit hash: turns a seed string such as "2026-12-05" into a number. */
export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Rng from a seed string or number. Strings are hashed; numbers are used as-is. */
export function createRng(seed: string | number): Rng {
  return mulberry32(typeof seed === "number" ? seed : hashSeed(seed));
}

/** A fresh, shareable seed (8 base-36 characters). */
export function randomSeed(rng: Rng = Math.random): string {
  let out = "";
  for (let i = 0; i < 8; i++) out += Math.floor(rng() * 36).toString(36);
  return out;
}

/** Integer in [0, n). */
export function randomInt(rng: Rng, n: number): number {
  return Math.floor(rng() * n);
}

/** The physics of pitching a card. Distances in cm on the table, x to the right, z towards the dealer. */
export interface Vec {
  x: number;
  z: number;
}
export interface Sample extends Vec {
  /** Milliseconds. */
  t: number;
}
export interface Target<P> extends Vec {
  place: P;
  /** A card let go within this distance is placed here. */
  radius: number;
}

/** Only the last moment of the hand's movement counts: that is the wrist flick. */
const FLICK_MS = 80;
/** Slower than this (cm/s) is setting a card down. Short flicks on the narrow phone table are only 55-65. */
export const PITCH_SPEED = 30;
/** Aim further off than this and no seat was meant. */
const MAX_AIM_OFF = Math.PI / 5;

/** The hand's speed when it let go, cm/s. A hand that stopped before letting go has none. */
export function releaseVelocity(samples: readonly Sample[], now: number): Vec {
  const b = samples.at(-1);
  if (!b || samples.length < 2 || now - b.t > FLICK_MS) return { x: 0, z: 0 };
  // At least the last two points, however far apart a busy phone reported them.
  const a = samples.slice(0, -1).find((s) => now - s.t <= FLICK_MS) ?? samples[samples.length - 2];
  const dt = Math.max(now - a.t, 8) / 1000;
  return { x: (b.x - a.x) / dt, z: (b.z - a.z) / dt };
}

export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z);

/** Where a card pitched from `from` is meant to go: the target closest to the line of the throw. */
export function aimAt<P>(from: Vec, v: Vec, targets: readonly Target<P>[]): Target<P> | null {
  const heading = Math.atan2(v.x, -v.z);
  let best: Target<P> | null = null;
  let off = MAX_AIM_OFF;
  for (const t of targets) {
    const raw = Math.abs(Math.atan2(t.x - from.x, from.z - t.z) - heading);
    const d = Math.min(raw, Math.PI * 2 - raw);
    if (d < off) {
      off = d;
      best = t;
    }
  }
  return best;
}

/** Where a card set down at `p` is placed, or null (back to the deck, not a mistake). */
export function placeAt<P>(p: Vec, targets: readonly Target<P>[]): Target<P> | null {
  const near = targets.filter((t) => distance(p, t) <= t.radius);
  return near.length === 0 ? null : near.reduce((a, b) => (distance(p, a) <= distance(p, b) ? a : b));
}

/** Seconds a card needs to slide `d` cm and stop, starting at `speed` under steady friction. */
export const slideTime = (d: number, speed: number) => (2 * d) / Math.min(Math.max(speed, 130), 380);

/** Share of the way covered at `t` (0-1 of the slide time): fast at first, braking evenly to a stop. */
export const slide = (t: number) => 1 - (1 - Math.min(Math.max(t, 0), 1)) ** 2;

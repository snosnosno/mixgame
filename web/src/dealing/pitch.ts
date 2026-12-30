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
  let best: Target<P> | null = null;
  let off = MAX_AIM_OFF;
  for (const t of targets) {
    const d = offLine(from, v, t);
    if (d < off) {
      off = d;
      best = t;
    }
  }
  return best;
}

const offLine = (from: Vec, v: Vec, to: Vec) => {
  const raw = Math.abs(Math.atan2(to.x - from.x, from.z - to.z) - Math.atan2(v.x, -v.z));
  return Math.min(raw, Math.PI * 2 - raw);
};
/** The card still goes to the seat it is due at when that is up to this many times further off the line of the throw than another. */
const HELP = 3;
/** A card pitched at a seat: roughly right is helped to the seat it is due at, with a word about the throw; at another seat, or at none (`wild`), it is wrong. */
export type Pitch = { place: number; landing: Landing } | { wild: true };

export function pitchAt(from: Vec, v: Vec, seats: readonly Target<unknown>[], due: number | null, tall: boolean): Pitch {
  const offs = seats.map((s) => offLine(from, v, s));
  const near = offs.indexOf(Math.min(...offs));
  if (offs[near] >= MAX_AIM_OFF) return { wild: true };
  const place = due !== null && offs[due] < MAX_AIM_OFF && offs[due] <= offs[near] * HELP ? due : near;
  const at = landing(from, v, seats[place], tall);
  return { place, landing: place === near ? at : { ...at, how: "wide" } };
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

/** Where a pitched card stopped, `miss` cm from the player's place, and what was wrong with the throw. */
export interface Landing extends Vec {
  miss: number;
  how: "good" | "short" | "long" | "wide";
}
/** Within this of the place (cm) the player has the card in front of them. */
const GOOD = 6;
/** The speed (cm/s) that stops after `d` cm. */
const rightSpeed = (d: number) => Math.sqrt(2 * 300 * d);
/**
 * shortcut: a finger on glass is far less exact than a wrist with a card, so only a share of its error is shown.
 * `tall`, `wide`: how much faster than the card itself a finger moves, because a phone shows the table smaller.
 * Set with a pointer script so that flicks of about 1,300 px/s are right; adjust after trying real phones.
 */
const FEEL = { speed: 0.3, side: 0.6, tall: 1.8, wide: 1.2 };

/** Where a card let go at `from` with speed `v` comes to rest when it was meant for `to`, on a tall or a wide table. */
export function landing(from: Vec, v: Vec, to: Vec, tall: boolean): Landing {
  const d = Math.max(distance(from, to), 1);
  const far = d * (Math.hypot(v.x, v.z) / (rightSpeed(d) * (tall ? FEEL.tall : FEEL.wide))) ** FEEL.speed;
  const meant = Math.atan2(to.x - from.x, from.z - to.z);
  const raw = Math.atan2(v.x, -v.z) - meant;
  const off = Math.atan2(Math.sin(raw), Math.cos(raw)) * FEEL.side;
  const at = { x: from.x + Math.sin(meant + off) * far, z: from.z - Math.cos(meant + off) * far };
  const miss = distance(at, to);
  const along = far * Math.cos(off) - d;
  const how = miss <= GOOD ? "good" : Math.abs(far * Math.sin(off)) > Math.abs(along) ? "wide" : along < 0 ? "short" : "long";
  return { ...at, miss, how };
}

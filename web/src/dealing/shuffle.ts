import { CARD, type TableLayout } from "./layout";
import type { Vec } from "./pitch";

/** Getting the deck ready, in order: check it face up, wash it, then the casino shuffle and the cut. */
export const PREP = ["fan", "turnover", "wash", "gather", "riffle", "riffle", "strip", "riffle", "cut"] as const;
export type PrepMove = (typeof PREP)[number];

/** Cards in a full deck; a short one has 36. */
export const FULL = 52;
/** Face down. Cards here turn over to the right, so it is -π rather than π. */
export const DOWN = -Math.PI;
/** The deck is shuffled lying sideways: its long side faces the dealer. */
export const ACROSS = Math.PI / 2;
/** Room for the cut card under a pile. */
const CUT_CARD = 0.06;

export interface Pose extends Vec {
  y: number;
  yaw: number;
  /** One short end higher than the other. */
  pitch: number;
  roll: number;
}

export interface PrepSpots {
  /** Where the deck is shuffled and where the cut card lies. */
  base: Vec;
  cut: Vec;
  /** The model spread: the upper half of this circle. The deck starts at its left end. */
  arc: Vec & { r: number };
  /** The part of the table the wash stays on. */
  wash: Vec & { rx: number; rz: number };
}

/** `again`: in the middle of a hand without a board, clear of the pot and the muck. */
export function prepSpots(l: TableLayout, again = false): PrepSpots {
  const tall = l.rz > l.rx;
  const base = { x: 0, z: again ? (tall ? 10 : 1) : tall ? 26 : 17 };
  return {
    base,
    cut: { x: 0, z: base.z - 12 },
    arc: tall ? { x: 0, z: 34, r: 24 } : { x: 0, z: 33, r: 26 },
    wash: tall ? { x: 0, z: 24, rx: 26, rz: 14 } : { x: 0, z: 20, rx: 33, rz: 14 },
  };
}

/** Card number `rank` from the bottom of a squared pile. */
export const pilePose = (at: Vec, rank: number, lift = 0, yaw = ACROSS): Pose => ({ x: at.x, z: at.z, y: lift + (rank + 0.5) * CARD.t, yaw, pitch: 0, roll: DOWN });
/** Stripped packets drop beside the deck, on the side they are pulled to. */
export const stripSpot = (s: PrepSpots, side: 1 | -1): Vec => ({ x: s.base.x + side * (CARD.h + 2), z: s.base.z });
export const cutPose = (s: PrepSpots, rank: number) => pilePose(s.cut, rank, CUT_CARD);

/**
 * Two halves end to end while they are riffled: `raised` 0 flat on the cloth, 1 with the inner ends up;
 * `fallen` cards have dropped, from the bottom, left and right in turn. `rank` is the place in the deck before.
 */
export function rifflePose(at: Vec, rank: number, topSide: 1 | -1, raised: number, fallen: number, cards = FULL): Pose {
  const half = Math.ceil(cards / 2);
  const top = rank >= half;
  const j = top ? rank - half : rank;
  const side = top ? topSide : -topSide;
  const m = j * 2 + (top ? 1 : 0);
  const down = Math.min(Math.max((fallen - m) / 3, 0), 1);
  const tilt = 0.24 * raised * (1 - down);
  const apart = CARD.h / 2 + 1 - 1.9 * raised;
  const flat = (down > 0 ? m * 0.75 : j) * CARD.t + CARD.t / 2;
  return { x: at.x + side * apart, z: at.z, y: flat + (Math.sin(tilt) * CARD.h) / 2, yaw: ACROSS, pitch: side * tilt, roll: DOWN };
}

/** The deck, bottom card first, after a riffle, and after packets from the top were dropped one on another. */
export const riffled = (deck: readonly number[]) => deck.map((_, m) => deck[(m % 2) * Math.ceil(deck.length / 2) + Math.floor(m / 2)]);
export const stripped = (packets: readonly (readonly number[])[]) => packets.flat();

export interface Rub {
  poses: Pose[];
  /** How far each card was pushed by this stroke. */
  pushed: number[];
}
const REACH = 7;

/** A hand rubbing from `a` to `b`: the cards under it are dragged along and turn. */
export function rub(poses: readonly Pose[], area: PrepSpots["wash"], a: Vec, b: Vec, noise: () => number): Rub {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const far = Math.hypot(dx, dz);
  const pushed = poses.map(() => 0);
  const off = (q: Vec) => Math.hypot((q.x - area.x) / area.rx, (q.z - area.z) / area.rz);
  const next = poses.map((p, i) => {
    const [rx, rz] = [p.x - b.x, p.z - b.z];
    const near = 1 - Math.hypot(rx, rz) / REACH;
    if (far === 0) return p;
    if (near <= 0) {
      // Cards spread beyond the wash come in towards it while the hands work.
      if (off(p) <= 1) return p;
      const [cx, cz] = [area.x - p.x, area.z - p.z];
      const u = Math.min((far * 0.3) / Math.hypot(cx, cz), 1);
      pushed[i] = far * 0.3;
      return { ...p, x: p.x + cx * u, z: p.z + cz * u };
    }
    const w = Math.min(near * 1.5, 1) * (0.7 + noise() * 0.3);
    const side = (noise() - 0.5) * 0.7 * w;
    let x = p.x + dx * w - dz * side;
    let z = p.z + dz * w + dx * side;
    // A card that was spread further out may stay there, but goes no further out.
    const out = off({ x, z }) / Math.max(off(p), 1);
    if (out > 1) [x, z] = [area.x + (x - area.x) / out, area.z + (z - area.z) / out];
    pushed[i] = far * w;
    return { ...p, x, z, yaw: p.yaw + ((rz * dx - rx * dz) * 0.035 + (noise() - 0.5) * far * 0.12) * w };
  });
  return { poses: next, pushed };
}

/** Washed: nearly every card has been moved about. */
export const washed = (moved: readonly number[]) => moved.filter((d) => d > 4).length >= Math.ceil(moved.length * 0.9) && moved.reduce((n, d) => n + Math.min(d, 30), 0) / moved.length > 10;

import { CARD, type TableLayout } from "./layout";
import type { Vec } from "./pitch";

/** Getting the deck ready, in order: check it face up, wash it, then the casino shuffle and the cut. */
export const PREP = ["fan", "turnover", "wash", "gather", "riffle", "riffle", "strip", "riffle", "cut"] as const;
export type PrepMove = (typeof PREP)[number];

const N = 52;
const HALF = N / 2;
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
  /** The ribbon: all 52 cards in one row. */
  row: { z: number; from: number; to: number };
  /** The part of the table the wash stays on. */
  wash: Vec & { rx: number; rz: number };
}

export function prepSpots(l: TableLayout): PrepSpots {
  const tall = l.rz > l.rx;
  const base = { x: 0, z: tall ? 26 : 17 };
  return {
    base,
    cut: { x: 0, z: base.z - 12 },
    row: tall ? { z: 24, from: -26, to: 26 } : { z: 14, from: -27, to: 27 },
    wash: tall ? { x: 0, z: 25, rx: 25, rz: 13 } : { x: 0, z: 14, rx: 33, rz: 12 },
  };
}

/** Card i of the ribbon. The rest of the deck rides at `lead`, in the hand; `wave` is where the ribbon is turning over. */
export function ribbonPose(s: PrepSpots, i: number, lead: number, wave: number): Pose {
  const { z, from, to } = s.row;
  const step = (to - from) / (N - 1);
  const x = Math.min(from + step * i, lead);
  // Each card leans on the one before it.
  const lean = Math.atan((CARD.t * 1.3) / step);
  const u = Math.min(Math.max((wave - x) / 7 + 0.5, 0), 1);
  const turn = u * u * (3 - 2 * u);
  const roll = -lean + (DOWN + 2 * lean) * turn;
  const inHand = Math.max(i - (lead - from) / step, 0);
  return { x, z: z - x * x * 0.003, y: 0.15 + inHand * CARD.t + (Math.abs(Math.sin(roll)) * CARD.w) / 2, yaw: 0, pitch: 0, roll };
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
export function rifflePose(at: Vec, rank: number, topSide: 1 | -1, raised: number, fallen: number): Pose {
  const top = rank >= HALF;
  const j = top ? rank - HALF : rank;
  const side = top ? topSide : -topSide;
  const m = j * 2 + (top ? 1 : 0);
  const down = Math.min(Math.max((fallen - m) / 3, 0), 1);
  const tilt = 0.24 * raised * (1 - down);
  const apart = CARD.h / 2 + 1 - 1.9 * raised;
  const flat = (down > 0 ? m * 0.75 : j) * CARD.t + CARD.t / 2;
  return { x: at.x + side * apart, z: at.z, y: flat + (Math.sin(tilt) * CARD.h) / 2, yaw: ACROSS, pitch: side * tilt, roll: DOWN };
}

/** The deck, bottom card first, after a riffle, and after packets from the top were dropped one on another. */
export const riffled = (deck: readonly number[]) => Array.from({ length: N }, (_, m) => deck[(m % 2) * HALF + Math.floor(m / 2)]);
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
  const next = poses.map((p, i) => {
    const [rx, rz] = [p.x - b.x, p.z - b.z];
    const near = 1 - Math.hypot(rx, rz) / REACH;
    if (near <= 0 || far === 0) return p;
    const w = Math.min(near * 1.5, 1) * (0.7 + noise() * 0.3);
    const side = (noise() - 0.5) * 0.7 * w;
    let x = p.x + dx * w - dz * side;
    let z = p.z + dz * w + dx * side;
    const out = Math.hypot((x - area.x) / area.rx, (z - area.z) / area.rz);
    if (out > 1) [x, z] = [area.x + (x - area.x) / out, area.z + (z - area.z) / out];
    pushed[i] = far * w;
    return { ...p, x, z, yaw: p.yaw + ((rz * dx - rx * dz) * 0.035 + (noise() - 0.5) * far * 0.12) * w };
  });
  return { poses: next, pushed };
}

/** Washed: nearly every card has been moved about. */
export const washed = (moved: readonly number[]) => moved.filter((d) => d > 4).length >= 47 && moved.reduce((n, d) => n + Math.min(d, 30), 0) / N > 10;

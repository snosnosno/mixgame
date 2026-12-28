import { CARD, type TableLayout } from "./layout";
import { distance, type Vec } from "./pitch";
import { DOWN, FULL, type Pose, type PrepSpots } from "./shuffle";

/** The way the hand went over the cloth, and how long it is. */
export interface Path {
  points: readonly Vec[];
  length: number;
}
/** How well the deck was spread: cards whose number shows, of how many, and marks out of 100. */
export interface Spread {
  seen: number;
  of: number;
  score: number;
}

/** The hand trails the finger like this (cm), so a shaky finger still draws a smooth line. */
const TRAIL = 1.6;
/** Cards leave the hand this far apart; the rest is shared out over the line at the end. */
const LAID = 1.1;
/** Shorter than this the deck is not spread. */
export const SHORTEST = 20;
/** Where the number is printed, from the top left corner of a card. */
const INDEX = { left: 0.2, right: 0.95, down: 1.2 };

const pathOf = (points: readonly Vec[]): Path => ({ points, length: points.slice(1).reduce((sum, p, i) => sum + distance(p, points[i]), 0) });
export const startPath = (at: Vec): Path => ({ points: [at], length: 0 });

/** The line drawn on towards the finger. */
export function draw(path: Path, to: Vec): Path {
  const last = path.points[path.points.length - 1];
  const far = distance(last, to) - TRAIL;
  if (far < 0.4) return path;
  const u = far / (far + TRAIL);
  return { points: [...path.points, { x: last.x + (to.x - last.x) * u, z: last.z + (to.z - last.z) * u }], length: path.length + far };
}

/** The place `s` cm along the line; before and past the ends, the end itself. */
export function along({ points }: Path, s: number): Vec {
  let left = Math.max(s, 0);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const d = distance(a, b);
    if (d > 0 && left <= d) return { x: a.x + ((b.x - a.x) * left) / d, z: a.z + ((b.z - a.z) * left) / d };
    left -= d;
  }
  return points[points.length - 1];
}

/** Which way the line goes there: 0 to the right, positive away from the dealer. */
function heading(path: Path, s: number): number {
  const at = Math.min(Math.max(s, 0), path.length);
  const [a, b] = [along(path, at - 2.5), along(path, at + 2.5)];
  return distance(a, b) < 0.01 ? 0 : Math.atan2(a.z - b.z, b.x - a.x);
}

/** The model spread: a half circle open towards the dealer, from the left to the right. */
export function arcPath({ arc }: PrepSpots, part = 1): Path {
  const n = 60;
  return pathOf(Array.from({ length: n + 1 }, (_, i) => {
    const a = Math.PI * (1 - (part * i) / n);
    return { x: arc.x + Math.cos(a) * arc.r, z: arc.z - Math.sin(a) * arc.r };
  }));
}

/** The nearest place on the cloth where a card does not hang over the rail. */
export function onCloth(l: TableLayout, p: Vec): Vec {
  const out = Math.max(Math.hypot(p.x / l.rx, p.z / l.rz) / 0.86, 1);
  return { x: p.x / out, z: p.z / out };
}

/** The same shape on the table after it was turned. */
export const movePath = (p: Path, from: PrepSpots["arc"], to: PrepSpots["arc"], l: TableLayout): Path =>
  pathOf(p.points.map((q) => onCloth(l, { x: to.x + ((q.x - from.x) / from.r) * to.r, z: to.z + ((q.z - from.z) / from.r) * to.r })));

/** Spread evenly over the whole line. */
export const evenGap = (p: Path, cards = FULL) => p.length / (cards - 1);
/** While the hand still moves, what is not laid yet rides in it. */
export const layingGap = (p: Path, cards = FULL) => Math.max(LAID, evenGap(p, cards));

/** Card i of the spread, `gap` cm from the one before; `wave` is where along the line the cards are turning over. */
export function ribbonPose(path: Path, i: number, gap: number, wave: number): Pose {
  const s = Math.min(i * gap, path.length);
  const inHand = gap > 0 ? Math.max(i - path.length / gap, 0) : i;
  // Each card leans on the one before it.
  const lean = gap > 0.1 ? Math.atan((CARD.t * 1.3) / gap) : 0;
  const u = Math.min(Math.max((wave - s) / 7 + 0.5, 0), 1);
  const roll = -lean + (DOWN + 2 * lean) * u * u * (3 - 2 * u);
  // Later cards lie a hair higher, for a line that crosses itself.
  return { ...along(path, s), y: 0.15 + i * 0.008 + inHand * CARD.t + (Math.abs(Math.sin(roll)) * CARD.w) / 2, yaw: heading(path, s), pitch: 0, roll };
}

/** How far along the line the hand is, never back: the nearest place on the cards, or for a hand going straight across, its share of the way over. */
export function follow(path: Path, p: Vec, from: number): number {
  let best = from;
  for (let s = from; s <= Math.min(from + 25, path.length); s += 0.5) if (distance(along(path, s), p) <= distance(along(path, best), p) + 0.001) best = s;
  if (distance(along(path, best), p) < 8) return best;
  const [a, b] = [path.points[0], path.points[path.points.length - 1]];
  // The ends of a loop meet: there is no way across.
  if (distance(a, b) < 10) return best;
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const over = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz);
  return Math.max(from, Math.min(over, 1) * path.length);
}

/** Cards whose number is not under a later card, and that are not upside down for the dealer. */
function cardsSeen(path: Path, cards: number): number {
  const poses = Array.from({ length: cards }, (_, i) => ribbonPose(path, i, evenGap(path, cards), -99));
  const covers = (c: Pose, p: Vec) => {
    const [dx, dz] = [p.x - c.x, p.z - c.z];
    const [cos, sin] = [Math.cos(c.yaw), Math.sin(c.yaw)];
    return Math.abs(dx * cos - dz * sin) < CARD.w / 2 && Math.abs(dx * sin + dz * cos) < CARD.h / 2;
  };
  return poses.filter((c, i) => {
    if (Math.cos(c.yaw) < -0.2) return false;
    const corner = (x: number): Vec => {
      const [lx, lz] = [x - CARD.w / 2, INDEX.down - CARD.h / 2];
      return { x: c.x + lx * Math.cos(c.yaw) + lz * Math.sin(c.yaw), z: c.z - lx * Math.sin(c.yaw) + lz * Math.cos(c.yaw) };
    };
    const number = [corner(INDEX.left), corner(INDEX.right)];
    return !poses.slice(i + 1).some((over) => number.some((p) => covers(over, p)));
  }).length;
}

/** 1 for an even half circle open towards the dealer, less the further the line turns away from one. */
function roundness(path: Path): number {
  const n = 40;
  const turns = Array.from({ length: n + 1 }, (_, i) => heading(path, (path.length * i) / n));
  // Full turns are counted from the middle outwards: a jerk at the start does not spoil the rest.
  const unwind = (i: number, before: number) => (turns[i] += Math.round((turns[before] - turns[i]) / (2 * Math.PI)) * 2 * Math.PI);
  for (let k = n / 2 + 1; k <= n; k++) {
    unwind(k, k - 1);
    unwind(n - k, n - k + 1);
  }
  // A somewhat flatter or deeper bow is as good.
  const bow = Math.min(Math.max((turns[2] - turns[n - 2]) / 2 / 0.9, Math.PI / 3), Math.PI * 0.55);
  const off = turns.reduce((sum, h, i) => sum + Math.abs(h - bow * (1 - (2 * i) / n)), 0) / (n + 1);
  // The first few degrees are only an unsteady finger.
  return Math.min(Math.max(1 - (off - 0.07) / 0.7, 0), 1);
}

export function judge(path: Path, cards = FULL): Spread {
  const seen = cardsSeen(path, cards);
  return { seen, of: cards, score: Math.round((seen / cards) * 50 + roundness(path) * 50) };
}

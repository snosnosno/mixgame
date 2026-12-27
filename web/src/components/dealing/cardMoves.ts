import { Vector3 } from "three";
import { BOARD_STEP, CARD } from "@/dealing/layout";
import { distance, slide, slideTime, type Vec } from "@/dealing/pitch";
import type { Card3D } from "./card";
import { clamp, jitter, rollLift, smooth } from "./ease";

/** A movement from where the card is now: `step` shows it at 0 to 1 of `ms`. */
export interface CardMove {
  ms: number;
  step: (u: number) => void;
}
export interface Rest {
  to: Vec;
  y: number;
  yaw: number;
  roll: number;
}

export function glide(card: Card3D, to: Rest, ms: number): CardMove {
  const from = card.position.clone();
  const goal = new Vector3(to.to.x, to.y, to.to.z);
  const { x: tip, y: yaw, z: roll } = card.rotation;
  const turn = Math.atan2(Math.sin(to.yaw - yaw), Math.cos(to.yaw - yaw));
  const step = (u: number) => {
    const s = smooth(u);
    const r = roll + (to.roll - roll) * s;
    card.position.lerpVectors(from, goal, s).setY(from.y + (goal.y - from.y) * s + rollLift(r));
    card.rotation.set(tip * (1 - s), yaw + turn * s, r);
    card.flex(0);
  };
  return { ms, step };
}

/** A pitched card. `out`: towards the seat it goes to, or null for the middle of the table. */
export function pitch(card: Card3D, { to, level, open, out }: { to: Vec; level: number; open: boolean; out: Vec | null }, speed: number): CardMove {
  const from = card.position.clone();
  const loose = out ? 1 : 0.15;
  const goal = { x: to.x + jitter(0.9 * loose), z: to.z + jitter(0.9 * loose), y: CARD.t * (0.7 + level * 1.3) };
  const way = out ?? { x: 0, z: -1 };
  const d = distance(from, goal);
  const turns = out ? Math.round(clamp(d / 30, 1, 3)) * (Math.random() < 0.85 ? 1 : 2) : 0;
  const yaw = { from: card.rotation.y, to: Math.atan2(-way.x, -way.z) + jitter(0.16 * loose) - turns * Math.PI };
  const flat = open ? 0 : Math.PI;
  const tilt = { x: card.rotation.x, z: card.rotation.z - flat };
  const flutter = jitter(0.05);
  const step = (u: number) => {
    const s = slide(u);
    // Skims just above the cloth, touches down well before it stops, then slides.
    const air = clamp(1 - u / 0.5);
    const roll = flat + tilt.z * air + flutter * Math.cos(u * 29) * air;
    card.position.set(from.x + (goal.x - from.x) * s, Math.max(goal.y + (from.y - goal.y) * air * air, goal.y + rollLift(roll)), from.z + (goal.z - from.z) * s);
    card.rotation.set(tilt.x * air + flutter * Math.sin(u * 34) * air, yaw.from + (yaw.to - yaw.from) * s, roll);
    card.flex(0.42 * air * Math.cos(u * 22));
  };
  // A card that still has to turn over needs the time for it.
  return { ms: Math.max(slideTime(d, speed) * 1000, Math.abs(tilt.z) > 1 ? 380 : 0), step };
}

/** Back onto the deck, whose top card lies at `home`. */
export function takeBack(card: Card3D, home: Vector3): CardMove {
  const from = card.position.clone();
  const yaw = Math.atan2(Math.sin(card.rotation.y), Math.cos(card.rotation.y));
  const roll = card.rotation.z;
  const step = (u: number) => {
    const s = smooth(u);
    card.position.lerpVectors(from, home, s).setY(from.y + (home.y + 0.1 - from.y) * s + Math.sin(u * Math.PI) * 1.5 + rollLift(roll + (Math.PI - roll) * s));
    card.rotation.set(card.rotation.x * (1 - s), yaw * (1 - s), roll + (Math.PI - roll) * s);
    card.flex(0);
  };
  return { ms: 260, step };
}

/** How far the hand moves to turn the flop pile over, and then to spread it (cm). */
export const FLIP = 9;
export const SPREAD = BOARD_STEP * 2;

/** The pile turned by `at`: 0 face down, FLIP face up, FLIP + SPREAD three cards side by side. */
export function turnPile(pile: readonly Card3D[], at: number, base: Vec) {
  const p = smooth(clamp(at / FLIP));
  const s = clamp((at - FLIP) / SPREAD);
  const angle = Math.PI * (1 - p);
  const lift = Math.sin(angle);
  pile.forEach((card, j) => {
    const layer = (1 - j) * CARD.t * 1.3;
    card.position.set(base.x - lift * layer + (2 - j) * BOARD_STEP * s, CARD.t * 2.2 + lift * CARD.w * 0.47 + Math.cos(angle) * layer * (1 - s * 0.6), base.z);
    card.rotation.set(0, card.rotation.y * (1 - Math.max(p, s) * 0.5), angle);
    card.flex(0, -0.7 * lift, 1);
  });
}

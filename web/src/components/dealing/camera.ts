import { PerspectiveCamera, Vector3 } from "three";
import { CARD, stackSpot, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";
import { prepSpots } from "@/dealing/shuffle";

export interface View {
  position: Vector3;
  target: Vector3;
}

const FOV = 36;
/** Share of the screen the table may fill; the rest is for the text above and the buttons below. */
const FILL = { x: 0.95, y: 0.8 };

/** Upright, the number pad and the buttons cover this much of the bottom, the text and the far names this much of the top (px). */
const PAD = { low: 342, high: 96 };
/** The keys of `NumPad` are lower on short screens (up to 760 px with the header) and higher from 640 px of width. */
const SHORT = { height: 695, low: 318 };
const WIDE = { width: 640, low: 380 };
/** The table is never squeezed into less than this (px): then the bets can be read, and the pot may be covered. */
const LEAST = 150;

/** The closest dealer's-eye view (looking down at `angle`) that still shows all `spots`, between the heights `band` of the screen (-1 to 1). `high`: room that is left over goes below them, not on both sides. */
export function fit(spots: readonly Vec[], aspect: number, angle: number, band: readonly [number, number] = [-FILL.y, FILL.y], high = false): View {
  const cam = new PerspectiveCamera(FOV, aspect, 1, 900);
  const dir = new Vector3(0, Math.sin(angle), Math.cos(angle));
  const corners = spots.flatMap((s) => [-1, 1].flatMap((a) => [-1, 1].map((b) => new Vector3(s.x + a * CARD.w * 0.7, 0, s.z + b * CARD.h * 0.6))));
  const target = new Vector3();
  let dist = 160;
  for (let i = 0; i < 40; i++) {
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    const seen = corners.map((c) => c.clone().project(cam));
    const top = Math.max(...seen.map((p) => p.y));
    const bottom = Math.min(...seen.map((p) => p.y));
    const [left, right] = [Math.min(...seen.map((p) => p.x)), Math.max(...seen.map((p) => p.x))];
    const need = Math.max((right - left) / 2 / FILL.x, (top - bottom) / (band[1] - band[0]));
    target.x += ((left + right) / 2) * dist * 0.25 * aspect;
    target.z -= (high ? top - band[1] : (top + bottom - band[0] - band[1]) / 2) * dist * 0.25;
    dist *= 1 + (need - 1) * 0.6;
  }
  return { position: target.clone().addScaledVector(dir, dist), target };
}

export type Views = Record<"table" | "board" | "prep" | "hands" | "pad" | "chips" | "bet", View>;

/** A phone on its side is at most this high (px), and its buttons cover this much of the top. */
const FLAT = 500;
const UNDER = 58;

/** Upright the table hangs right under the text and the far names (px), whoever sits there: the far seats are at `far` with any number of players but two. The near seats and their names stay over the buttons (px). */
const HANG = { high: 150, low: 100, far: -37 };

/** Working with chips: low enough to compare the heights of the piles. What to do is written above them, the button lies below (px). */
const CHIPS = { angle: 0.86, tall: { low: 190, high: 100 }, flat: { low: 122, high: 44 } };

/** A bet read from its chips: how much of the table around it is seen (less once it is laid out), and what covers the screen above and below it (px). */
const BET = { x: 6, laid: 2.5, z: 4, angle: 0.62, low: 285, high: 100, flat: 52 };

/** Close and low enough to count the chips of one bet from the side: they stand in one mixed stack. Upright the panel lies below it, on a wide screen to its right. */
function betView(bet: readonly Vec[], aspect: number, height: number, tall: boolean): View {
  const [first, last] = [Math.min(...bet.map((b) => b.x)), Math.max(...bet.map((b) => b.x))];
  const beside = last > first ? BET.laid : BET.x;
  const [left, right] = [first - beside, last + beside];
  const { z } = bet[0];
  const around = [left, right].flatMap((x) => [-1, 1].map((b) => ({ x, z: z + b * BET.z })));
  if (tall) return fit(around, aspect, BET.angle, [(2 * BET.low) / height - 1, 1 - (2 * BET.high) / height]);
  const high = height <= FLAT ? BET.flat : BET.high;
  return fit([...around, { x: right + (right - left) * 2, z }], aspect, BET.angle, [-0.6, 1 - (2 * high) / height]);
}

/** `bet`: both ends of the one to be read now. `hands`: what has to be seen to read the shown hands and push the pots. `height`: of the screen (px). */
export function buildViews(l: TableLayout, aspect: number, height: number, tall: boolean, hands: readonly Vec[], chips: readonly Vec[], bet: readonly Vec[] = []): Views {
  const angle = tall ? 1.12 : 0.8;
  const s = prepSpots(l);
  const prep = fit([{ x: -s.arc.r - 2, z: s.arc.z }, { x: s.arc.r + 2, z: s.arc.z }, { x: 0, z: s.arc.z - s.arc.r }, s.cut, s.base], aspect, angle + 0.05);
  // A phone on its side has buttons in the upper corners: the hands stay under them.
  const under = aspect > 1.7 && hands.length > 0 ? [{ x: 0, z: Math.min(...hands.map((h) => h.z)) - 4 }] : [];
  const seats = l.seats.map((s, i) => (l.stud && tall ? stackSpot(l, i) : { x: s.x + l.out[i].x * 7, z: s.z + l.out[i].z * 7 }));
  const flat = height <= FLAT;
  // On its side, the far seats stay under the buttons in the upper corners.
  const table = fit([...seats, l.deck, ...(tall ? [{ x: 0, z: HANG.far }] : [])], aspect, angle, tall ? [(2 * HANG.low) / height - 1, 1 - (2 * HANG.high) / height] : flat ? [-0.92, 1 - (2 * UNDER) / height] : undefined, tall);
  // The pad lies over the near half: every bet and the pot stay above it, to be added up. On a wide screen it lies beside the pot.
  const low = Math.min(height <= SHORT.height ? SHORT.low : aspect * height >= WIDE.width ? WIDE.low : PAD.low, height - PAD.high - LEAST);
  const pad = tall ? fit([...seats, ...hands, l.pots[0]], aspect, angle - 0.34, [(2 * low) / height - 1, 1 - (2 * PAD.high) / height]) : table;
  const edge = flat ? CHIPS.flat : CHIPS.tall;
  const near = chips.length > 0 ? fit(chips, aspect, CHIPS.angle, [(2 * edge.low) / height - 1, 1 - (2 * edge.high) / height]) : table;
  return { prep, pad, table, chips: near, bet: bet.length > 0 ? betView(bet, aspect, height, tall) : table, hands: fit([...l.board, ...l.board2, ...hands, ...under], aspect, angle + 0.12), board: fit([...l.board, ...l.board2, l.pots[0], l.muck, l.burn, l.deck], aspect, angle + 0.08) };
}

export const newCamera = () => new PerspectiveCamera(FOV, 1, 5, 900);

import { float, giveOdd, rounds, rowsOf, share, splitStacks, type Row } from "./chipWork";
import { byBoard, type DealState } from "./deal";
import type { TableLayout } from "./layout";
import type { VariantSpec } from "@/poker/variants/spec";
import { halveShares, potParts, splitParts, type Half, type Payout } from "./showdown";

/** Chip work on the cloth in front of the dealer: change to give, or a pot to cut. */
export const STACK_X = -8.5;
/** The first winner's pile, and the room all of them share (cm). */
const SHARE = { x: -2.5, wide: 10 };
/** Rows of stacks, one behind the other: this far apart, all of them within `ROOM` (cm). */
const ROW = 7.4;
const ROOM = 20;
/** The one pile of change. */
const CHANGE_X = 3;

/** Where pile `k` of `n` stands, from the middle. */
export const pileX = (n: number, k: number) => (n === 1 ? CHANGE_X : SHARE.x + k * Math.min(Math.max(SHARE.wide / (n - 1), 4.4), 7));
/** How far down the table row `i` of `rows` stands: the biggest chips are the furthest. */
export const rowZ = (l: TableLayout, rows: number, i: number) => l.work.z + i * Math.min(ROW, ROOM / Math.max(rows - 1, 1));

export type HalfName = "dealHigh" | "dealLow" | "deal27" | "dealA5" | "dealBadugi";
/** What a half of the pot is called. */
export const halfName = ({ badugi, low }: VariantSpec, half: Half): HalfName => (!badugi ? (half === "high" ? "dealHigh" : "dealLow") : half === "low" ? "dealBadugi" : low === "27" ? "deal27" : "dealA5");
export type PartName = HalfName | "dealTop" | "dealBottom" | number;
/** What a pot is cut into: the high and the low half, a part for each board, or one for each winner (their seats). */
export const cutNames = (s: DealState): PartName[] => (s.step === "split" ? splitParts(s).map((p) => p.seat) : byBoard(s) ? ["dealTop", "dealBottom"] : [halfName(s.spec, "high"), halfName(s.spec, "low")]);

/** The stacks the dealer starts from. */
export function workRows(s: DealState): Row[] {
  if (s.step === "change") return rowsOf(float(s.over!.chip), 1);
  const parts = s.step === "halve" ? halveShares(s) : splitParts(s).map((p) => p.amount);
  return rowsOf(splitStacks(parts.reduce((a, b) => a + b, 0), parts.length), parts.length);
}

/** A winner's pile, still where it was cut. */
export interface Standing {
  seat: number;
  amount: number;
  x: number;
  /** Its chips, biggest first, one stack behind the other. */
  stacks: { value: number; count: number; z: number }[];
}

/** A pot that was cut for its winners alone: everybody's share, and those still to be pushed. */
export function tied(s: DealState): { all: Payout[]; left: Payout[] } | null {
  if (s.step !== "push" || s.payouts.length === 0) return null;
  const left = potParts(s.payouts);
  const all = [...s.won.filter((w) => w.pot === left[0].pot), ...left].sort((a, b) => a.seat - b.seat);
  return all.length < 2 || all.some((p) => p.half || p.board) ? null : { all, left };
}

/** Its winners' piles. A half or a board's part lies in its own place instead, since several may be waiting. */
export function standing(s: DealState, l: TableLayout): Standing[] {
  const cutFor = tied(s);
  if (!cutFor) return [];
  const { all, left } = cutFor;
  const low = Math.min(...all.map((p) => p.amount));
  const cut = rowsOf(splitStacks(all.reduce((n, p) => n + p.amount, 0), all.length), all.length)
    .map((r) => share(r, rounds(r)))
    .map((r) => all.reduce((row, p, k) => (p.amount > low ? giveOdd(row, k) : row), r));
  return all.flatMap(({ seat, amount }, k) => (left.some((p) => p.seat === seat) ? [{ seat, amount, x: pileX(all.length, k), stacks: cut.map((r, i) => ({ value: r.value, count: r.piles[k], z: rowZ(l, cut.length, i) })) }] : []));
}

import type { HighHand } from "@/poker/eval/high";
import type { LowHand } from "@/poker/eval/lowA5";
import { bestHandFor } from "@/poker/showdown";
import { live } from "./betting";
import type { DealState } from "./deal";
import type { Payout } from "./showdown";

/** A part of a pot that was pushed, and what won it: no hands at all when everybody else folded. */
export interface Win extends Payout {
  /** The high hand; null for a low half. */
  hand: HighHand | null;
  /** The low that won the low half, or both halves together with the high hand. */
  low: LowHand | null;
  /** Hi/Lo, and nobody had a low: the high took it all. */
  noLow: boolean;
}

const shownDown = (s: DealState) => live(s.table).length > 1 && s.board.length === 5;
/** The hand a seat has at the showdown, or null when there was none. */
export const handOf = (s: DealState, seat: number): HighHand | null => (shownDown(s) ? (bestHandFor(s.spec.high!, s.spec, s.hands[seat], s.board) as HighHand | null) : null);
/** The low a seat has at the showdown, 8 or better, in a Hi/Lo game. */
const lowOf = (s: DealState, seat: number): LowHand | null => (s.spec.low && shownDown(s) ? bestHandFor("a5-8", s.spec, s.hands[seat], s.board) : null);

/** Who was pushed what, main pot first, the high half before the low. */
export const wins = (s: DealState): Win[] =>
  s.won
    .map((w) => {
      const low = w.half === "high" ? null : lowOf(s, w.seat);
      return { ...w, hand: w.half === "low" ? null : handOf(s, w.seat), low, noLow: s.spec.low !== null && shownDown(s) && !w.half && !low };
    })
    .sort((a, b) => a.pot - b.pot || Number(a.half === "low") - Number(b.half === "low"));

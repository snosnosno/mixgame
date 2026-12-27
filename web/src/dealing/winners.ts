import type { HighHand } from "@/poker/eval/high";
import { bestHandFor } from "@/poker/showdown";
import { live } from "./betting";
import type { DealState } from "./deal";
import { HOLDEM, type Payout } from "./showdown";

/** A part of a pot that was pushed, and the hand that won it: null when everybody else folded. */
export interface Win extends Payout {
  hand: HighHand | null;
}

/** The hand a seat has at the showdown, or null when there was none. */
export const handOf = (s: DealState, seat: number): HighHand | null => (live(s.table).length < 2 || s.board.length < 5 ? null : bestHandFor("standard", HOLDEM, s.hands[seat], s.board));

/** Who was pushed what, main pot first. */
export const wins = (s: DealState): Win[] => s.won.map((w) => ({ ...w, hand: handOf(s, w.seat) })).sort((a, b) => a.pot - b.pot);

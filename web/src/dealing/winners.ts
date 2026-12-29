import { bestHandFor, type AnyHand } from "@/poker/showdown";
import { live } from "./betting";
import { cardsOn, cardsOut, placeOf, type BoardNo } from "./boards";
import type { DealState } from "./deal";
import { rulesOf, type Half, type Payout } from "./showdown";

/** What won: no hands at all when everybody else folded. */
interface Hands {
  /** The high hand, in badeucey and badacey the 2-7 or A-5 one; null for a low half. */
  hand: AnyHand | null;
  /** The low that won the low half, or both halves together with the high hand; in badeucey and badacey the badugi. */
  low: AnyHand | null;
  /** Hi/Lo, and nobody had a low: the high took it all. */
  noLow: boolean;
}
/** A part of a pot that was pushed, and what won it. */
export interface Win extends Payout, Hands {
  /** Double board, all of the pot to one player: what won the bottom board; the hands above are the top one's. */
  second: Hands | null;
}

const shownDown = (s: DealState) => live(s.table).length > 1 && cardsOut(s);
/** What a seat has for a half at the showdown, or null when there was none, the hand does not qualify or the game has no such half. */
export function handOf(s: DealState, seat: number, board: BoardNo = 1, half: Half = "high"): AnyHand | null {
  const rule = rulesOf(s.spec)[half];
  return rule && shownDown(s) ? bestHandFor(rule, s.spec, s.hands[seat], cardsOn(s, placeOf(board))) : null;
}

function handsOf(s: DealState, { seat, half }: Payout, board: BoardNo): Hands {
  const low = half === "high" ? null : handOf(s, seat, board, "low");
  return { hand: half === "low" ? null : handOf(s, seat, board), low, noLow: s.spec.low !== null && shownDown(s) && !half && !low };
}

/** Who was pushed what, main pot first, the top board before the bottom one, the high half before the low. */
export const wins = (s: DealState): Win[] =>
  s.won
    .map((w) => ({ ...w, ...handsOf(s, w, w.board ?? 1), second: s.spec.boards === 2 && !w.board && shownDown(s) ? handsOf(s, w, 2) : null }))
    .sort((a, b) => a.pot - b.pot || (a.board ?? 0) - (b.board ?? 0) || Number(a.half === "low") - Number(b.half === "low"));

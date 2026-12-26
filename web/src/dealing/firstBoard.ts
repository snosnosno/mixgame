import { FULL_DECK, shuffle, type Rng } from "@/poker/core/cards";

/**
 * Hold'em from the first card to the flop, as the dealer does it: one card at a time from the left of
 * the button (the button gets the last card), burn one, three cards to the board, turn them over
 * together, spread them. A move out of order changes nothing and says why, so the hand goes on.
 */
export type Place = number | "burn" | "board";
export type DealStep = "deal" | "burn" | "flop" | "flip" | "spread" | "done";
export type DealAction = { type: "card"; to: Place } | { type: "flip" } | { type: "spread" };
export type DealMistake = "wrongSeat" | "dealFirst" | "burnFirst" | "alreadyBurned" | "dealtAlready" | "boardFull" | "flopFirst" | "flipFirst";

export interface FirstBoard {
  readonly players: number;
  readonly button: number;
  /** Cards still in the stub, top first. */
  readonly stub: readonly string[];
  readonly hands: readonly (readonly string[])[];
  readonly burns: readonly string[];
  readonly board: readonly string[];
  readonly step: DealStep;
}

export interface DealOutcome {
  state: FirstBoard;
  mistake: DealMistake | null;
}

export function startFirstBoard(players: number, rng: Rng): FirstBoard {
  if (!Number.isInteger(players) || players < 2 || players > 9) throw new Error(`Bad player count ${players}`);
  const button = Math.floor(rng() * players);
  return { players, button, stub: shuffle(FULL_DECK, rng), hands: Array.from({ length: players }, () => []), burns: [], board: [], step: "deal" };
}

/** The seat that gets the next card, or null once everybody has two. */
export function nextSeat(s: FirstBoard): number | null {
  const dealt = s.hands.reduce((n, h) => n + h.length, 0);
  return dealt < s.players * 2 ? (s.button + 1 + dealt) % s.players : null;
}

/** The right move now, or null when the flop is out. */
export function expectedAction(s: FirstBoard): DealAction | null {
  if (s.step === "done") return null;
  if (s.step === "flip" || s.step === "spread") return { type: s.step };
  return { type: "card", to: s.step === "deal" ? nextSeat(s)! : s.step === "burn" ? "burn" : "board" };
}

function mistakeFor(s: FirstBoard, a: DealAction): DealMistake | null {
  if (a.type === "flip") return s.step === "flip" ? null : "flopFirst";
  if (a.type === "spread") return s.step === "spread" ? null : "flipFirst";
  if (typeof a.to === "number") return s.step !== "deal" ? "dealtAlready" : a.to === nextSeat(s) ? null : "wrongSeat";
  if (s.step === "deal") return "dealFirst";
  if (a.to === "burn") return s.step === "burn" ? null : "alreadyBurned";
  return s.step === "flop" ? null : s.step === "burn" ? "burnFirst" : "boardFull";
}

export function perform(s: FirstBoard, a: DealAction): DealOutcome {
  const mistake = mistakeFor(s, a);
  if (mistake) return { state: s, mistake };
  if (a.type === "flip") return { state: { ...s, step: "spread" }, mistake };
  if (a.type === "spread") return { state: { ...s, step: "done" }, mistake };
  const [card, ...stub] = s.stub;
  if (a.to === "burn") return { state: { ...s, stub, burns: [...s.burns, card], step: "flop" }, mistake };
  if (a.to === "board") {
    const board = [...s.board, card];
    return { state: { ...s, stub, board, step: board.length === 3 ? "flip" : "flop" }, mistake };
  }
  const dealt = { ...s, stub, hands: s.hands.map((h, i) => (i === a.to ? [...h, card] : h)) };
  return { state: { ...dealt, step: nextSeat(dealt) === null ? "burn" : "deal" }, mistake };
}

import { FULL_DECK, shuffle, type Rng } from "@/poker/core/cards";

/**
 * Hold'em from the first card to the river, as the dealer does it: one card at a time from the left of
 * the button (the button gets the last card). Before each street: tap the table, burn one. The flop goes
 * down as three cards, is turned over together and spread; the turn and river are turned over one by one.
 * A move out of order changes nothing and says why, so the hand goes on.
 */
export type Place = number | "burn" | "board";
export type DealStep = "deal" | "tap" | "burn" | "flop" | "flip" | "spread" | "turn" | "river" | "place" | "done";
/** `front`: the turn or river is opened in front of the dealer first, then slid into line ("place"). Both ways are right. */
export type DealAction = { type: "card"; to: Place; front?: boolean } | { type: "tap" } | { type: "flip" } | { type: "spread" } | { type: "place" };
export type DealMistake = "wrongSeat" | "dealFirst" | "tapFirst" | "burnFirst" | "alreadyBurned" | "dealtAlready" | "boardFull" | "flopFirst" | "flipFirst" | "placeFirst";

export interface DealState {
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
  state: DealState;
  mistake: DealMistake | null;
}

export function startDeal(players: number, rng: Rng): DealState {
  if (!Number.isInteger(players) || players < 2 || players > 9) throw new Error(`Bad player count ${players}`);
  const button = Math.floor(rng() * players);
  return { players, button, stub: shuffle(FULL_DECK, rng), hands: Array.from({ length: players }, () => []), burns: [], board: [], step: "deal" };
}

/** The seat that gets the next card, or null once everybody has two. */
export function nextSeat(s: DealState): number | null {
  const dealt = s.hands.reduce((n, h) => n + h.length, 0);
  return dealt < s.players * 2 ? (s.button + 1 + dealt) % s.players : null;
}

/** The five cards that will make the board, in order: one burn before the flop, the turn and the river. */
export function boardCards(start: DealState): string[] {
  const first = start.players * 2 + 1;
  return [0, 1, 2, 4, 6].map((i) => start.stub[first + i]);
}

/** The right move now, or null when the river is out. */
export function expectedAction(s: DealState): DealAction | null {
  switch (s.step) {
    case "done":
      return null;
    case "tap":
    case "flip":
    case "spread":
    case "place":
      return { type: s.step };
    case "deal":
      return { type: "card", to: nextSeat(s)! };
    case "burn":
      return { type: "card", to: "burn" };
    default:
      return { type: "card", to: "board" };
  }
}

function mistakeFor(s: DealState, a: DealAction): DealMistake | null {
  // An extra tap harms nobody.
  if (a.type === "tap") return null;
  if (a.type === "flip") return s.step === "flip" ? null : "flopFirst";
  if (a.type === "spread") return s.step === "spread" ? null : "flipFirst";
  if (a.type === "place") return s.step === "place" ? null : "burnFirst";
  if (typeof a.to === "number") return s.step !== "deal" ? "dealtAlready" : a.to === nextSeat(s) ? null : "wrongSeat";
  if (s.step === "deal") return "dealFirst";
  if (s.step === "tap") return "tapFirst";
  if (s.step === "place") return "placeFirst";
  if (a.to === "burn") return s.step === "burn" ? null : "alreadyBurned";
  if (s.step === "burn") return "burnFirst";
  return s.step === "flop" || s.step === "turn" || s.step === "river" ? null : "boardFull";
}

const streetAfterBurn = (board: number): DealStep => (board === 0 ? "flop" : board === 3 ? "turn" : "river");
const afterOpen = (board: number): DealStep => (board === 5 ? "done" : "tap");

export function perform(s: DealState, a: DealAction): DealOutcome {
  const mistake = mistakeFor(s, a);
  if (mistake) return { state: s, mistake };
  if (a.type === "tap") return { state: s.step === "tap" ? { ...s, step: "burn" } : s, mistake };
  if (a.type === "flip") return { state: { ...s, step: "spread" }, mistake };
  if (a.type === "spread" || a.type === "place") return { state: { ...s, step: afterOpen(s.board.length) }, mistake };
  const [card, ...stub] = s.stub;
  if (a.to === "burn") return { state: { ...s, stub, burns: [...s.burns, card], step: streetAfterBurn(s.board.length) }, mistake };
  if (a.to === "board") {
    const board = [...s.board, card];
    const step = board.length < 3 ? "flop" : board.length === 3 ? "flip" : a.front ? "place" : afterOpen(board.length);
    return { state: { ...s, stub, board, step }, mistake };
  }
  const dealt = { ...s, stub, hands: s.hands.map((h, i) => (i === a.to ? [...h, card] : h)) };
  return { state: { ...dealt, step: nextSeat(dealt) === null ? "tap" : "deal" }, mistake };
}

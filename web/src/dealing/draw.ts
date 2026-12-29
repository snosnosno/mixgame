import { limitBetSize } from "@/poker/betting/fixedLimit";
import { limitRound, type LimitTable } from "@/poker/betting/limitRound";
import type { NLTable } from "@/poker/betting/noLimit";
import { createRng } from "@/poker/core/rng";
import { shuffle } from "@/poker/core/cards";
import type { VariantSpec } from "@/poker/variants/spec";
import { live, openStreet, openTable } from "./betting";
import type { DealAction, DealMistake, DealState, DealStep } from "./deal";
import { PREP } from "./shuffle";
import type { LimitStakes } from "./stud";

/**
 * What is different at a draw table (plan/2026-12-29-dealing-draw-design.md): no board, but after each round of betting everybody says how many
 * cards they change, left of the button first, and throws them in. One is burned. Then, one player after the other, the dealer lays the new cards
 * down, pushes them over and takes in what that player threw away, apart from the muck; at the end the two are put together (user decision 2026-12-29).
 * Too few cards left: the burns are shuffled in, and only if that is not enough the muck too (06-house-rules, user decision 2026-12-13).
 */
export interface Drawing {
  /** Draws begun: 0 before the first. */
  round: number;
  /** How many cards each seat changes on this draw; null before it has said so. */
  asked: readonly (number | null)[];
  /** Thrown in, by seat, and still in front of the player: they stay out when the muck is shuffled in, so that nobody gets their own cards back. */
  loose: readonly (readonly string[])[];
  /** New cards laid down in front of the dealer for the next player. */
  laid: readonly string[];
  /** The discards of this draw taken in so far, apart from the muck. */
  out: readonly string[];
  /** Thrown in on earlier draws, in the muck. */
  dead: readonly string[];
}

/** The steps of a draw. */
export const DRAWING: readonly DealStep[] = ["draw", "burn", "cards", "discard", "merge"];

export const isDraw = (spec: VariantSpec) => spec.family === "draw";
export const newDrawing = (players: number): Drawing => ({ round: 0, asked: Array.from({ length: players }, () => null), loose: Array.from({ length: players }, () => []), laid: [], out: [], dead: [] });

/** Everybody still in, left of the button first. */
const inOrder = (s: Pick<DealState, "table" | "button" | "players">) => live(s.table).sort((a, b) => ((a - s.button - 1 + s.players) % s.players) - ((b - s.button - 1 + s.players) % s.players));

/** The next seat to say how many cards it changes, or null when all have. */
export const nextToDraw = (s: DealState): number | null => inOrder(s).find((i) => s.draw!.asked[i] === null) ?? null;
/** The next seat to get its new cards. */
export const nextDrawSeat = (s: DealState): number | null => inOrder(s).find((i) => s.hands[i].length < s.spec.holeCards) ?? null;
/** The last draw is over: everybody still in has all their cards. */
export const drawDone = (s: DealState) => s.draw!.round === s.spec.draws && nextToDraw(s) === null && nextDrawSeat(s) === null;

/** Cards to be dealt on this draw. */
export const need = (s: DealState) => s.draw!.asked.reduce<number>((n, k) => n + (k ?? 0), 0);
/** What goes into the deck from the muck: folded hands and what was thrown in on earlier draws. */
export const muckCards = (s: DealState) => [...s.draw!.dead, ...s.hands.flatMap((h, i) => (s.table.seats[i].folded ? h : []))];

export type Scoop = "burns" | "muck";
/** The cards to be shuffled in next, or null when a burn and the new cards can be dealt from the stub. */
export function missing(s: DealState): Scoop | null {
  if (s.stub.length > need(s)) return null;
  return s.burns.length > 0 ? "burns" : muckCards(s).length > 0 ? "muck" : null;
}

/** On to the next draw, from the left of the button. */
export function beginDraw(s: DealState): DealState {
  const { round, dead } = s.draw!;
  const next = { ...s, draw: { ...newDrawing(s.players), round: round + 1, dead } };
  return { ...next, turn: nextToDraw(next), step: "draw" };
}

/** A seat throws these cards in; none at all: it stands pat. */
export function throwIn(s: DealState, seat: number, cards: readonly string[]): DealState {
  const asked = s.draw!.asked.map((n, i) => (i === seat ? cards.length : n));
  return { ...s, hands: s.hands.map((h, i) => (i === seat ? h.filter((c) => !cards.includes(c)) : h)), draw: { ...s.draw!, asked, loose: s.draw!.loose.map((l, i) => (i === seat ? cards : l)) } };
}

/** What is done with the cards of a draw once it is burned for. */
export type DrawAction = Extract<DealAction, { type: "lay" | "give" | "apart" | "merge" }>;
/** All the cards the next player gets are laid down. */
const laidAll = (s: DealState) => s.draw!.laid.length >= s.spec.holeCards - s.hands[nextDrawSeat(s)!].length;

/** The right move while the new cards go out. */
export const nextToFill = (s: DealState): DrawAction => (laidAll(s) ? { type: "give", seat: nextDrawSeat(s)! } : { type: "lay" });

/** `now`: what has to be done first, at a step where the move has no place. */
export function drawMistake(s: DealState, a: DrawAction, now: DealMistake): DealMistake | null {
  if (!s.draw) return now;
  const filling = s.step === "cards";
  switch (a.type) {
    case "lay":
      return !filling ? now : laidAll(s) ? "enoughLaid" : null;
    case "give":
      if (!filling) return now;
      return a.seat !== nextDrawSeat(s) ? (s.table.seats[a.seat].folded ? "foldedSeat" : "wrongDrawSeat") : laidAll(s) ? null : "tooFewLaid";
    case "apart":
      if (a.muck) return "keepApart";
      return s.step === "discard" ? (a.seat === s.turn ? null : "wrongDiscard") : filling ? "giveFirst" : now;
    case "merge":
      return s.step === "merge" ? null : filling && s.draw.out.length > 0 ? "mergeLater" : now;
  }
}

/** The new cards go out one player after the other, each followed by the discards; last, those go into the muck. */
export function fill(s: DealState, a: DrawAction): DealState {
  const draw = s.draw!;
  switch (a.type) {
    case "lay":
      return { ...s, stub: s.stub.slice(1), draw: { ...draw, laid: [...draw.laid, s.stub[0]] } };
    case "give":
      return { ...s, hands: s.hands.map((h, i) => (i === a.seat ? [...h, ...draw.laid] : h)), draw: { ...draw, laid: [] }, turn: a.seat, step: "discard" };
    case "apart":
      return { ...s, draw: { ...draw, out: [...draw.out, ...draw.loose[a.seat]], loose: draw.loose.map((l, i) => (i === a.seat ? [] : l)) }, turn: null, step: nextDrawSeat(s) === null ? "merge" : "cards" };
    case "merge":
      return { ...s, draw: { ...draw, dead: [...draw.dead, ...draw.out], out: [] } };
  }
}

/** Nobody changes a card. */
export const standsPat = (s: DealState) => need(s) === 0;

/** The burns or the muck go onto the deck. Once there are enough cards it is shuffled again. */
export function scoop(s: DealState, from: Scoop): DealState {
  const cards = from === "burns" ? s.burns : muckCards(s);
  const next: DealState = {
    ...s,
    stub: [...s.stub, ...cards],
    ...(from === "burns" ? { burns: [] } : { hands: s.hands.map((h, i) => (s.table.seats[i].folded ? [] : h)), draw: { ...s.draw!, dead: [] } }),
  };
  if (missing(next)) return next;
  const prep = PREP.indexOf("riffle");
  return { ...next, stub: shuffle(next.stub, createRng(`${s.seed}:again:${s.draw!.round}`)), prep, step: PREP[prep] };
}

const unit = (stakes: LimitStakes, spec: VariantSpec, round: number) => limitBetSize(round, stakes, spec.draws! + 1);

/** The betting before the first draw. In a limit game the big blind is the first bet. */
export function openDrawTable(spec: VariantSpec, players: number, button: number, stakes: LimitStakes | null): NLTable | LimitTable {
  if (!stakes) return openTable(players, button);
  const big = unit(stakes, spec, 0);
  return { round: { ...limitRound(big), currentBet: big, level: big, bets: 1 }, seats: openTable(players, button, { small: stakes.sb, big }).seats };
}
/** Bets start again after a draw. */
export const openDrawStreet = (s: DealState): NLTable => ({ ...openStreet(s.table), ...(s.stakes && { round: limitRound(unit(s.stakes, s.spec, s.draw!.round)) }) });

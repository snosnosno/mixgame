import { limitBetSize } from "@/poker/betting/fixedLimit";
import { limitRound, type LimitTable } from "@/poker/betting/limitRound";
import type { NLTable } from "@/poker/betting/noLimit";
import { createRng } from "@/poker/core/rng";
import { shuffle } from "@/poker/core/cards";
import type { VariantSpec } from "@/poker/variants/spec";
import { live, openStreet, openTable } from "./betting";
import type { DealState } from "./deal";
import { PREP } from "./shuffle";
import type { LimitStakes } from "./stud";

/**
 * What is different at a draw table (plan/2026-12-29-dealing-draw-design.md): no board, but after each round of betting everybody says how many
 * cards they change, left of the button first, and throws them in; one is burned, and the new cards are dealt one player after the other.
 * Too few cards left: the burns are shuffled in, and only if that is not enough the muck too (06-house-rules, user decision 2026-12-13).
 */
export interface Drawing {
  /** Draws begun: 0 before the first. */
  round: number;
  /** How many cards each seat changes on this draw; null before it has said so. */
  asked: readonly (number | null)[];
  /** Thrown in by the player who said so last, still in front of them. */
  loose: readonly string[];
  /** Thrown in on this draw: they stay out when the muck is shuffled in, so that nobody gets their own cards back. */
  out: readonly string[];
  /** Thrown in on earlier draws. */
  dead: readonly string[];
}

export const isDraw = (spec: VariantSpec) => spec.family === "draw";
export const newDrawing = (players: number): Drawing => ({ round: 0, asked: Array.from({ length: players }, () => null), loose: [], out: [], dead: [] });

/** Everybody still in, left of the button first. */
const inOrder = (s: Pick<DealState, "table" | "button" | "players">) => live(s.table).sort((a, b) => ((a - s.button - 1 + s.players) % s.players) - ((b - s.button - 1 + s.players) % s.players));

/** The next seat to say how many cards it changes, or null when all have. */
export const nextToDraw = (s: DealState): number | null => inOrder(s).find((i) => s.draw!.asked[i] === null) ?? null;
/** The next seat to get a card: one player gets all of theirs before the next. */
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
  const { round, out, dead } = s.draw!;
  const next = { ...s, draw: { ...newDrawing(s.players), round: round + 1, dead: [...dead, ...out] } };
  return { ...next, turn: nextToDraw(next), step: "draw" };
}

/** A seat throws these cards in; none at all: it stands pat. */
export function throwIn(s: DealState, seat: number, cards: readonly string[]): DealState {
  const asked = s.draw!.asked.map((n, i) => (i === seat ? cards.length : n));
  return { ...s, hands: s.hands.map((h, i) => (i === seat ? h.filter((c) => !cards.includes(c)) : h)), draw: { ...s.draw!, asked, loose: cards } };
}
/** They go into the muck. */
export const mucked = (s: DealState): DealState => ({ ...s, draw: { ...s.draw!, out: [...s.draw!.out, ...s.draw!.loose], loose: [] } });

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

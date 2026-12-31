import { MIN_CHIP } from "@/poker/core/chips";
import { buildPots, type Pot, type PotPart } from "@/poker/betting/sidePots";
import { splitPot, type SidePayout } from "@/poker/betting/payout";
import { cardsInOrder, handTitle, highName, readingOrder, type Lang } from "@/poker/eval/describe";
import type { HighHand } from "@/poker/eval/high";
import { showdown, type AnyHand, type EvalRule } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import { firstToShow, leftOfButtonOrder, type SOStep } from "@/drills/showdownOrder/showdownOrder";
import type { BoardNo } from "./boards";
import type { DealState } from "./deal";
import { directionOf, isStud, showing } from "./stud";
import { studOddChipOrder } from "@/poker/stud";

/** Badeucey and badacey have no high: their 2-7 or A-5 half takes its place, and the badugi half that of the low. */
export type Half = "high" | "low";
/** What each half is judged by. */
export const rulesOf = (spec: VariantSpec): Record<Half, EvalRule | null> => (spec.badugi ? { high: spec.low, low: spec.badugi } : { high: spec.high, low: spec.low });

/** A high hand by its plain name (full house); the first half of a draw game is a low hand and needs its cards (9-8 low). */
export const highTitle = (spec: VariantSpec, hand: AnyHand, lang: Lang) => (spec.high ? highName(hand as HighHand, lang) : handTitle(spec.low!, hand, lang));
export const highCards = (spec: VariantSpec, hand: AnyHand) => (spec.high ? readingOrder(hand as HighHand) : cardsInOrder(spec.low!, hand));
/** The part of a pot a hand wins. */
export interface Side {
  /** The half it is won with, when the pot is cut in two. Without a low, or with one player best both ways, it is not. */
  half?: Half;
  /** Double board: the board it is won on. Not named when one player wins it all. */
  board?: BoardNo;
}
export interface Payout extends Side {
  pot: number;
  seat: number;
  amount: number;
}

const halfOf = (half: SidePayout["half"], split: boolean): Half => (split ? (half === "badugi" ? "low" : "high") : half === "high" ? "high" : "low");

const contributions = (s: DealState, amounts: readonly number[]) => amounts.map((amount, i) => ({ amount, folded: s.table.seats[i].folded }));

/** Chips nobody called, still in front of the player who bet them. */
export const uncalled = (s: DealState): PotPart | null => buildPots(contributions(s, s.paid.map((p, i) => p + s.front[i]))).returned;

/** The main pot and side pots, once all the bets are in. */
export function potsOf(s: DealState): Pot[] {
  const { pots } = buildPots(contributions(s, s.paid));
  // The big blind's ante is in the main pot, whoever that belongs to.
  return s.dead === 0 ? pots : pots.map((p, k) => (k === 0 ? { ...p, amount: p.amount + s.dead } : p));
}

/** The seat that shows next: the last bettor of the final round, or the first left of the button, in stud the best hand showing; then clockwise. */
export function nextToShow(s: DealState): number | null {
  const left = leftOfButtonOrder(s.players, s.button, (i) => !s.table.seats[i].folded);
  const actions = s.street.filter((a): a is typeof a & SOStep => a.kind !== "allIn");
  const { seat } = firstToShow({ players: s.players, button: s.button, foldedBefore: s.table.seats.map((t) => t.folded), ...(isStud(s.spec) ? { up: showing(s), dir: directionOf(s.spec) } : { up: null, dir: null }), actions });
  const from = Math.max(left.indexOf(seat), 0);
  return [...left.slice(from), ...left.slice(0, from)].find((i) => !s.shown[i]) ?? null;
}

/**
 * Who gets what from each pot, main pot first; the odd chip goes to the winner nearest the button's left, in stud by the suit of the highest card.
 * Hi/Lo: the high half, then the low half; the odd chip between them goes to the high, in badeucey and badacey to the 2-7 or A-5.
 * Double board: the top board's part, then the bottom one's.
 */
export function payouts(s: DealState): Payout[] {
  const order = leftOfButtonOrder(s.players, s.button, () => true);
  return potsOf(s).flatMap(({ amount, eligible }, pot) => {
    if (eligible.length === 1) return [{ pot, seat: eligible[0], amount }];
    const result = showdown(s.spec, { hands: eligible.map((i) => s.hands[i]), board: s.board, board2: s.board2 });
    const { amounts, sides } = splitPot(result, eligible.length, amount, MIN_CHIP, isStud(s.spec) ? studOddChipOrder : order.flatMap((seat) => (eligible.includes(seat) ? [eligible.indexOf(seat)] : [])));
    // In the order of the seats, so that the first one named is not always the one for the odd chip.
    if (sides.length > 1 && result.wholePot?.length !== 1)
      return ([undefined, 1, 2] as const).flatMap((board) => {
        const here = sides.filter((x) => x.board === board);
        const scooped = here.length > 1 && here.every(({ winners }) => winners.length === 1 && winners[0] === here[0].winners[0]);
        if (scooped) return [{ pot, seat: eligible[here[0].winners[0]], amount: here.reduce((n, x) => n + x.amount, 0), board }];
        return here.flatMap(({ half, winners, each }) =>
          winners.map((k, i) => ({ pot, seat: eligible[k], amount: each[i], ...(here.length > 1 && { half: halfOf(half, s.spec.badugi !== undefined) }), ...(board && { board }) })).sort((a, b) => a.seat - b.seat),
        );
      });
    return amounts.flatMap((n, k) => (n > 0 ? [{ pot, seat: eligible[k], amount: n }] : []));
  });
}

/** The parts of the next pot. */
export const potParts = (payouts: readonly Payout[]) => payouts.filter((p) => p.pot === payouts[payouts.length - 1].pot);
/**
 * Those to be pushed next. Double board: both boards' in any order; but when one of them is cut in a high and a low
 * the top board is finished first, so that no more than three piles lie side by side.
 */
export function nextParts(payouts: readonly Payout[]): Payout[] {
  const parts = potParts(payouts);
  return parts.some((p) => p.half) && parts.some((p) => p.board === 1) ? parts.filter((p) => p.board === 1) : parts;
}
const inHalf = (parts: readonly Payout[], half: Half) => parts.filter((p) => p.half === half);
/** What the high half and the low half of a pot come to. */
export const halves = (parts: readonly Payout[]) => (["high", "low"] as const).map((half) => inHalf(parts, half).reduce((n, p) => n + p.amount, 0));
/** What the next pot is cut in two for: each board, or the high and the low. */
export function halveShares(s: DealState): number[] {
  const parts = potParts(s.payouts);
  if (s.boardOn !== null || !parts[0].board) return halves(nextParts(s.payouts));
  return [1, 2].map((board) => parts.reduce((n, p) => n + (p.board === board ? p.amount : 0), 0));
}
const sameSide = (a: Side, b: Side) => a.half === b.half && a.board === b.board;
/** The parts being cut: of one half or one board, or of the whole pot. */
export const splitParts = (s: DealState) => nextParts(s.payouts).filter((p) => sameSide(p, { half: s.half ?? undefined, board: s.boardOn ?? undefined }));

/** The next pot, or what is left of it: cut in a part for each board, or on to its halves and shares. */
export function openPot(s: DealState): DealState {
  const parts = potParts(s.payouts);
  return parts.some((p) => p.board === 1) && parts.some((p) => p.board === 2) ? { ...s, step: "halve", half: null, boardOn: null } : openBoard(s);
}
/** One board's part, or a pot that was not cut for boards: in a high and a low half first, if there is a low. */
export function openBoard(s: DealState): DealState {
  const [{ half, board }] = nextParts(s.payouts);
  return half ? { ...s, step: "halve", half: null, boardOn: board ?? null } : cutShares(s);
}
/** Whatever has several winners is cut in shares before anything is pushed, one side after another; `done`: the last one cut. */
export function cutShares(s: DealState, done?: Side): DealState {
  const parts = nextParts(s.payouts);
  const sides = parts.filter((p, i) => parts.findIndex((q) => sameSide(p, q)) === i);
  const left = done ? sides.slice(sides.findIndex((p) => sameSide(p, done)) + 1) : sides;
  const next = left.find((side) => parts.filter((p) => sameSide(p, side)).length > 1);
  return { ...s, step: next ? "split" : "push", half: next?.half ?? null, boardOn: next?.board ?? null };
}

/** Where the chips of the pot being pushed lie: in its place, or beside it the low half and the bottom board's part. */
export type PotPile = "pot" | "low" | "second";
/** What a pile of a pot is, once it is cut; nothing for a pot in one. */
export function sideOf(s: DealState, pot: number, pile: PotPile): Side {
  if (s.payouts.at(-1)?.pot !== pot || s.step === "read" || s.step === "kill") return {};
  if (pile === "second") return { board: 2 };
  const [{ half, board }] = nextParts(s.payouts);
  if (half) return { half: pile === "low" ? "low" : "high", ...(board && { board }) };
  return board ? { board: 1 } : {};
}

/** Nothing of the pot is cut yet. */
const whole = (s: DealState) => s.payouts.length === 0 || s.step === "read" || s.step === "kill" || (s.step === "halve" && s.boardOn === null);
/** The low half that lies beside its pot, once the pot is cut in two. */
export const lowPile = (s: DealState) => (whole(s) || s.step === "halve" ? 0 : halves(nextParts(s.payouts))[1]);
/** The bottom board's part. It takes the place of the pot only when it is cut in halves itself. */
export function secondPile(s: DealState): number {
  if (whole(s)) return 0;
  const now = nextParts(s.payouts);
  return potParts(s.payouts).reduce((n, p) => n + (p.board === 2 && (!p.half || !now.includes(p)) ? p.amount : 0), 0);
}

import { MIN_CHIP } from "@/poker/core/chips";
import { buildPots, type Pot, type PotPart } from "@/poker/betting/sidePots";
import { splitPot } from "@/poker/betting/payout";
import { showdown } from "@/poker/showdown";
import { firstToShow, leftOfButtonOrder, type SOStep } from "@/drills/showdownOrder/showdownOrder";
import type { DealState } from "./deal";

export type Half = "high" | "low";
export interface Payout {
  pot: number;
  seat: number;
  amount: number;
  /** The half it is won with, when the pot is cut in two. Without a low, or with one player best both ways, it is not. */
  half?: Half;
}

const contributions = (s: DealState, amounts: readonly number[]) => amounts.map((amount, i) => ({ amount, folded: s.table.seats[i].folded }));

/** Chips nobody called, still in front of the player who bet them. */
export const uncalled = (s: DealState): PotPart | null => buildPots(contributions(s, s.paid.map((p, i) => p + s.front[i]))).returned;

/** The main pot and side pots, once all the bets are in. */
export const potsOf = (s: DealState): Pot[] => buildPots(contributions(s, s.paid)).pots;

/** The seat that shows next: the last bettor of the final round, or the first left of the button; then clockwise. */
export function nextToShow(s: DealState): number | null {
  const left = leftOfButtonOrder(s.players, s.button, (i) => !s.table.seats[i].folded);
  const actions = s.street.filter((a): a is typeof a & SOStep => a.kind !== "allIn");
  const { seat } = firstToShow({ players: s.players, button: s.button, foldedBefore: s.table.seats.map((t) => t.folded), up: null, dir: null, actions });
  const from = Math.max(left.indexOf(seat), 0);
  return [...left.slice(from), ...left.slice(0, from)].find((i) => !s.shown[i]) ?? null;
}

/**
 * Who gets what from each pot, main pot first; the odd chip goes to the winner nearest the button's left.
 * Hi/Lo: the high half, then the low half; the odd chip between them goes to the high.
 */
export function payouts(s: DealState): Payout[] {
  const order = leftOfButtonOrder(s.players, s.button, () => true);
  return potsOf(s).flatMap(({ amount, eligible }, pot) => {
    if (eligible.length === 1) return [{ pot, seat: eligible[0], amount }];
    const result = showdown(s.spec, { hands: eligible.map((i) => s.hands[i]), board: s.board });
    const { amounts, sides } = splitPot(result, eligible.length, amount, MIN_CHIP, order.flatMap((seat) => (eligible.includes(seat) ? [eligible.indexOf(seat)] : [])));
    // In the order of the seats, so that the first one named is not always the one for the odd chip.
    if (sides.length > 1 && result.wholePot?.length !== 1)
      return sides.flatMap(({ half, winners, each }) => winners.map((k, i) => ({ pot, seat: eligible[k], amount: each[i], half: half as Half })).sort((a, b) => a.seat - b.seat));
    return amounts.flatMap((n, k) => (n > 0 ? [{ pot, seat: eligible[k], amount: n }] : []));
  });
}

/** The parts of the pot to be pushed next. */
export const nextParts = (payouts: readonly Payout[]) => payouts.filter((p) => p.pot === payouts[payouts.length - 1].pot);
const inHalf = (parts: readonly Payout[], half: Half) => parts.filter((p) => p.half === half);
/** What the high half and the low half of a pot come to. */
export const halves = (parts: readonly Payout[]) => (["high", "low"] as const).map((half) => inHalf(parts, half).reduce((n, p) => n + p.amount, 0));
/** The parts being cut on the desk: of one half, or of the whole pot. */
export const splitParts = (s: DealState) => nextParts(s.payouts).filter((p) => s.half === null || p.half === s.half);

/** The half the chips of a pot are, while it is the one cut in two. */
export const halfOf = (s: DealState, pot: number, low: boolean): Half | undefined => {
  const now = s.payouts.at(-1);
  return now?.pot === pot && now.half ? (low ? "low" : "high") : undefined;
};

/** The low half that lies beside its pot, once the pot is cut in two. */
export const lowPile = (s: DealState) => (s.payouts.length === 0 || s.step === "halve" ? 0 : halves(nextParts(s.payouts))[1]);

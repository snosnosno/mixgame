import { MIN_CHIP } from "@/poker/core/chips";
import { buildPots, type Pot, type PotPart } from "@/poker/betting/sidePots";
import { splitPot } from "@/poker/betting/payout";
import { showdown } from "@/poker/showdown";
import { getVariant } from "@/poker/variants/registry";
import { firstToShow, leftOfButtonOrder, type SOStep } from "@/drills/showdownOrder/showdownOrder";
import type { DealState } from "./deal";

export const HOLDEM = getVariant("nlhe");

export interface Payout {
  pot: number;
  seat: number;
  amount: number;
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

/** Who gets what from each pot, main pot first; the odd chip goes to the winner nearest the button's left. */
export function payouts(s: DealState): Payout[] {
  const order = leftOfButtonOrder(s.players, s.button, () => true);
  return potsOf(s).flatMap(({ amount, eligible }, pot) => {
    if (eligible.length === 1) return [{ pot, seat: eligible[0], amount }];
    const result = showdown(HOLDEM, { hands: eligible.map((i) => s.hands[i]), board: s.board });
    const { amounts } = splitPot(result, eligible.length, amount, MIN_CHIP, order.flatMap((seat) => (eligible.includes(seat) ? [eligible.indexOf(seat)] : [])));
    return amounts.flatMap((n, k) => (n > 0 ? [{ pot, seat: eligible[k], amount: n }] : []));
  });
}

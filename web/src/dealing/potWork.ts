import { chipBreakdown } from "@/poker/core/chips";
import { gathered, type DealState } from "./deal";
import { potsOf } from "./showdown";

/** What a player put in on this round. */
export interface RoundBet {
  seat: number;
  amount: number;
  folded: boolean;
  allIn: boolean;
}
/** One chip: whose it was, and the pot it lies in (0: the first one being made); null while it is still in front of the player. */
export interface BetChip {
  seat: number;
  value: number;
  pot: number | null;
}

/**
 * The bets of a round that make a new side pot. `base`: what the last pot held before the round.
 * `layers`: for each pot being made, what every seat puts into it out of this round's bet.
 */
export function potWork(state: DealState): { base: number; bets: RoundBet[]; layers: number[][] } {
  const s = gathered(state);
  const { seats } = s.table;
  const bets = seats.flatMap(({ committed, folded, allIn }, seat) => (committed > 0 ? [{ seat, amount: committed, folded, allIn }] : []));
  const pots = potsOf(s);
  const first = s.pots.length - 1;
  const inPot = (k: number, seat: number) => (pots[k].full.includes(seat) ? pots[k].level - pots[k].from : 0) + pots[k].partial.reduce((n, p) => n + (p.seat === seat ? p.amount : 0), 0);
  const layers = pots.slice(first).map((_, i) =>
    seats.map(({ committed }, seat) => {
      // Chips from earlier rounds are in the first of these pots already.
      const before = i > 0 ? 0 : s.paid[seat] - committed - pots.slice(0, first).reduce((n, _p, k) => n + inPot(k, seat), 0);
      return inPot(first + i, seat) - before;
    }),
  );
  return { base: s.pots[first] - bets.reduce((n, b) => n + b.amount, 0), bets, layers };
}

/** The bets as chips that every pot can be made of without change. */
export const betChips = (bets: readonly RoundBet[], layers: readonly (readonly number[])[]): BetChip[] =>
  bets.flatMap(({ seat }) =>
    layers.flatMap((l) => (l[seat] > 0 ? chipBreakdown(l[seat]) : [])).flatMap(({ denomination, count }) => Array.from({ length: count }, () => ({ seat, value: denomination, pot: null }))),
  );

/** Up to `n` chips of one kind go from a bet or a pot to pot `to`, or back to their players (null). Out of a pot, the last ones put there come first. */
export function moveChips(chips: readonly BetChip[], from: { seat: number } | { pot: number }, value: number, n: number, to: number | null): BetChip[] {
  const there = chips.filter((c) => c.value === value && ("seat" in from ? c.seat === from.seat && c.pot === null : c.pot === from.pot));
  const taken = new Set("seat" in from ? there.slice(0, n) : there.slice(Math.max(there.length - n, 0)));
  return [...chips.filter((c) => !taken.has(c)), ...[...taken].map((c) => ({ ...c, pot: to }))];
}

export const chipsIn = (chips: readonly BetChip[], pot: number) => chips.reduce((n, c) => n + (c.pot === pot ? c.value : 0), 0);

/** The pots whose amount is not right. */
export const wrongPots = (said: readonly number[], right: readonly number[]) => right.flatMap((n, k) => (said[k] === n ? [] : [k]));

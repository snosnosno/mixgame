import type { HouseRules } from "../rules/houseRules";
import { betsLeft } from "./fixedLimit";
import { toCall, type NLAction, type NLTable, type NoLimitRound } from "./noLimit";

/**
 * A fixed-limit round of stud, seat by seat (06-house-rules; New Zealand Casino Poker Division 13, 10.2).
 *
 * - The bring-in is no bet: completing it to the small bet is the first one. One bet and four raises at most.
 * - An all-in of at least half a bet over the last full one counts as a bet or raise, and the next raise goes
 *   on from there. A smaller one is only called: whoever has acted may not raise it, and whoever has
 *   not may still raise to the full amount.
 */
export interface LimitRound extends NoLimitRound {
  /** What a bet or raise is worth on this round. */
  unit: number;
  /** The last bet that counts: what the next raise goes on from. Neither the bring-in nor a short all-in moves it. */
  level: number;
  /** Bets and raises so far. */
  bets: number;
}
export interface LimitTable extends NLTable {
  round: LimitRound;
}

export const isLimit = (t: NLTable): t is LimitTable => "level" in t.round;

export const limitRound = (unit: number): LimitRound => ({ currentBet: 0, lastRaiseSize: unit, bigBlind: unit, unit, level: 0, bets: 0 });

/** The total of the next bet, complete or raise. */
export const limitRaiseTo = ({ round }: LimitTable) => round.level + round.unit;

export function canRaiseLimit(t: LimitTable, seat: number, rules?: HouseRules): boolean {
  const { folded, allIn, actedAt } = t.seats[seat];
  if (folded || allIn || betsLeft(t.round.bets, rules) === 0) return false;
  return actedAt === null || t.round.level - actedAt >= t.round.unit / 2;
}

/** Applies one action. Throws on one the rules do not allow. */
export function actLimit(t: LimitTable, a: NLAction): LimitTable {
  const seat = t.seats[a.seat];
  if (!seat || seat.folded || seat.allIn) throw new Error(`Seat ${a.seat} cannot act`);
  // Before the first bet, a bring-in put in or called is no bet of the player's own: whatever is raised, they may raise it again.
  const done = (round: LimitRound, change: Partial<typeof seat>): LimitTable => ({
    round,
    seats: t.seats.map((s, i) => (i === a.seat ? { ...s, actedAt: round.bets === 0 ? 0 : round.currentBet, ...change } : s)),
  });
  const raised = (to: number): LimitRound => ({ ...t.round, currentBet: to, level: to, bets: t.round.bets + 1 });
  switch (a.kind) {
    case "fold":
      return done(t.round, { folded: true });
    case "check":
      if (toCall(t, a.seat) > 0) throw new Error("Cannot check facing a bet");
      return done(t.round, {});
    case "call":
      if (toCall(t, a.seat) === 0) throw new Error("Nothing to call");
      return done(t.round, { committed: t.round.currentBet });
    case "bringIn": {
      const to = a.to ?? NaN;
      if (t.round.currentBet > 0 || !(to > 0 && to < t.round.unit)) throw new Error(`Bad bring-in ${to}`);
      return done({ ...t.round, currentBet: to }, { committed: to });
    }
    case "bet":
    case "complete":
    case "raise":
      if (!canRaiseLimit(t, a.seat)) throw new Error(`Seat ${a.seat} may not raise`);
      if (a.to !== limitRaiseTo(t)) throw new Error(`A ${a.kind} goes to ${limitRaiseTo(t)}, not ${a.to}`);
      return done(raised(a.to), { committed: a.to });
    case "allIn": {
      const to = a.to ?? NaN;
      if (!(to > seat.committed) || to > limitRaiseTo(t)) throw new Error(`Bad all-in ${to}`);
      if (to > t.round.currentBet && !canRaiseLimit(t, a.seat)) throw new Error(`Seat ${a.seat} may not raise`);
      const round = to <= t.round.currentBet ? t.round : to - t.round.level >= t.round.unit / 2 ? raised(to) : { ...t.round, currentBet: to };
      return done(round, { committed: to, allIn: true });
    }
  }
}

/**
 * No-limit raise sizing and re-opening (APT / Poker TDA 2026 Rules 45 and 49).
 *
 * - Rule 45-A: a raise must be at least the largest prior full bet or raise of the round;
 *   the first bet is at least the big blind.
 *   Example (06-house-rules): blinds 100/200, raise to 500 (a 300 raise) → next raise at least to 800.
 * - Rule 49-A: an all-in (or several short all-ins added together) that is less than a full bet or
 *   raise does not re-open the betting for players who already acted, unless they now face at
 *   least a full bet or raise. The minimum raise stays the last full bet or raise.
 */
export interface NoLimitRound {
  /** The highest total bet on this round (preflop starts at the big blind, later streets at 0). */
  currentBet: number;
  /** Size of the last full bet or raise (starts at the big blind). Short all-ins leave it alone. */
  lastRaiseSize: number;
  bigBlind: number;
}

/** The size a bet or raise must reach to count as full. */
export const fullRaiseSize = ({ lastRaiseSize, bigBlind }: NoLimitRound) => Math.max(lastRaiseSize, bigBlind);

/** The smallest total a player may raise to (or bet, when nobody has bet yet). */
export const minRaiseTo = (round: NoLimitRound) => round.currentBet + fullRaiseSize(round);

/** Is betting `to` in total a full bet / raise (re-opens the action)? */
export const isFullRaise = (round: NoLimitRound, to: number) => to >= minRaiseTo(round);

/** The round after a player raises to `raiseTo` (must be a legal full raise). */
export function afterRaise(round: NoLimitRound, raiseTo: number): NoLimitRound {
  if (!isFullRaise(round, raiseTo)) throw new Error(`Raise to ${raiseTo} is below the minimum ${minRaiseTo(round)}`);
  return { ...round, currentBet: raiseTo, lastRaiseSize: raiseTo - round.currentBet };
}

/**
 * The round after a player goes all-in for `to` in total. A full amount counts as a raise; a short
 * one lifts the bet to call but keeps the last full raise size; one at or below the bet is a call.
 */
export function afterAllIn(round: NoLimitRound, to: number): NoLimitRound {
  if (to <= round.currentBet) return round;
  if (isFullRaise(round, to)) return afterRaise(round, to);
  return { ...round, currentBet: to };
}

/**
 * May a player raise when the action reaches them? `actedAt` is the bet they last matched or made
 * on this round, or null if they have not acted yet (posting a blind is not acting).
 */
export function canRaise(round: NoLimitRound, actedAt: number | null): boolean {
  if (actedAt === null) return true;
  return round.currentBet - actedAt >= fullRaiseSize(round);
}

/** Preflop starting state (the big blind is the bet to call). */
export function preflopRound(bigBlind: number): NoLimitRound {
  return { currentBet: bigBlind, lastRaiseSize: bigBlind, bigBlind };
}

/** Flop, turn or river: nobody has bet; the first bet is at least the big blind. */
export function streetRound(bigBlind: number): NoLimitRound {
  return { currentBet: 0, lastRaiseSize: bigBlind, bigBlind };
}

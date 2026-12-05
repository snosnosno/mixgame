/**
 * No-limit raise sizing (APT / TDA): a raise must be at least the size of the
 * previous bet or raise on this round; the first bet is at least the big blind.
 * Example (06-house-rules): blinds 100/200, raise to 500 (a 300 raise) → next raise at least to 800.
 */
export interface NoLimitRound {
  /** The highest total bet on this round (preflop starts at the big blind). */
  currentBet: number;
  /** Size of the last full bet or raise (preflop starts at the big blind). */
  lastRaiseSize: number;
  bigBlind: number;
}

/** The smallest total a player may raise to. */
export function minRaiseTo({ currentBet, lastRaiseSize, bigBlind }: NoLimitRound): number {
  return currentBet + Math.max(lastRaiseSize, bigBlind);
}

/** The round after a player raises to `raiseTo` (must be a legal full raise). */
export function afterRaise(round: NoLimitRound, raiseTo: number): NoLimitRound {
  if (raiseTo < minRaiseTo(round)) throw new Error(`Raise to ${raiseTo} is below the minimum ${minRaiseTo(round)}`);
  return { ...round, currentBet: raiseTo, lastRaiseSize: raiseTo - round.currentBet };
}

/** Preflop starting state for blinds sb/bb. */
export function preflopRound(bigBlind: number): NoLimitRound {
  return { currentBet: bigBlind, lastRaiseSize: bigBlind, bigBlind };
}

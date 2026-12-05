import { APT_HOUSE_RULES, type HouseRules } from "../rules/houseRules";

/**
 * Fixed-limit bet sizes and the cap (APT: one bet + four raises = five bets).
 * Board games: small bet preflop and on the flop, big bet on the turn and river.
 * Stud: small bet on 3rd/4th street, big bet from 5th street. Draw (triple): small bet for the
 * first two rounds, big bet for the last two.
 */
export interface Stakes {
  small: number;
  big: number;
}

/**
 * Bet unit for a betting round (0 = first round). The big bet starts on round 2 in every
 * family: the turn (board), 5th street (stud), the round after the second draw (triple draw).
 */
export function limitBetSize(round: number, stakes: Stakes): number {
  return round >= 2 ? stakes.big : stakes.small;
}

/** Bets/raises still allowed this round after `betsMade` (the opening bet counts as one). */
export function betsLeft(betsMade: number, rules: HouseRules = APT_HOUSE_RULES): number {
  return Math.max(0, rules.limitCap - betsMade);
}

export function isCapped(betsMade: number, rules: HouseRules = APT_HOUSE_RULES): boolean {
  return betsLeft(betsMade, rules) === 0;
}

/** Total a player must put in to make the capped bet this round. */
export function capAmount(unit: number, rules: HouseRules = APT_HOUSE_RULES): number {
  return unit * rules.limitCap;
}

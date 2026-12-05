import { SUIT_ORDER, type Suit } from "../core/cards";
import type { ShortDeckRanking } from "../eval/high";

/**
 * House rules every judgement takes as an argument (ADR-0003).
 * Source of truth: plan/06-house-rules.md (APT poker rules, TDA / Robert's Rules for procedure).
 */
export interface HouseRules {
  id: string;
  /** Fixed limit: bets allowed per round including the opening bet. APT: 1 bet + 4 raises = 5. */
  limitCap: number;
  /** APT short deck text: flush beats full house, three of a kind beats a straight. */
  shortDeck: ShortDeckRanking;
  /** Razz bring-in: the highest door card brings it in; true = aces are low there (king is highest). */
  razzAceLowForBringIn: boolean;
  /** Odd-chip table to apply (plan/06-house-rules.md §2). */
  oddChip: "apt";
  /** Low to high, used for bring-in and odd-chip tie-breaks. */
  suitOrder: readonly Suit[];
}

export const APT_HOUSE_RULES: HouseRules = Object.freeze({
  id: "apt",
  limitCap: 5,
  shortDeck: Object.freeze({ flushBeatsFullHouse: true, tripsBeatStraight: true }),
  razzAceLowForBringIn: true,
  oddChip: "apt",
  suitOrder: SUIT_ORDER,
});

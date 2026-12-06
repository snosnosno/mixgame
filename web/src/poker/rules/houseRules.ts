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

/** Rules the player changed on top of APT. Only short-deck ranking is optional so far. */
export interface HouseRuleChoices {
  shortDeck?: ShortDeckRanking | null;
}

const sameShortDeck = (a: ShortDeckRanking, b: ShortDeckRanking) => a.flushBeatsFullHouse === b.flushBeatsFullHouse && a.tripsBeatStraight === b.tripsBeatStraight;

/** APT rules with the player's choices applied. The id names any change, e.g. "apt+sd01". */
export function resolveHouseRules(choices: HouseRuleChoices = {}, base: HouseRules = APT_HOUSE_RULES): HouseRules {
  const sd = choices.shortDeck;
  if (!sd || sameShortDeck(sd, base.shortDeck)) return base;
  return Object.freeze({ ...base, id: `${base.id}+sd${encodeShortDeck(sd)}`, shortDeck: Object.freeze({ ...sd }) });
}

/** "11" = flush beats full house, trips beat a straight (APT); "00" = hold'em order. For share links. */
export const encodeShortDeck = (r: ShortDeckRanking) => `${+r.flushBeatsFullHouse}${+r.tripsBeatStraight}`;

export function decodeShortDeck(value: string | null | undefined): ShortDeckRanking | null {
  if (!value || !/^[01]{2}$/.test(value)) return null;
  return { flushBeatsFullHouse: value[0] === "1", tripsBeatStraight: value[1] === "1" };
}

export const isDefaultRules = (r: HouseRules) => r.id === APT_HOUSE_RULES.id;

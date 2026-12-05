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

/**
 * Short-deck rankings rooms use (plan/06-house-rules.md §3, adr/0003). APT's text (default):
 * flush > full house and trips > straight. APT's own ranking list shows the hold'em order, and some
 * rooms only swap flush and full house, so both are offered as house-rule options.
 */
export type ShortDeckPreset = "apt" | "flushOnly" | "holdem";
export const SHORT_DECK_PRESETS: Readonly<Record<ShortDeckPreset, ShortDeckRanking>> = Object.freeze({
  apt: APT_HOUSE_RULES.shortDeck,
  flushOnly: Object.freeze({ flushBeatsFullHouse: true, tripsBeatStraight: false }),
  holdem: Object.freeze({ flushBeatsFullHouse: false, tripsBeatStraight: false }),
});
export const SHORT_DECK_PRESET_IDS = Object.keys(SHORT_DECK_PRESETS) as ShortDeckPreset[];

/** House rules with another short-deck ranking; the id records the change ("apt+sd-holdem"). */
export function withShortDeck(base: HouseRules, preset: ShortDeckPreset): HouseRules {
  if (SHORT_DECK_PRESETS[preset] === base.shortDeck) return base;
  return Object.freeze({ ...base, id: `${base.id}+sd-${preset}`, shortDeck: SHORT_DECK_PRESETS[preset] });
}

/** Which preset a ranking is (for labels); null for a ranking no preset uses. */
export function shortDeckPresetOf(ranking: ShortDeckRanking): ShortDeckPreset | null {
  return SHORT_DECK_PRESET_IDS.find((p) => SHORT_DECK_PRESETS[p].flushBeatsFullHouse === ranking.flushBeatsFullHouse && SHORT_DECK_PRESETS[p].tripsBeatStraight === ranking.tripsBeatStraight) ?? null;
}

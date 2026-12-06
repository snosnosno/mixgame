"use client";

import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { HouseRules } from "@/poker/rules/houseRules";
import type { EvalRule } from "@/poker/showdown";

/** One line naming a showdown rule; short deck spells out the ranking the house rules chose. */
export function useRuleText() {
  const { t } = useI18n();
  return (rule: EvalRule, rules: HouseRules) => {
    if (rule !== "shortDeck") return t(`rule_${rule}` as MessageKey);
    const sd = rules.shortDeck;
    const parts = [t(sd.flushBeatsFullHouse ? "sdFlushOverFull" : "sdFullOverFlush"), t(sd.tripsBeatStraight ? "sdTripsOverStraight" : "sdStraightOverTrips"), t("sdLowStraight")];
    return `${t("sdRankingHead")} (${parts.join(", ")})`;
  };
}

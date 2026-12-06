"use client";

import { useI18n } from "@/i18n/useI18n";
import type { HouseRules } from "@/poker/rules/houseRules";
import type { EvalRule } from "@/poker/showdown";
import { ruleText } from "@/lib/ruleLines";

/** One line naming a showdown rule; short deck spells out the ranking the house rules chose. */
export function useRuleText() {
  const { t } = useI18n();
  return (rule: EvalRule, rules: HouseRules) => ruleText(t, rule, rules);
}

import type { MessageKey } from "@/i18n/messages";
import { APT_HOUSE_RULES, shortDeckPresetOf, type HouseRules } from "@/poker/rules/houseRules";
import type { HighRule, LowRule } from "@/poker/variants/spec";

/** Message key describing a showdown rule; the short-deck line follows the house-rule ranking. */
export function ruleKey(rule: HighRule | LowRule, rules: HouseRules = APT_HOUSE_RULES): MessageKey {
  if (rule !== "shortDeck") return `rule_${rule}` as MessageKey;
  const preset = shortDeckPresetOf(rules.shortDeck);
  return preset && preset !== "apt" ? `rule_shortDeck_${preset}` : "rule_shortDeck";
}

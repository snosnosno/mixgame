import type { MessageKey } from "@/i18n/messages";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import type { EvalRule } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";

type T = (key: MessageKey) => string;

/** One line naming a showdown rule; short deck spells out the ranking the house rules chose. */
export function ruleText(t: T, rule: EvalRule, rules: HouseRules): string {
  if (rule !== "shortDeck") return t(`rule_${rule}` as MessageKey);
  const sd = rules.shortDeck;
  const parts = [t(sd.flushBeatsFullHouse ? "sdFlushOverFull" : "sdFullOverFlush"), t(sd.tripsBeatStraight ? "sdTripsOverStraight" : "sdStraightOverTrips"), t("sdLowStraight")];
  return `${t("sdRankingHead")} (${parts.join(", ")})`;
}

/** Rule summary lines built from the spec, so every game gets one without hand-written copy. */
export function ruleLines(t: T, spec: VariantSpec, rules: HouseRules = APT_HOUSE_RULES): string[] {
  const n = (key: MessageKey, value: number) => t(key).replace("{n}", String(value));
  const boardCards = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const lines = [
    `${t(`deck_${spec.deck}` as MessageKey)} · ${n("holeCardsN", spec.holeCards)}${boardCards ? ` · ${n("boardN", boardCards)}` : ""}`,
    spec.use === "omaha" ? t("useOmaha") : t("useAny"),
  ];
  if (spec.high) lines.push(ruleText(t, spec.high, rules));
  if (spec.low) lines.push(ruleText(t, spec.low, rules));
  if (spec.badugi) lines.push(`${ruleText(t, spec.badugi, rules)} · ${t("badugiFiveCards")}`);
  if (spec.high && spec.low) lines.push(`${t("noLowScoops")} · ${t("oddChipHigh")}`);
  if (spec.badugi) lines.push(t(spec.low === "27" ? "oddChipSplit27" : "oddChipSplitA5"));
  if (spec.boards === 2) lines.push(t("doubleBoardRule"));
  lines.push(t(`betting_${spec.betting}` as MessageKey));
  return lines;
}

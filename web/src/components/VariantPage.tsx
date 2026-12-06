"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { getVariant } from "@/poker/variants/registry";
import { playableDrills } from "@/drills/registry";
import { useHouseRules, useSettings } from "@/stores/settings";
import { useRuleText } from "./useRuleText";
import { isDefaultRules } from "@/poker/rules/houseRules";
import { recordKey } from "@/stores/records";
import { PageShell } from "./Shell";
import { VariantBadges } from "./VariantBadges";
import { BoardReadingGuide } from "./BoardReadingGuide";
import { IconChevron, IconInfo } from "./Icons";

/** Rule summary lines built from the spec, so every game gets one without hand-written copy. */
function useRuleLines(id: string): string[] {
  const { t } = useI18n();
  const ruleText = useRuleText();
  const rules = useHouseRules();
  const spec = getVariant(id);
  const n = (key: MessageKey, value: number) => t(key).replace("{n}", String(value));
  const boardCards = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const lines = [
    `${t(`deck_${spec.deck}` as MessageKey)} · ${n("holeCardsN", spec.holeCards)}${boardCards ? ` · ${n("boardN", boardCards)}` : ""}`,
    spec.use === "omaha" ? t("useOmaha") : t("useAny"),
  ];
  if (spec.high) lines.push(ruleText(spec.high, rules));
  if (spec.low) lines.push(ruleText(spec.low, rules));
  if (spec.high && spec.low) lines.push(`${t("noLowScoops")} · ${t("oddChipHigh")}`);
  lines.push(t(`betting_${spec.betting}` as MessageKey));
  return lines;
}

/** Short-deck ranking options (ADR-0003): APT's text is the default; each chip swaps one pair back to the hold'em order. */
function ShortDeckChips() {
  const { t } = useI18n();
  const ranking = useHouseRules().shortDeck;
  const setShortDeck = useSettings((s) => s.setShortDeck);
  const chips = [
    { key: "flushBeatsFullHouse", on: "sdFlushOverFull", off: "sdFullOverFlush" },
    { key: "tripsBeatStraight", on: "sdTripsOverStraight", off: "sdStraightOverTrips" },
  ] as const;
  const changed = !ranking.flushBeatsFullHouse || !ranking.tripsBeatStraight;
  return (
    <fieldset className="mt-4 rounded-2xl border border-white/10 bg-felt-950/30 px-3 pb-3 pt-2">
      <legend className="eyebrow px-1">{t("houseRuleOptions")}</legend>
      <div className="flex flex-wrap gap-2">
        {chips.map((c) => {
          const on = ranking[c.key];
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              onClick={() => setShortDeck({ ...ranking, [c.key]: !on })}
              className={`min-h-11 rounded-full border px-3.5 text-sm font-bold transition active:scale-95 ${
                on ? "border-gold-400/60 bg-gold-400/15 text-gold-200" : "border-white/15 bg-white/[0.04] text-white/80"
              }`}
            >
              {t(on ? c.on : c.off)}
            </button>
          );
        })}
        {changed && (
          <button type="button" onClick={() => setShortDeck(null)} className="min-h-11 rounded-full px-3 text-sm font-semibold text-white/60 underline underline-offset-4 hover:text-white">
            {t("resetToApt")}
          </button>
        )}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-white/55">{t("shortDeckRuleNote")}</p>
    </fieldset>
  );
}

/** S2: one game — rules summary, house rules and its drills with my records. */
export function VariantPage({ id }: { id: string }) {
  const { lang, t } = useI18n();
  const spec = getVariant(id);
  const lines = useRuleLines(id);
  const playable = playableDrills(spec);
  const records = useSettings((s) => s.records);
  const [guideOpen, setGuideOpen] = useState(false);
  const rules = useHouseRules();

  return (
    <PageShell title={spec.name[lang]}>
      <section className="panel mb-5 animate-fade-up px-4 py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <VariantBadges spec={spec} size="md" />
          <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-semibold text-white/70">
            {t("houseRules")}: {spec.high !== "shortDeck" || isDefaultRules(rules) ? t("aptRules") : t("customRules")}
          </span>
        </div>
        <h2 className="eyebrow mb-2">{t("rulesSummary")}</h2>
        <ul className="space-y-1.5 text-[15px] leading-snug text-white/85">
          {lines.map((l) => (
            <li key={l} className="flex gap-2">
              <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" />
              {l}
            </li>
          ))}
        </ul>
        {spec.high === "shortDeck" && <ShortDeckChips />}
        {spec.use === "omaha" && (
          <button type="button" className="btn-ghost mt-4 min-h-11 text-sm" onClick={() => setGuideOpen(true)}>
            <IconInfo className="h-4 w-4" /> {t("boardReadingGuide")}
          </button>
        )}
      </section>

      <h2 className="eyebrow mb-2 px-1">{t("drills")}</h2>
      <ul className="flex flex-col gap-2">
        {spec.drills.map((d) => {
          const name = t(`drill_${d}` as MessageKey);
          if (!playable.includes(d))
            return (
              <li key={d} className="flex min-h-14 items-center justify-between rounded-2xl border border-dashed border-white/10 px-4 text-white/60">
                <span className="font-semibold">{name}</span>
                <span className="text-xs font-bold">{t("comingSoon")}</span>
              </li>
            );
          const rec = records[recordKey(id, d)];
          const best = rec ? Math.max(0, ...Object.values(rec.best)) : 0;
          const accuracy = rec && rec.total > 0 ? Math.round((rec.correct / rec.total) * 100) : null;
          return (
            <li key={d}>
              <Link
                href={`/games/${id}/${d}/`}
                className="group flex min-h-16 items-center gap-3 rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.07] to-white/[0.02] px-4 py-3 shadow-lift transition hover:border-gold-400/40 active:scale-[0.99]"
              >
                <span className="flex-1">
                  <span className="block text-lg font-extrabold tracking-tight">{name}</span>
                  <span className="tabular text-xs text-white/55">
                    {t("highScore")} {best}
                    {accuracy !== null && ` · ${t("accuracy")} ${accuracy}%`}
                    {rec && rec.plays > 0 && ` · ${rec.plays} ${t("plays")}`}
                  </span>
                </span>
                <IconChevron className="h-5 w-5 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
              </Link>
            </li>
          );
        })}
      </ul>
      <BoardReadingGuide open={guideOpen} onClose={() => setGuideOpen(false)} />
    </PageShell>
  );
}

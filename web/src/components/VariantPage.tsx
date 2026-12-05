"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { getVariant } from "@/poker/variants/registry";
import { playableDrills } from "@/drills/registry";
import { shortDeckPresetFrom, useHouseRules, useSettings } from "@/stores/settings";
import { SHORT_DECK_PRESET_IDS } from "@/poker/rules/houseRules";
import { ruleKey } from "@/lib/ruleText";
import { recordKey } from "@/stores/records";
import { PageShell } from "./Shell";
import { VariantBadges } from "./VariantBadges";
import { BoardReadingGuide } from "./BoardReadingGuide";
import { IconChevron, IconInfo } from "./Icons";

/** Rule summary lines built from the spec, so every game gets one without hand-written copy. */
function useRuleLines(id: string): string[] {
  const { t } = useI18n();
  const spec = getVariant(id);
  const rules = useHouseRules();
  const n = (key: MessageKey, value: number) => t(key).replace("{n}", String(value));
  const boardCards = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const lines = [
    `${t(`deck_${spec.deck}` as MessageKey)} · ${n("holeCardsN", spec.holeCards)}${boardCards ? ` · ${n("boardN", boardCards)}` : ""}`,
    spec.use === "omaha" ? t("useOmaha") : t("useAny"),
  ];
  if (spec.high) lines.push(t(ruleKey(spec.high, rules)));
  if (spec.low) lines.push(t(`rule_${spec.low}` as MessageKey));
  if (spec.high && spec.low) lines.push(`${t("noLowScoops")} · ${t("oddChipHigh")}`);
  lines.push(t(`betting_${spec.betting}` as MessageKey));
  return lines;
}

/** House-rule option for the short-deck ranking (default: APT text, user-confirmed 2026-12-05). */
function ShortDeckOption() {
  const { t } = useI18n();
  const preset = useSettings((s) => shortDeckPresetFrom(s.shortDeck));
  const setShortDeck = useSettings((s) => s.setShortDeck);
  return (
    <fieldset className="mt-4">
      <legend className="eyebrow mb-2">{t("shortDeckRanking")}</legend>
      <div className="flex flex-wrap gap-1.5">
        {SHORT_DECK_PRESET_IDS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={preset === p}
            onClick={() => setShortDeck(p)}
            className={`min-h-11 rounded-full border px-3.5 text-sm font-bold transition ${
              preset === p ? "border-gold-300 bg-gold-400/20 text-gold-200" : "border-white/15 text-white/70 hover:border-white/30"
            }`}
          >
            {t(`sd_${p}` as MessageKey)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-white/55">{t("shortDeckRankingNote")}</p>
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
  const sdPreset = useSettings((s) => shortDeckPresetFrom(s.shortDeck));

  return (
    <PageShell title={spec.name[lang]}>
      <section className="panel mb-5 animate-fade-up px-4 py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <VariantBadges spec={spec} size="md" />
          <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-semibold text-white/70">
            {t("houseRules")}: {t("aptRules")}
            {spec.high === "shortDeck" && sdPreset !== "apt" && ` · ${t(`sd_${sdPreset}` as MessageKey)}`}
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
        {spec.high === "shortDeck" && <ShortDeckOption />}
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
              <li key={d} className="flex min-h-14 items-center justify-between rounded-2xl border border-dashed border-white/10 px-4 text-white/45">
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

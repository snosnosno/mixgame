"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { getVariant } from "@/poker/variants/registry";
import { playableDrills } from "@/drills/registry";
import { useHouseRules, useSettings } from "@/stores/settings";
import { ruleLines } from "@/lib/ruleLines";
import { isDefaultRules } from "@/poker/rules/houseRules";
import { recordKey } from "@/stores/records";
import { PageShell } from "./Shell";
import { VariantBadges } from "./VariantBadges";
import { BoardReadingGuide } from "./BoardReadingGuide";
import { IconChevron, IconInfo } from "./Icons";
import { groupFor, groupVariants, isCommonDrill } from "@/lib/groups";
import { useToday } from "@/lib/useToday";
import { useAccess, useCredits } from "@/stores/credits";
import { COSTS, packFor } from "@/credits/catalog";
import { packName } from "./credits/Credits";

/** A locked pack's notice on its game pages: what it costs and where to get credits. */
function PackNotice({ id }: { id: string }) {
  const { lang, t } = useI18n();
  const today = useToday();
  const ready = useCredits((s) => s.ready);
  const access = useAccess(id, today);
  const pack = packFor(id);
  if (!pack || !ready || !today || (access !== "locked" && access !== "dayPass")) return null;
  return (
    <Link
      href="/store/"
      className="mb-3 flex items-center gap-3 rounded-2xl border border-gold-400/35 bg-gold-400/10 px-3 py-2.5 text-sm transition hover:bg-gold-400/20"
    >
      <span aria-hidden className="text-xl">
        {access === "dayPass" ? "🎟️" : "🔒"}
      </span>
      <span className="flex-1">
        <b className="block">{access === "dayPass" ? t("packDayActive") : t("lockTitle").replace("{pack}", packName(pack, lang))}</b>
        <span className="text-xs text-white/70">{t("packUnlock").replace("{n}", String(COSTS.unlock))} · {t("lockGoStore")}</span>
      </span>
      <IconChevron className="h-5 w-5 text-white/50" />
    </Link>
  );
}

/** Sibling games of the same group (NLH · LH · 6+): one tap switches the whole page. */
function GroupSwitch({ id }: { id: string }) {
  const { lang, t } = useI18n();
  const siblings = groupVariants(groupFor(id));
  if (siblings.length < 2) return null;
  return (
    <nav aria-label={t("variantSwitch")} className="mb-3 flex gap-1 rounded-2xl border border-white/10 bg-felt-950/50 p-1">
      {siblings.map((v) => {
        const on = v.id === id;
        return (
          <Link
            key={v.id}
            href={`/games/${v.id}/`}
            replace
            scroll={false}
            aria-current={on ? "page" : undefined}
            title={v.name[lang]}
            className={`flex min-h-11 flex-1 items-center justify-center rounded-xl px-2 text-[15px] font-bold transition ${
              on ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950 shadow-md" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {v.short}
          </Link>
        );
      })}
    </nav>
  );
}

/** Rule summary lines for the chosen language and the player's house rules. */
function useRuleLines(id: string): string[] {
  const { t } = useI18n();
  return ruleLines(t, getVariant(id), useHouseRules());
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
      <GroupSwitch id={id} />
      <PackNotice id={id} />
      <h2 className="eyebrow mb-2 px-1">{t("drills")}</h2>
      <ul className="flex flex-col gap-2">
        {spec.drills.filter((d) => !isCommonDrill(id, d)).map((d) => {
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
                  <span className="block text-xs text-white/75">{t(`drillHint_${d}` as MessageKey)}</span>
                </span>
                {rec && rec.plays > 0 && (
                  <span className="tabular flex shrink-0 flex-col items-end text-xs text-white/60">
                    <b className="text-base font-black text-gold-300">{best}</b>
                    {accuracy !== null ? `${accuracy}%` : t("statsPlays").replace("{n}", String(rec.plays))}
                  </span>
                )}
                <IconChevron className="h-5 w-5 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
              </Link>
            </li>
          );
        })}
      </ul>
      <section className="panel mt-5 animate-fade-up px-4 py-4">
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

      <BoardReadingGuide holeCards={spec.holeCards} open={guideOpen} onClose={() => setGuideOpen(false)} />
    </PageShell>
  );
}

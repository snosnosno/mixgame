"use client";

import { GROUPS, groupVariants } from "@/lib/groups";
import Link from "next/link";
import { Fragment } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { useSettings } from "@/stores/settings";
import { getVariant } from "@/poker/variants/registry";
import { hostedDrills } from "@/drills/registry";
import { MIN_ATTEMPTS, heatLevel, recentPlays, statsGrid, playableRecords, summary, weakDrills, weakTags } from "@/stats/stats";
import { formatDuration } from "@/lib/useToday";
import { PageShell } from "../Shell";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { useActiveTheme, useCreditState } from "@/stores/credits";
import { Fold } from "../Fold";
import { IconChips, IconDealing, IconStats } from "../Icons";
import { StartLink } from "../StartLink";
import { LinkRow } from "../LinkRow";
import { DealingStages } from "./DealingStages";
import { ExamHistory } from "./ExamHistory";
import { RecordsFile } from "./RecordsFile";
import { useTagLabel } from "../Weakness";
import { BadgeGrid, RankCard } from "../Progress";
import { progressStats } from "@/stores/progress";
import { fill } from "@/i18n/fill";

const pct = (x: number) => `${Math.round(x * 100)}`;

/** Heat colours from weak (red) to strong (gold); text labels carry the number, so colour is never the only cue. */
const HEAT = ["bg-lose/35 text-white", "bg-orange-400/35 text-white", "bg-gold-400/30 text-white", "bg-gold-400/55 text-felt-950", "bg-gold-300 text-felt-950"];

const dateText = (iso: string | null, lang: "ko" | "en") =>
  iso ? new Date(iso).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { month: "short", day: "numeric" }) : "-";

/** S12: game × drill heatmap, totals, weak spots and the recent daily mixes. */
export function Stats() {
  const { lang, t } = useI18n();
  const records = useSettings((s) => s.records);
  const daily = useSettings((s) => s.daily);
  const tagLabel = useTagLabel();
  const grid = statsGrid(records, GROUPS.flatMap(groupVariants), hostedDrills);
  const progress = progressStats({ records, daily: daily ?? {} });
  const { total } = useCreditState();
  const theme = useActiveTheme();
  const sum = summary(records);
  const playable = playableRecords(records, GROUPS.flatMap(groupVariants), hostedDrills);
  const weak = weakDrills(playable);
  const tags = weakTags(playable);
  const recent = recentPlays(playable);
  const days = Object.values(daily ?? {})
    .sort((a, b) => b.date.localeCompare(a.date) || a.mix.localeCompare(b.mix))
    .slice(0, 7);
  const drillName = (d: string) => t(`drill_${d}` as MessageKey);

  return (
    <PageShell title={t("statsTitle")} icon={<IconStats className="h-5 w-5" />} tab="records">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
        <RankCard stats={progress} />
        <dl className="panel grid grid-cols-3 divide-x divide-white/10 py-3 text-center">
          <div>
            <dt className="text-[13px] font-bold text-white/70">{t("statsOverall")}</dt>
            <dd className="tabular mt-1 text-2xl font-extrabold">{sum.accuracy === null ? "-" : `${pct(sum.accuracy)}%`}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-bold text-white/70">{t("statsTotalPlays")}</dt>
            <dd className="tabular mt-1 text-2xl font-extrabold">{sum.plays}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-bold text-white/70">{t("statsLastPlayed")}</dt>
            <dd className="tabular mt-1 text-2xl font-extrabold">{dateText(sum.lastPlayed, lang)}</dd>
          </div>
        </dl>

        {/* Nothing to show yet: say what will be here, and where to begin. */}
        {sum.plays === 0 && (
          <div className="panel flex flex-col items-center gap-3 px-5 py-6 text-center">
            <p className="text-lg font-extrabold">{t("statsEmpty")}</p>
            <p className="text-balance break-keep text-sm leading-relaxed text-white/75">{t("statsEmptyBody")}</p>
            <Link href="/" className="btn-primary mt-1 w-full max-w-xs">
              {t("statsEmptyStart")}
            </Link>
          </div>
        )}

        {sum.plays > 0 && <section aria-labelledby="weak-title" className="panel p-4">
          <h2 id="weak-title" className="mb-2 text-base font-extrabold">
            {t("statsWeakTitle")}
          </h2>
          {weak.length === 0 ? (
            <p className="text-sm text-white/65">{fill(t("statsWeakNone"), { n: MIN_ATTEMPTS })}</p>
          ) : (
            <ol className="space-y-1.5">
              {weak.map((w) => (
                <li key={`${w.variant}/${w.drill}`}>
                  <StartLink href={`/games/${w.variant}/${w.drill}/`} className="flex items-center justify-between gap-3 rounded-xl min-h-11 bg-lose/10 px-3 py-2 ring-1 ring-inset ring-lose/25 transition hover:bg-lose/20">
                    <span className="min-w-0 truncate font-bold">
                      {getVariant(w.variant).short} · {drillName(w.drill)}
                    </span>
                    <span className="tabular shrink-0 text-sm text-white/80">{fill(t(w.recent ? "statsAccuracyLately" : "statsAccuracyOf"), { acc: pct(w.accuracy), total: w.total })}</span>
                  </StartLink>
                </li>
              ))}
            </ol>
          )}
          {tags.length > 0 && (
            <>
              <h3 className="eyebrow mb-1.5 mt-4">{t("statsTagTitle")}</h3>
              <p className="mb-2 break-keep text-[13px] text-white/70">{t("statsTagHint")}</p>
              <ul className="space-y-1.5 text-sm">
                {tags.map((x) => (
                  <li key={`${x.drill}/${x.tag}`}>
                    <StartLink href={`/games/${x.variant}/${x.drill}/?focus=${x.tag}`} className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-felt-950/35 px-3 py-2 transition hover:bg-felt-950/55">
                      <span className="min-w-0">
                        <span className="text-white/60">
                          {getVariant(x.variant).short} · {drillName(x.drill)} ·{" "}
                        </span>
                        <b>{tagLabel(x.drill, x.tag)}</b>
                      </span>
                      <span className="tabular shrink-0 text-white/75">{fill(t("statsTagLine"), { wrong: x.wrong, seen: x.seen })}</span>
                    </StartLink>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>}

        <DealingStages />

        {(sum.plays > 0 || days.length > 0) && <section aria-labelledby="daily-title" className="panel p-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 id="daily-title" className="text-base font-extrabold">
              {t("statsDaily")}
            </h2>
            <Link href="/daily/" className="btn-gold h-11 px-3 py-0 text-sm">
              {t("dailyPlay")}
            </Link>
          </div>
          {days.length === 0 ? (
            <p className="text-sm text-white/65">{t("dailyNotPlayed")}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {days.map((d) => (
                <li key={`${d.date}/${d.mix}`} className="flex justify-between gap-3 rounded-xl bg-felt-950/35 px-3 py-1.5">
                  <span className="tabular">
                    {d.date} · <b>{t(`mix_${d.mix}` as MessageKey)}</b>
                  </span>
                  <span className="tabular font-bold text-gold-300">
                    {d.score} / {d.total} · {formatDuration(d.ms)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>}
        </div>

        <div className="flex flex-col gap-4">
        <ExamHistory />
        {recent.length > 0 && (
          <section aria-labelledby="recent-title" className="panel p-4">
            <h2 id="recent-title" className="mb-2 text-base font-extrabold">
              {t("statsRecent")}
            </h2>
            <ul className="divide-y divide-white/[0.07]">
              {recent.map((r) => (
                <li key={r.key}>
                  <Link href={`/games/${r.variant}/${r.drill}/`} className="flex min-h-14 items-center justify-between gap-3 py-2 transition hover:text-gold-200">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold">
                        {getVariant(r.variant).short} · {drillName(r.drill)}
                      </span>
                      <span className="tabular block text-[13px] text-white/70">
                        {fill(t("statsBest"), { n: r.best })} · {fill(t("statsPlays"), { n: r.plays })} · {dateText(r.lastPlayed, lang)}
                      </span>
                    </span>
                    <span className="tabular shrink-0 text-lg font-extrabold text-gold-300">{r.accuracy === null ? "-" : `${pct(r.accuracy)}%`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Fold title={t("statsHeatmap")}>
          <p className="mb-2 px-1 text-xs text-white/70">
            {t("statsLegend")}
            <span className="sm:hidden"> {t("statsScrollHint")}</span>
          </p>
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-felt-950/40">
            <table className="w-full border-separate border-spacing-1 text-center text-xs">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 bg-felt-900/95 px-2 text-left text-[11px] text-white/50" />
                  {grid.drills.map((d) => (
                    <th key={d} scope="col" className="min-w-11 px-0.5 pb-1 align-bottom text-[11px] font-bold leading-tight text-white/75">
                      {/* Short labels keep the header one line high; the full name is in the title and read out. */}
                      <abbr title={drillName(d)} aria-label={drillName(d)} className="no-underline">
                        {t(`drillShort_${d}` as MessageKey)}
                      </abbr>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((row) => {
                  const spec = getVariant(row.variant);
                  return (
                    <tr key={row.variant}>
                      <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-felt-900/95 px-2 text-left text-[13px] font-extrabold">
                        {spec.short}
                      </th>
                      {row.cells.map((c, i) => {
                        if (!c) return <td key={grid.drills[i]} aria-hidden />;
                        const level = heatLevel(c.accuracy);
                        const label = `${spec.name[lang]} · ${drillName(c.drill)}: ${c.accuracy === null ? t("statsNotPlayed") : `${pct(c.accuracy)}%`}`;
                        return (
                          <td key={c.drill} className="p-0">
                            <Link
                              href={`/games/${c.variant}/${c.drill}/`}
                              aria-label={label}
                              title={c.lastPlayed ? `${label} · ${t("statsLastPlayed")} ${dateText(c.lastPlayed, lang)}` : label}
                              className={`flex h-11 min-w-11 flex-col items-center justify-center rounded-lg leading-tight transition hover:ring-2 hover:ring-gold-300 ${level === null ? "border border-dashed border-white/15 text-white/35" : HEAT[level]}`}
                            >
                              <span className="tabular text-[13px] font-extrabold">{c.accuracy === null ? "·" : pct(c.accuracy)}</span>
                              {c.plays > 0 && <span className="tabular text-[9.5px] opacity-75">×{c.plays}</span>}
                            </Link>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* Key to the short column labels (touch screens have no hover title). */}
          <p className="mt-2 px-1 text-[11px] leading-relaxed text-white/55" aria-hidden>
            {grid.drills.map((d, i) => (
              <Fragment key={d}>
                {i > 0 && " · "}
                <span className="whitespace-nowrap">
                  <b className="text-white/75">{t(`drillShort_${d}` as MessageKey)}</b> {drillName(d)}
                </span>
              </Fragment>
            ))}
          </p>
        </Fold>

        <BadgeGrid stats={progress} />

        <RecordsFile />

        {CREDITS_ENABLED && (
          <div className="grid gap-2">
            <LinkRow href="/store/" title={t("storeTitle")} hint={t("creditsN").replace("{n}", String(total))} Icon={IconChips} />
            <LinkRow href="/store/#themes" title={t("themeTitle")} hint={t(`themeName_${theme ?? "felt"}`)} Icon={IconDealing} />
          </div>
        )}
        </div>
      </div>
    </PageShell>
  );
}

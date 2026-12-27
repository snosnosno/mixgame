"use client";

import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { useSettings } from "@/stores/settings";
import { badgeStates, dailyStreak, gradeFor, newBadges, progressStats, rankFor, type Grade, type ProgressStats, RANKS } from "@/stores/progress";

/** The figures badges and ranks are read from, for the saved records right now. */
export function useProgressStats(): ProgressStats {
  const records = useSettings((s) => s.records);
  const daily = useSettings((s) => s.daily);
  return progressStats({ records, daily });
}

/** Snapshot outside React (before and after a result is saved). */
export const progressNow = (): ProgressStats => {
  const { records, daily } = useSettings.getState();
  return progressStats({ records, daily });
};

/** Days in a row of today's mix, ending today or yesterday. */
export function useDailyStreak(today: string | null): number {
  const daily = useSettings((s) => s.daily);
  return today ? dailyStreak(daily, today) : 0;
}

/** Rank chip colors, from felt green up to gold. */
const RANK_TONE = [
  "from-white/25 to-white/10 text-white",
  "from-emerald-300/40 to-emerald-500/20 text-emerald-100",
  "from-sky-300/40 to-sky-500/20 text-sky-100",
  "from-indigo-300/40 to-indigo-500/20 text-indigo-100",
  "from-fuchsia-300/40 to-fuchsia-500/20 text-fuchsia-100",
  "from-rose-300/45 to-rose-500/25 text-rose-100",
  "from-amber-200/60 to-amber-500/30 text-amber-50",
  "from-gold-200 to-gold-500 text-felt-950",
] as const;

function RankMedal({ index, className = "h-12 w-12 text-lg" }: { index: number; className?: string }) {
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b font-black shadow-card ring-1 ring-white/20 ${RANK_TONE[index]} ${className}`}>
      {index + 1}
    </span>
  );
}

function RankBar({ progress, className = "" }: { progress: number; className?: string }) {
  return (
    <span className={`block h-2 overflow-hidden rounded-full bg-black/35 ${className}`}>
      <span className="block h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300 transition-[width] duration-700 ease-out" style={{ width: `${Math.round(progress * 100)}%` }} />
    </span>
  );
}

/** Home: my rank, level, experience and the way to the next rank. */
export function RankCard({ stats }: { stats: ProgressStats }) {
  const { t } = useI18n();
  const r = rankFor(stats.xp);
  const earned = badgeStates(stats).filter((b) => b.earned);
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5" aria-label={t("homeProgress")}>
      <RankMedal index={r.index} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-extrabold tracking-tight">
            <span className="tabular mr-1.5 text-xs font-bold text-gold-300">{t("rankLevel").replace("{n}", String(r.index + 1))}</span>
            {t(`rank_${r.rank}` as MessageKey)}
          </span>
          <span className="tabular shrink-0 text-xs text-white/60">
            {r.xp} {t("rankXp")}
          </span>
        </span>
        <RankBar progress={r.progress} />
        <span className="flex items-center justify-between gap-2 text-[11px] text-white/60">
          <span className="truncate">
            {r.next ? t("rankToNext").replace("{rank}", t(`rank_${r.next.rank}` as MessageKey)).replace("{n}", String(r.next.min - r.xp)) : t("rankTop")}
          </span>
          {earned.length > 0 && (
            <span className="shrink-0" aria-label={t("badgesEarned").replace("{n}", String(earned.length)).replace("{total}", String(badgeStates(stats).length))}>
              {earned.slice(-5).map((b) => (
                <span key={b.id} aria-hidden>
                  {b.icon}
                </span>
              ))}
            </span>
          )}
        </span>
      </span>
    </div>
  );
}

const GRADE_TONE: Record<Grade, string> = {
  S: "from-gold-200 to-gold-500 text-felt-950 shadow-[0_0_24px_rgb(250_204_21/0.45)]",
  A: "from-emerald-300 to-emerald-600 text-felt-950",
  B: "from-sky-300 to-sky-600 text-felt-950",
  C: "from-white/40 to-white/15 text-white",
  D: "from-red-300/60 to-lose/60 text-white",
};

/** A finished game's points, and the progress before and after it was saved. */
export interface Rewards {
  score: number;
  total: number;
  before: ProgressStats;
  after: ProgressStats;
}

/**
 * Results: the game's letter grade, experience gained, rank progress (with "rank up!") and any badges
 * earned by this game. `before` and `after` are progress snapshots around saving the result.
 */
export function ResultRewards({ score, total, before, after }: Rewards) {
  const { t } = useI18n();
  const grade = gradeFor(score, total);
  const was = rankFor(before.xp);
  const now = rankFor(after.xp);
  const gained = after.xp - before.xp;
  const rankedUp = now.index > was.index;
  const fresh = newBadges(before, after);
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-felt-950/40 px-3 py-2.5 text-left">
        <span
          className={`flex h-14 w-14 shrink-0 animate-pop items-center justify-center rounded-2xl bg-gradient-to-b text-3xl font-black ${GRADE_TONE[grade]}`}
          aria-label={`${t("gradeLabel")} ${grade}`}
        >
          {grade}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-extrabold">{t(`grade_${grade}` as MessageKey)}</span>
            {gained > 0 && <span className="tabular animate-pop text-sm font-extrabold text-gold-300">{t("xpGained").replace("{n}", String(gained))}</span>}
          </span>
          <span className="flex items-center gap-2 text-xs text-white/70">
            <RankMedal index={now.index} className="h-6 w-6 rounded-lg text-[11px]" />
            <span className="truncate">{t(`rank_${now.rank}` as MessageKey)}</span>
            {rankedUp && <span className="animate-pop rounded-full bg-gold-400 px-2 py-0.5 text-[11px] font-black text-felt-950">{t("rankUp")}</span>}
          </span>
          <RankBar progress={now.progress} />
        </span>
      </div>
      {fresh.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-2" aria-label={t("badgeNew")}>
          {fresh.map((b) => (
            <li key={b.id} className="flex animate-pop items-center gap-2 rounded-full border border-gold-400/50 bg-gold-400/15 py-1 pl-1.5 pr-3 text-sm font-bold text-gold-100">
              <span aria-hidden className="text-lg leading-none">
                {b.icon}
              </span>
              <span>
                <span className="mr-1 text-[10px] font-black uppercase tracking-wider text-gold-300">{t("badgeNew")}</span>
                {t(`badge_${b.id}` as MessageKey)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Stats page: every badge, earned or not, with progress toward the locked ones. */
export function BadgeGrid({ stats }: { stats: ProgressStats }) {
  const { t } = useI18n();
  const states = badgeStates(stats);
  const r = rankFor(stats.xp);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="eyebrow">{t("badgesTitle")}</h2>
        <span className="tabular text-xs text-white/60">
          {t("badgesEarned").replace("{n}", String(states.filter((b) => b.earned).length)).replace("{total}", String(states.length))}
        </span>
      </div>
      <RankCard stats={stats} />
      <ol className="flex flex-wrap gap-1 px-1">
        {RANKS.map((x, i) => (
          <li key={x.id} className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${i <= r.index ? "bg-gold-400/20 text-gold-100" : "bg-white/[0.04] text-white/45"}`}>
            {t(`rank_${x.id}` as MessageKey)} <span className="tabular opacity-70">{x.min}</span>
          </li>
        ))}
      </ol>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {states.map((b) => (
          <li
            key={b.id}
            className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 ${b.earned ? "border-gold-400/40 bg-gold-400/10" : "border-white/[0.06] bg-white/[0.02]"}`}
          >
            <span aria-hidden className={`text-2xl leading-none ${b.earned ? "" : "opacity-30 grayscale"}`}>
              {b.icon}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`truncate text-sm font-extrabold ${b.earned ? "text-gold-100" : "text-white/75"}`}>
                {t(`badge_${b.id}` as MessageKey)}
                {!b.earned && <span className="sr-only"> · {t("badgeLocked")}</span>}
              </span>
              <span className="text-[11px] leading-snug text-white/60">{t(`badgeDesc_${b.id}` as MessageKey)}</span>
              {!b.earned && (
                <span className="mt-1 flex items-center gap-1.5">
                  <RankBar progress={b.value / b.goal} className="h-1 flex-1" />
                  <span className="tabular text-[10px] text-white/50">
                    {b.value}/{b.goal}
                  </span>
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

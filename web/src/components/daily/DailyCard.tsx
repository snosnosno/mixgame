"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import { useDailyRecord } from "@/stores/settings";
import { formatDuration, useToday } from "@/lib/useToday";
import { getVariant } from "@/poker/variants/registry";
import { DAILY_MIX, dailyPlan } from "@/drills/daily/daily";
import { IconCalendar, IconChevron } from "../Icons";
import { useDailyStreak } from "../Progress";

const FAMILY_DOT = { board: "bg-gold-400 text-felt-950", stud: "bg-stud text-white", draw: "bg-draw text-white" } as const;

/** S1: the big "today's mix" card on the home page: date, today's game order and my record. */
export function DailyCard() {
  const { t } = useI18n();
  const today = useToday();
  const plan = today ? dailyPlan(today) : null;
  const record = useDailyRecord(today, DAILY_MIX);
  const streak = useDailyStreak(today);
  return (
    <Link
      href="/daily/"
      className="group relative block overflow-hidden rounded-[24px] border border-gold-400/35 bg-gradient-to-br from-gold-400/20 via-felt-800/60 to-draw/40 p-4 shadow-lift transition hover:border-gold-300/70 active:scale-[0.99] sm:p-5"
    >
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-stud/30 blur-2xl" />
      <span className="relative flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-ivory to-ivory-edge text-felt-800 shadow-card">
          <IconCalendar className="h-7 w-7" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="eyebrow tabular">
            {t(`mix_${DAILY_MIX}`)} · {today ?? "…"}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-2xl font-black tracking-tight">{t("dailyTitle")}</span>
            {streak >= 2 && (
              <span className="tabular rounded-full bg-gradient-to-r from-red-500 to-orange-400 px-2 py-0.5 text-xs font-black text-white">
                🔥 {t("dailyStreakN").replace("{n}", String(streak))}
              </span>
            )}
          </span>
          <span className="text-xs text-white/65">{t("dailyTagline")}</span>
        </span>
        <IconChevron className="mt-3 h-5 w-5 shrink-0 text-white/50 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
      </span>
      <span className="relative mt-3 flex flex-wrap gap-1" aria-label={t("dailyRotation")}>
        {(plan?.segments ?? []).map((s, i) => {
          const spec = getVariant(s.variant);
          return (
            <span key={s.variant} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-extrabold tracking-wide ${FAMILY_DOT[spec.family]}`}>
              <span className="tabular opacity-60">{i + 1}</span>
              {spec.short}
            </span>
          );
        })}
      </span>
      <span className="relative mt-3 flex items-center justify-between gap-3 rounded-2xl bg-felt-950/45 px-3 py-2">
        <span className="text-sm">
          <span className="eyebrow mr-2">{t("dailyTodayBest")}</span>
          <b className="tabular text-gold-300">{record ? `${record.score} / ${record.total} · ${formatDuration(record.ms)}` : <span className="font-semibold text-white/55">{t("dailyNotPlayed")}</span>}</b>
        </span>
        <span className="btn-primary h-9 shrink-0 px-4 py-0 text-sm">{t("dailyPlay")}</span>
      </span>
    </Link>
  );
}

/** Today's mix in one line, on the home page. */
export function DailyRow() {
  const { t } = useI18n();
  const today = useToday();
  const record = useDailyRecord(today, DAILY_MIX);
  const streak = useDailyStreak(today);
  return (
    <Link href="/daily/" className="flex min-h-14 items-center gap-3 rounded-2xl border border-gold-400/40 bg-gradient-to-r from-gold-400/20 to-gold-400/5 px-3 py-2 transition hover:border-gold-300/70 active:scale-[0.99]">
      <IconCalendar className="h-7 w-7 shrink-0 text-gold-300" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2 font-extrabold tracking-tight">
          {t("dailyTitle")}
          {streak >= 2 && <span className="tabular whitespace-nowrap rounded-full bg-gradient-to-r from-red-500 to-orange-400 px-2 text-xs font-black leading-5 text-white">🔥 {t("dailyStreakN").replace("{n}", String(streak))}</span>}
        </span>
        <span className="tabular text-xs text-white/70">{record ? `${t("dailyTodayBest")} ${record.score} / ${record.total}` : t("dailyTagline")}</span>
      </span>
      <IconChevron className="h-5 w-5 shrink-0 text-white/50" />
    </Link>
  );
}

"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { fill } from "@/i18n/fill";
import { formatDuration } from "@/lib/useToday";
import { getVariant } from "@/poker/variants/registry";
import { MIX_IDS, subtotals, weakestSegment, type DailyPlan, type MixId } from "@/drills/daily/daily";
import type { ProgressStats } from "@/stores/progress";
import { ShareResult } from "../ShareResult";
import { VariantBadges } from "../VariantBadges";
import { IconHistory, IconPlay } from "../Icons";
import { ResultRewards } from "../Progress";
import { AdBanner, CreditsGained, RewardedAdButton } from "../credits/Credits";
import { drillName, possibleOf, scoreOf, type Played } from "./segments";

/** Today's mix screens: start, status bar, game-change card and result (the flow is DailyRunner). */

export function OrderList({ plan }: { plan: DailyPlan }) {
  const { lang, t } = useI18n();
  return (
    <ol className="space-y-1.5 text-left">
      {plan.segments.map((s, i) => {
        const spec = getVariant(s.variant);
        return (
          <li key={s.variant} className="flex items-center gap-2.5 rounded-xl bg-felt-950/35 px-3 py-2">
            <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{spec.name[lang]}</span>
              <span className="block truncate text-xs text-white/60">{drillName(t, s.drill)}</span>
            </span>
            <VariantBadges spec={spec} />
          </li>
        );
      })}
    </ol>
  );
}

export function MixPicker({ mix, onMix }: { mix: MixId; onMix: (m: MixId) => void }) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t("dailyRotation")} className="flex gap-1 rounded-2xl border border-white/10 bg-felt-950/50 p-1">
      {MIX_IDS.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mix === m}
          onClick={() => onMix(m)}
          className={`h-11 flex-1 whitespace-nowrap rounded-xl px-1 text-[15px] font-bold transition ${mix === m ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950 shadow-md" : "text-white/70 hover:bg-white/10"}`}
        >
          {t(`mix_${m}` as MessageKey)}
        </button>
      ))}
    </div>
  );
}

export function DailyStart({
  plan,
  mix,
  onMix,
  best,
  onStart,
}: {
  plan: DailyPlan | null;
  mix: MixId;
  onMix: (m: MixId) => void;
  best: { score: number; total: number; ms: number } | null;
  onStart: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-fade-up flex-col gap-4 p-5 text-center">
      <div>
        <p className="eyebrow tabular">{plan?.date ?? "…"}</p>
        <h2 className="mt-1 text-3xl font-black tracking-tight">{t("dailyTitle")}</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/70">{fill(t("dailyDescription"), { mix: t(`mix_${mix}` as MessageKey), games: plan?.segments.length ?? "…", n: plan?.segments[0]?.questions ?? 3 })}</p>
      </div>
      <MixPicker mix={mix} onMix={onMix} />
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-felt-950/40 px-4 py-2.5">
        <span className="eyebrow">{t("dailyTodayBest")}</span>
        <span className="tabular font-extrabold text-gold-300">{best ? `${best.score} / ${best.total} · ${formatDuration(best.ms)}` : <span className="text-white/50">{t("dailyNotPlayed")}</span>}</span>
      </div>
      {/* Start sits above the game list, so it is on the first screen of a phone. */}
      <button type="button" className="btn-primary text-lg" disabled={!plan} onClick={onStart}>
        <IconPlay className="h-4 w-4" /> {t("startGame")}
      </button>
      {plan && <OrderList plan={plan} />}
    </div>
  );
}

export function DailyStatus({ plan, segment, n, score, elapsed }: { plan: DailyPlan; segment: number; n: number; score: number; elapsed: number }) {
  const { t } = useI18n();
  const s = plan.segments[segment];
  return (
    <div className="mb-3 flex items-center gap-3 [@media(max-height:760px)]:mb-2 flat:mb-1!">
      <div className="panel flex items-baseline gap-2 px-4 py-2 [@media(max-height:760px)]:py-1.5 flat:py-0.5!">
        <span className="eyebrow">{t("score")}</span>
        <span key={score} className="tabular animate-pop text-2xl font-extrabold leading-none text-gold-300">
          {score}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex gap-1" aria-hidden>
          {plan.segments.map((x, i) => (
            <span key={x.variant} className={`h-1.5 flex-1 rounded-full ${i < segment ? "bg-gold-400" : i === segment ? "bg-gold-200" : "bg-black/35"}`} />
          ))}
        </div>
        <p className="mt-1 flex justify-between gap-2 text-xs font-bold text-white/70">
          <span className="tabular shrink-0">{fill(t("dailyGameOf"), { n: segment + 1, total: plan.segments.length })}</span>
          {n > 0 && <span className="tabular shrink-0">{fill(t("dailyQuestionOf"), { n, total: s.questions })}</span>}
        </p>
      </div>
      <div className="tabular panel px-3 py-2 text-sm font-extrabold text-gold-200" role="timer" aria-label={t("dailyTime")}>
        {formatDuration(elapsed)}
      </div>
    </div>
  );
}

export function Interstitial({ plan, segment }: { plan: DailyPlan; segment: number }) {
  const { lang, t } = useI18n();
  const s = plan.segments[segment];
  const spec = getVariant(s.variant);
  return (
    <div role="status" className="flex flex-1 animate-pop flex-col items-center justify-center gap-3 py-10 text-center">
      <p className="eyebrow">{fill(t("dailyGameOf"), { n: segment + 1, total: plan.segments.length })}</p>
      <p className="text-6xl font-black tracking-tight text-gold-300 drop-shadow">{spec.short}</p>
      <p className="text-balance break-keep text-3xl font-black">{spec.name[lang]}</p>
      <VariantBadges spec={spec} size="md" />
      <p className="rounded-full border border-white/15 bg-white/[0.06] px-5 py-1.5 text-xl font-extrabold text-white">{drillName(t, s.drill)}</p>
    </div>
  );
}

export function DailyResult({
  plan,
  log,
  ms,
  isNewBest,
  rewards,
  creditsGained,
  best,
  onReview,
  onPlayAgain,
}: {
  plan: DailyPlan;
  log: Played[];
  ms: number;
  isNewBest: boolean;
  rewards: { before: ProgressStats; after: ProgressStats; streak: number } | null;
  creditsGained: number;
  best: { score: number; total: number; ms: number } | null;
  onReview: () => void;
  onPlayAgain: () => void;
}) {
  const { lang, t } = useI18n();
  const answers = log.map((p) => ({ segment: p.segment, score: scoreOf(plan, p), possible: possibleOf(plan, p) }));
  const subs = subtotals(plan, answers);
  const score = answers.reduce((s, a) => s + a.score, 0);
  const total = answers.reduce((s, a) => s + a.possible, 0);
  const weakest = weakestSegment(subs);
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center">
      <p className="eyebrow">
        {t("dailyResult")} · {plan.date} · {t(`mix_${plan.mix}` as MessageKey)}
      </p>
      <div>
        <div className="tabular text-6xl font-black leading-none tracking-tight text-gold-300 drop-shadow">
          {score}
          <span className="text-2xl text-white/60"> / {total}</span>
        </div>
        <div className="mt-1 text-sm text-white/60">{t("finalScore")}</div>
      </div>
      {(isNewBest || (rewards?.streak ?? 0) >= 2) && (
        <p className="flex flex-wrap justify-center gap-2">
          {isNewBest && <span className="rounded-full border border-gold-400/50 bg-gold-400/15 px-4 py-1 text-sm font-bold text-gold-200">{t("dailyNewBest")}</span>}
          {rewards && rewards.streak >= 2 && (
            <span className="rounded-full bg-gradient-to-r from-red-500 to-orange-400 px-4 py-1 text-sm font-black text-white">
              🔥 {t("dailyStreakN").replace("{n}", String(rewards.streak))}
            </span>
          )}
        </p>
      )}
      <dl className="grid w-full grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-felt-950/40 py-3">
        <div>
          <dt className="eyebrow">{t("accuracy")}</dt>
          <dd className="tabular mt-1 text-xl font-extrabold">{total > 0 ? Math.round((score / total) * 100) : 0}%</dd>
        </div>
        <div>
          <dt className="eyebrow">{t("dailyTime")}</dt>
          <dd className="tabular mt-1 text-xl font-extrabold">{formatDuration(ms)}</dd>
        </div>
        <div>
          <dt className="eyebrow">{t("dailyTodayBest")}</dt>
          <dd className="tabular mt-1 text-xl font-extrabold">{best ? `${best.score}/${best.total}` : "-"}</dd>
        </div>
      </dl>
      {rewards && <ResultRewards score={score} total={total} before={rewards.before} after={rewards.after} />}
      <CreditsGained n={creditsGained} />
      <RewardedAdButton quiet />
      {total > 0 && (
        <ShareResult
          eyebrow={t(`mix_${plan.mix}` as MessageKey)}
          title={t("dailyTitle")}
          score={score}
          total={total}
          facts={[
            { label: t("accuracy"), value: `${Math.round((score / total) * 100)}%` },
            { label: t("dailyTime"), value: formatDuration(ms) },
            ...(rewards && rewards.streak >= 2 ? [{ label: t("shareDays"), value: t("dailyStreakN").replace("{n}", String(rewards.streak)) }] : []),
          ]}
          date={plan.date}
          path="/daily/"
          event={["daily", plan.mix]}
        />
      )}
      <section className="w-full text-left" aria-label={t("dailyByGame")}>
        <h3 className="eyebrow mb-1.5">{t("dailyByGame")}</h3>
        <ol className="space-y-1">
          {subs.map((x) => {
            const s = plan.segments[x.segment];
            const spec = getVariant(s.variant);
            const full = x.possible > 0 && x.score === x.possible;
            return (
              <li key={s.variant} className={`flex items-center gap-2 rounded-xl px-3 py-1.5 ${x.segment === weakest ? "bg-lose/12 ring-1 ring-lose/30" : "bg-felt-950/35"}`}>
                <span className="min-w-0 flex-1 truncate text-sm">
                  <b>{spec.short}</b> <span className="text-white/60">· {drillName(t, s.drill)}</span>
                </span>
                <span className={`tabular text-sm font-extrabold ${full ? "text-win" : x.score === 0 ? "text-lose" : "text-white/90"}`}>
                  {x.score}/{x.possible}
                </span>
              </li>
            );
          })}
        </ol>
        {weakest !== null && <p className="mt-2 text-sm font-semibold text-lose">{fill(t("dailyWeakest"), { game: getVariant(plan.segments[weakest].variant).name[lang] })}</p>}
      </section>
      <div className="flex w-full gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={onReview}>
          <IconHistory /> {t("review")}
        </button>
        <button type="button" className="btn-primary flex-1" onClick={onPlayAgain}>
          <IconPlay className="h-4 w-4" /> {t("playAgain")}
        </button>
      </div>
      <Link href="/stats/" className="text-sm font-bold text-white/60 underline underline-offset-4 hover:text-white">
        {t("statsTitle")}
      </Link>
      <AdBanner />
    </div>
  );
}


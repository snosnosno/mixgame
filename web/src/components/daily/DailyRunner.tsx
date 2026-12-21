"use client";

import { track } from "@/lib/analytics";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { useDailyRecord, useSettings } from "@/stores/settings";
import { playSound } from "@/lib/sound";
import { formatDuration, useToday } from "@/lib/useToday";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant } from "@/poker/variants/registry";
import { drillFor } from "@/drills/registry";
import { DEFAULT_MIX, dailyPlan, isMixId, MIX_IDS, subtotals, weakestSegment, type DailyPlan, type MixId } from "@/drills/daily/daily";
import { useNotes } from "@/stores/notes";
import { PageShell } from "../Shell";
import { ReviewNav } from "../ReviewNav";
import { ShareResult } from "../ShareResult";
import { usePreloadDeck } from "../PlayingCard";
import { VariantBadges } from "../VariantBadges";
import { IconCalendar, IconHistory, IconPlay } from "../Icons";
import { AdGate } from "../AdGate";
import { adDue, countGame } from "@/ads/gate";
import { DRILL_UI } from "../drills/index";
import { progressNow, ResultRewards } from "../Progress";
import { badgeStates, dailyStreak, newBadges, rankFor, type ProgressStats } from "@/stores/progress";
import { claimProgress, earnCredits, useAdFree } from "@/stores/credits";
import { AdBanner, CreditsGained, RewardedAdButton } from "../credits/Credits";

type Phase = "start" | "ad" | "intro" | "playing" | "over" | "review";
/** The game-change card stays this long (plan/03-design.md S11). */
export const INTERSTITIAL_MS = 800;
const FEEDBACK_MS = 900;
/** A miss stays longer so the right answer can be read (the daily mix is a race, so it never waits). */
const MISS_MS = 3000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill has its own question/answer types
type Played = { segment: number; n: number; q: any; a: any };

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
const drillName = (t: (k: MessageKey) => string, drill: string) => t(`drill_${drill}` as MessageKey);

function uiOf(plan: DailyPlan, segment: number) {
  return DRILL_UI[plan.segments[segment].drill]!;
}

function makeQuestion(plan: DailyPlan, segment: number, n: number): Played {
  const s = plan.segments[segment];
  const spec = getVariant(s.variant);
  const q = drillFor(spec, s.drill)!.generate(spec, createRng(`${s.seed}:${n}`), { players: s.players, rules: APT_HOUSE_RULES });
  return { segment, n, q, a: uiOf(plan, segment).begin(q) };
}

const scoreOf = (plan: DailyPlan, p: Played) => uiOf(plan, p.segment).points(p.q, p.a);
const possibleOf = (plan: DailyPlan, p: Played) => uiOf(plan, p.segment).possible(p.q);

/** Seconds since `since` while running, ticking once a second. */
function useElapsed(running: boolean, since: number) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    if (!running) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- start the clock from the run's start
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return Math.max(0, now - since);
}

/** S11: today's rotation, one short block of questions per game with a game-change card between them. */
export function DailyRunner() {
  const { lang, t } = useI18n();
  usePreloadDeck();
  const today = useToday();
  const adFree = useAdFree();
  const [mix, setMix] = useState<MixId>(DEFAULT_MIX);
  const [phase, setPhase] = useState<Phase>("start");
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  const [segment, setSegment] = useState(0);
  const [current, setCurrent] = useState<Played | null>(null);
  const [log, setLog] = useState<Played[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [finalMs, setFinalMs] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);
  const [rewards, setRewards] = useState<{ before: ProgressStats; after: ProgressStats; streak: number } | null>(null);
  const [creditsGained, setCreditsGained] = useState(0);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [announce, setAnnounce] = useState("");
  const phaseRef = useRef<Phase>("start");
  const logRef = useRef<Played[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submitDaily = useSettings((s) => s.submitDaily);
  const shownPlan = plan ?? (today ? dailyPlan(today, mix) : null);
  const record = useDailyRecord(shownPlan?.date ?? null, mix);
  const elapsed = useElapsed(phase === "intro" || phase === "playing", startedAt);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  // A link can name the rotation (?mix=horse).
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("mix");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after hydration
    if (isMixId(m)) setMix(m);
  }, []);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const enter = (p: DailyPlan, seg: number) => {
    setSegment(seg);
    setCurrent(null);
    go("intro");
    timerRef.current = setTimeout(() => {
      if (phaseRef.current !== "intro") return;
      setCurrent(makeQuestion(p, seg, 1));
      go("playing");
    }, INTERSTITIAL_MS);
  };

  const start = () => {
    if (!today) return;
    clearTimeout(timerRef.current);
    if (adDue(adFree)) return go("ad");
    const p = dailyPlan(today, mix);
    setPlan(p);
    logRef.current = [];
    setLog([]);
    setAnnounce("");
    setIsNewBest(false);
    setRewards(null);
    setCreditsGained(0);
    setStartedAt(Date.now());
    track("daily-start", p.mix);
    enter(p, 0);
  };

  const finish = (p: DailyPlan, entries: Played[], since: number) => {
    const ms = Date.now() - since;
    setFinalMs(ms);
    const score = entries.reduce((s, e) => s + scoreOf(p, e), 0);
    const total = entries.reduce((s, e) => s + possibleOf(p, e), 0);
    const before = progressNow();
    const newBest = submitDaily({ date: p.date, mix: p.mix, score, total, ms });
    const after = progressNow();
    countGame();
    setIsNewBest(newBest);
    const streak = dailyStreak(useSettings.getState().daily, p.date);
    setRewards({ before, after, streak });
    void (async () => {
      let n = await earnCredits("daily", p.date);
      if (streak > 0 && streak % 7 === 0) n += await earnCredits("daily7", p.date);
      n += await claimProgress(badgeStates(after).filter((b) => b.earned).map((b) => b.id), rankFor(after.xp).index);
      setCreditsGained(n);
    })();
    if (newBest || rankFor(after.xp).index > rankFor(before.xp).index || newBadges(before, after).length > 0) setTimeout(() => playSound("fanfare"), 250);
    track("daily-finish", p.mix);
    go("over");
  };

  const answer = (a: Played["a"]) => {
    if (!current || !plan || phaseRef.current !== "playing") return;
    const ui = uiOf(plan, current.segment);
    const next = { ...current, a };
    setCurrent(next);
    if (!ui.isDone(next.q, a)) return;
    const entries = [...logRef.current, next];
    logRef.current = entries;
    setLog(entries);
    const right = ui.points(next.q, a) === ui.possible(next.q);
    playSound(right ? "correct" : "wrong");
    if (!right) {
      const seg = plan.segments[next.segment];
      useNotes.getState().miss({ variant: seg.variant, drill: seg.drill, seed: `${seg.seed}:${next.n}`, players: seg.players });
    }
    setAnnounce(`${entries.length}. ${t(right ? "correctTitle" : "wrongTitle")}`);
    const since = startedAt;
    timerRef.current = setTimeout(() => {
      if (phaseRef.current !== "playing") return;
      const seg = plan.segments[next.segment];
      if (next.n < seg.questions) setCurrent(makeQuestion(plan, next.segment, next.n + 1));
      else if (next.segment + 1 < plan.segments.length) enter(plan, next.segment + 1);
      else finish(plan, entries, since);
    }, right ? FEEDBACK_MS : MISS_MS);
  };

  const leave = () => {
    clearTimeout(timerRef.current);
    go(phase === "review" ? "over" : "start");
  };

  // The game on screen: the header names it large while playing and reviewing.
  const shown = plan && (phase === "intro" || phase === "playing") ? plan.segments[segment] : plan && phase === "review" && log[reviewIndex] ? plan.segments[log[reviewIndex].segment] : null;
  const shownSpec = shown && getVariant(shown.variant);
  const score = plan ? log.reduce((s, e) => s + scoreOf(plan, e), 0) : 0;

  return (
    <PageShell title={shown ? drillName(t, shown.drill) : t("dailyTitle")} game={shownSpec ? { short: shownSpec.short, name: shownSpec.name[lang] } : undefined} icon={<IconCalendar className="h-5 w-5" />} onBack={phase === "start" || phase === "ad" || phase === "over" ? undefined : leave}>
      {phase === "start" && (
        <DailyStart
          plan={shownPlan}
          mix={mix}
          onMix={setMix}
          best={record ? { score: record.score, total: record.total, ms: record.ms } : null}
          onStart={start}
        />
      )}

      {phase === "ad" && <AdGate onDone={start} onLater={() => go("start")} />}

      {(phase === "intro" || phase === "playing") && plan && (
        <>
          <p aria-live="polite" className="sr-only">
            {announce}
          </p>
          <DailyStatus plan={plan} segment={segment} n={current?.n ?? 0} score={score} elapsed={elapsed} />
          {phase === "intro" && <Interstitial plan={plan} segment={segment} />}
          {phase === "playing" &&
            current &&
            (() => {
              const ui = uiOf(plan, current.segment);
              return (
                <div data-first={current.n === 1 || undefined}>
                  <ui.Play key={`${current.segment}:${current.n}`} spec={getVariant(plan.segments[current.segment].variant)} q={current.q} a={current.a} onChange={answer} />
                </div>
              );
            })()}
        </>
      )}

      {phase === "over" && plan && (
        <DailyResult
          plan={plan}
          log={log}
          ms={finalMs}
          isNewBest={isNewBest}
          rewards={rewards}
          creditsGained={creditsGained}
          best={record ? { score: record.score, total: record.total, ms: record.ms } : null}
          onReview={() => {
            setReviewIndex(0);
            go("review");
          }}
          onPlayAgain={start}
        />
      )}

      {phase === "review" &&
        plan &&
        log[reviewIndex] &&
        (() => {
          const p = log[reviewIndex];
          const s = plan.segments[p.segment];
          const spec = getVariant(s.variant);
          const ui = uiOf(plan, p.segment);
          return (
            <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")}>
              <p className="flex items-center justify-center gap-2 text-sm font-bold text-white/80">
                <VariantBadges spec={spec} /> {drillName(t, s.drill)}
              </p>
              <ui.Review key={`${p.segment}:${p.n}`} spec={spec} q={p.q} a={p.a} />
              <p className="text-center text-xs text-white/60">
                {plan.date} · {t(`mix_${plan.mix}` as MessageKey)} · {spec.name[lang]} {t("question")} {p.n}
              </p>
            </ReviewNav>
          );
        })()}
    </PageShell>
  );
}

function OrderList({ plan }: { plan: DailyPlan }) {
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

function DailyStart({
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

function DailyStatus({ plan, segment, n, score, elapsed }: { plan: DailyPlan; segment: number; n: number; score: number; elapsed: number }) {
  const { t } = useI18n();
  const s = plan.segments[segment];
  return (
    <div className="mb-3 flex items-center gap-3">
      <div className="panel flex items-baseline gap-2 px-4 py-2">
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

function Interstitial({ plan, segment }: { plan: DailyPlan; segment: number }) {
  const { lang, t } = useI18n();
  const s = plan.segments[segment];
  const spec = getVariant(s.variant);
  return (
    <div role="status" className="flex flex-1 animate-pop flex-col items-center justify-center gap-3 py-10 text-center">
      <p className="eyebrow">{fill(t("dailyGameOf"), { n: segment + 1, total: plan.segments.length })}</p>
      <p className="text-6xl font-black tracking-tight text-gold-300 drop-shadow">{spec.short}</p>
      <p className="text-xl font-extrabold">{spec.name[lang]}</p>
      <VariantBadges spec={spec} size="md" />
      <p className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-1 text-sm font-bold text-white/85">{drillName(t, s.drill)}</p>
    </div>
  );
}

function DailyResult({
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


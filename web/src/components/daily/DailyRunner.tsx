"use client";

import { track } from "@/lib/analytics";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { useDailyRecord, useSettings } from "@/stores/settings";
import { playSound } from "@/lib/sound";
import { useToday } from "@/lib/useToday";
import { getVariant } from "@/poker/variants/registry";
import { table3DReady } from "../quiz/keeper";
import { DAILY_MIX, dailyPlan, type DailyPlan } from "@/drills/daily/daily";
import { loadRound, replay, saveRound } from "@/drills/savedRound";
import { fill } from "@/i18n/fill";
import { useBackGuard } from "@/lib/useBackGuard";
import { ResumeCard } from "../ResumeCard";
import { PageShell } from "../Shell";
import { PLAY_AREA } from "../Dock";
import { ReviewNav } from "../ReviewNav";
import { usePreloadDeck } from "../PlayingCard";
import { VariantBadges } from "../VariantBadges";
import { IconCalendar } from "../Icons";
import { progressNow } from "../Progress";
import { dailyStreak, newBadges, rankFor, type ProgressStats } from "@/stores/progress";
import { earnCredits } from "@/stores/credits";
import { DailyResult, DailyStart, DailyStatus, Interstitial } from "./DailyParts";
import { drillName, gameAnswers, makeQuestion, marks, noteMiss, noteQuestion, possibleOf, questionAt, scoreOf, uiOf, type Played } from "./segments";

type Phase = "start" | "intro" | "playing" | "over" | "review";
/** The game-change card stays this long (plan/03-design.md S11). */
export const INTERSTITIAL_MS = 800;
const FEEDBACK_MS = 900;
/** A miss stays longer so the right answer can be read (the daily mix is a race, so it never waits). */
const MISS_MS = 3000;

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

const SAVED = "daily";
/** When a mix that has taken `ms` so far would have begun. */
const startOf = (ms: number) => Date.now() - ms;
/** Today's mix left unfinished, with its questions dealt again; yesterday's is over. */
function loadMix(today: string): { plan: DailyPlan; log: Played[]; ms: number } | null {
  const round = loadRound(SAVED);
  if (!round || round.seed !== today) return null;
  const plan = dailyPlan(today);
  const log = replay(round.answers, (i) => questionAt(plan, i)!, (p) => {
    const ui = uiOf(plan, p.segment);
    return ui.isDone(p.q, p.a) ? ui.points(p.q, p.a) === ui.possible(p.q) : null;
  });
  return log && { plan, log, ms: round.ms ?? 0 };
}

/** S11: today's rotation, one short block of questions per game with a game-change card between them. */
export function DailyRunner() {
  const { lang, t } = useI18n();
  usePreloadDeck();
  const today = useToday();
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
  const [no3D, setNo3D] = useState(false);
  const [saved, setSaved] = useState<ReturnType<typeof loadMix>>(null);
  const [resuming, setResuming] = useState(false);
  const phaseRef = useRef<Phase>("start");
  const logRef = useRef<Played[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submitDaily = useSettings((s) => s.submitDaily);
  const shownPlan = plan ?? (today ? dailyPlan(today) : null);
  const record = useDailyRecord(shownPlan?.date ?? null, DAILY_MIX);
  const elapsed = useElapsed(phase === "intro" || phase === "playing", startedAt);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the storage once the day is known
  useEffect(() => void (today && setSaved(loadMix(today))), [today]);

  // Kept after every answer and every second.
  useEffect(() => {
    if (!plan || (phase !== "intro" && phase !== "playing") || phaseRef.current !== phase) return;
    saveRound(SAVED, { seed: plan.date, ms: elapsed, answers: log.map((p) => ({ a: p.a, right: scoreOf(plan, p) === possibleOf(plan, p) })) });
  }, [plan, phase, log, elapsed]);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const enter = (p: DailyPlan, seg: number) => {
    setSegment(seg);
    // The table of the last game stays under the card.
    if (seg === 0) setCurrent(null);
    go("intro");
    timerRef.current = setTimeout(() => {
      if (phaseRef.current !== "intro") return;
      setCurrent(makeQuestion(p, seg, 1));
      go("playing");
    }, INTERSTITIAL_MS);
  };

  const start = async () => {
    if (!today) return;
    clearTimeout(timerRef.current);
    // Every day has a showdown, and that is on the 3D table.
    const ready = await table3DReady();
    setNo3D(!ready);
    if (!ready) return go("start");
    const p = dailyPlan(today);
    setPlan(p);
    logRef.current = [];
    setLog([]);
    setAnnounce("");
    setIsNewBest(false);
    setRewards(null);
    setCreditsGained(0);
    setStartedAt(Date.now());
    setSaved(null);
    track("daily-start", p.mix);
    enter(p, 0);
  };

  /** Goes on with the next question; the time away does not count. */
  const resume = async () => {
    if (!saved || resuming) return;
    setResuming(true);
    const ready = await table3DReady();
    setResuming(false);
    setNo3D(!ready);
    if (!ready) return;
    const { plan: p, log: entries, ms } = saved;
    const since = startOf(ms);
    setSaved(null);
    setPlan(p);
    logRef.current = entries;
    setLog(entries);
    setAnnounce("");
    setIsNewBest(false);
    setRewards(null);
    setCreditsGained(0);
    setStartedAt(since);
    const next = questionAt(p, entries.length);
    // All answered, and left before the result.
    if (!next) return finish(p, entries, since);
    setCurrent(next);
    if (next.n === 1) return enter(p, next.segment);
    setSegment(next.segment);
    go("playing");
  };

  const finish = (p: DailyPlan, entries: Played[], since: number) => {
    saveRound(SAVED, null);
    const ms = Date.now() - since;
    setFinalMs(ms);
    const score = entries.reduce((s, e) => s + scoreOf(p, e), 0);
    const total = entries.reduce((s, e) => s + possibleOf(p, e), 0);
    const before = progressNow();
    // The same questions again the same day say little about the types.
    if (!record) useSettings.getState().submitAnswers(gameAnswers(p, entries));
    const newBest = submitDaily({ date: p.date, mix: p.mix, score, total, ms });
    const after = progressNow();
    setIsNewBest(newBest);
    const streak = dailyStreak(useSettings.getState().daily, p.date);
    setRewards({ before, after, streak });
    void (async () => {
      setCreditsGained(await earnCredits("daily", p.date));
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
    if (!right) noteMiss(plan, next);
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
    if (phase === "review") return go("over");
    // The mix waits on the start screen.
    if (today) setSaved(loadMix(today));
    go("start");
  };
  useBackGuard(phase === "intro" || phase === "playing", leave);

  // The game on screen: the header names it large while playing and reviewing.
  const shown = plan && (phase === "intro" || phase === "playing") ? plan.segments[segment] : plan && phase === "review" && log[reviewIndex] ? plan.segments[log[reviewIndex].segment] : null;
  const shownSpec = shown && getVariant(shown.variant);
  const score = plan ? log.reduce((s, e) => s + scoreOf(plan, e), 0) : 0;

  return (
    <PageShell title={shown ? drillName(t, shown.drill) : t("dailyTitle")} game={shownSpec ? { short: shownSpec.short, name: shownSpec.name[lang] } : undefined} icon={<IconCalendar className="h-5 w-5" />} backHref="/challenge/" onBack={phase === "start" || phase === "over" ? undefined : leave} view={`${phase}:${segment}:${current?.n}`} wide={phase === "intro" || phase === "playing"}>
      {phase === "start" && saved && <ResumeCard what={fill(t("savedQuestions"), { n: saved.log.length, of: saved.plan.segments.reduce((n, s) => n + s.questions, 0) })} note={t("savedMixNote")} busy={resuming} onResume={() => void resume()} />}
      {phase === "start" && (
        <DailyStart
          plan={shownPlan}
          best={record ? { score: record.score, total: record.total, ms: record.ms } : null}
          error={no3D ? t("dealNo3d") : ""}
          onStart={() => void start()}
        />
      )}


      {(phase === "intro" || phase === "playing") && plan && (
        <>
          <p aria-live="polite" className="sr-only">
            {announce}
          </p>
          <DailyStatus plan={plan} segment={segment} n={phase === "playing" ? (current?.n ?? 0) : 0} score={score} elapsed={elapsed} />
          {current ? (
            <div className="relative flex flex-1 flex-col">
              {(() => {
                const ui = uiOf(plan, current.segment);
                return (
                  <div data-first={current.n === 1 || undefined} inert={phase === "intro"} className={PLAY_AREA}>
                    <ui.Play key={`${current.segment}:${current.n}`} spec={getVariant(plan.segments[current.segment].variant)} q={current.q} a={current.a} onChange={answer} />
                  </div>
                );
              })()}
              {phase === "intro" && (
                <div className="absolute inset-0 z-40 flex flex-col rounded-2xl bg-felt-950/85">
                  <Interstitial plan={plan} segment={segment} />
                </div>
              )}
            </div>
          ) : (
            <Interstitial plan={plan} segment={segment} />
          )}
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
          onPlayAgain={() => void start()}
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
            <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")} right={marks(plan, log).map((m) => m.score === m.possible)} report={noteQuestion(plan, p)}>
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

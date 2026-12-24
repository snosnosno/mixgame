"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { playSound } from "@/lib/sound";
import { localDateString } from "@/drills/daily/daily";
import { getVariant } from "@/poker/variants/registry";
import { EXAM_GAMES, EXAM_QUESTIONS, examPlan, examResult, isExamSeed, PASS_PERCENT, randomExamSeed, type ExamPlan } from "@/drills/exam/exam";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { countGame } from "@/ads/gate";
import { PageShell } from "../Shell";
import { PLAY_AREA } from "../Dock";
import { ReviewNav } from "../ReviewNav";
import { usePreloadDeck } from "../PlayingCard";
import { VariantBadges } from "../VariantBadges";
import { IconCheck, IconCrown, IconPlay } from "../Icons";
import { AdGate } from "../AdGate";
import { LockGate, PlayCost, StartWait } from "../credits/Credits";
import { usePaidStart } from "../credits/usePaidStart";
import { fill } from "@/i18n/fill";
import { ExamOver } from "./ExamResult";
import { drillName, makeQuestion, marks, noteMiss, noteQuestion, uiOf, type Played } from "../daily/segments";

type Phase = "start" | "ad" | "playing" | "over" | "review";
const FEEDBACK_MS = 900;
const MISS_MS = 2500;

/** Mock exam: a seeded mix of every group, then a pass or not. */
export function ExamRunner() {
  const { lang, t } = useI18n();
  usePreloadDeck();
  const [phase, setPhase] = useState<Phase>("start");
  const [plan, setPlan] = useState<ExamPlan | null>(null);
  const [current, setCurrent] = useState<Played | null>(null);
  const [log, setLog] = useState<Played[]>([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [announce, setAnnounce] = useState("");
  const [date, setDate] = useState("");
  const phaseRef = useRef<Phase>("start");
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const urlSeed = useRef<string | null>(null);
  // Credits: an exam is paid like one practice round (ADR 0007).
  const { creditDay, gate, starting, startError, begin } = usePaidStart();
  useEffect(() => () => clearTimeout(timerRef.current), []);

  // An exam number replays that exam (?seed=K7MQ2XRA).
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("seed");
    if (isExamSeed(s)) urlSeed.current = s;
  }, []);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const start = async (seed?: string) => {
    clearTimeout(timerRef.current);
    const step = await begin();
    if (step === "busy") return;
    if (step === "ad") return go("ad");
    if (step !== "ok") return go("start");
    const s = seed ?? urlSeed.current ?? randomExamSeed();
    urlSeed.current = null;
    window.history.replaceState(null, "", `?seed=${s}`);
    const p = examPlan(s);
    setPlan(p);
    setLog([]);
    setAnnounce("");
    setDate(localDateString(new Date()));
    setCurrent(makeQuestion(p, 0, 1));
    track("exam-start");
    go("playing");
  };

  const answer = (a: Played["a"]) => {
    if (!current || !plan || phaseRef.current !== "playing") return;
    const ui = uiOf(plan, current.segment);
    const next = { ...current, a };
    setCurrent(next);
    if (!ui.isDone(next.q, a)) return;
    const entries = [...log, next];
    setLog(entries);
    const right = ui.points(next.q, a) === ui.possible(next.q);
    playSound(right ? "correct" : "wrong");
    if (!right) noteMiss(plan, next);
    setAnnounce(`${entries.length}. ${t(right ? "correctTitle" : "wrongTitle")}`);
    timerRef.current = setTimeout(() => {
      if (phaseRef.current !== "playing") return;
      const seg = plan.segments[next.segment];
      if (next.n < seg.questions) setCurrent(makeQuestion(plan, next.segment, next.n + 1));
      else if (next.segment + 1 < plan.segments.length) setCurrent(makeQuestion(plan, next.segment + 1, 1));
      else {
        const r = examResult(marks(plan, entries));
        countGame();
        if (r.passed) setTimeout(() => playSound("fanfare"), 250);
        track("exam-finish", r.passed ? "pass" : "fail");
        go("over");
      }
    }, right ? FEEDBACK_MS : MISS_MS);
  };

  const leave = () => {
    clearTimeout(timerRef.current);
    go(phase === "review" ? "over" : "start");
  };

  const shown = plan && phase === "playing" && current ? plan.segments[current.segment] : plan && phase === "review" && log[reviewIndex] ? plan.segments[log[reviewIndex].segment] : null;
  const shownSpec = shown && getVariant(shown.variant);
  const locked = gate === "locked";
  const waiting = gate === "wait";

  return (
    <PageShell
      title={shown ? drillName(t, shown.drill) : t("examTitle")}
      game={shownSpec ? { short: shownSpec.short, name: shownSpec.name[lang] } : undefined}
      icon={<IconCrown className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? leave : undefined}
      view={`${phase}:${current?.segment}:${current?.n}`}
      wide={phase === "playing"}
    >
      {phase === "start" && waiting && <StartWait />}
      {phase === "start" && locked && <LockGate />}
      {phase === "start" && !waiting && !locked && (
        <div className="panel mx-auto mt-2 flex w-full max-w-md animate-fade-up flex-col gap-4 p-5 text-center">
          <div className="flex flex-col items-center gap-2">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-400/40 bg-gold-400/10 text-gold-300">
              <IconCrown className="h-8 w-8" />
            </span>
            <h2 className="text-3xl font-black tracking-tight">{t("examTitle")}</h2>
            <p className="text-balance break-keep text-sm leading-relaxed text-white/75">{fill(t("examIntro"), { games: EXAM_GAMES, n: EXAM_QUESTIONS, pass: PASS_PERCENT })}</p>
          </div>
          <ul className="space-y-1.5 text-left">
            {t("examRules")
              .split("|")
              .map((r) => (
                <li key={r} className="flex items-center gap-2.5 rounded-xl bg-felt-950/35 px-3 py-2 text-sm">
                  <IconCheck className="h-4 w-4 shrink-0 text-gold-300" /> {r}
                </li>
              ))}
          </ul>
          <button type="button" className="btn-primary text-lg" disabled={starting} onClick={() => void start()}>
            <IconPlay className="h-4 w-4" /> {t("startGame")}
          </button>
          {CREDITS_ENABLED && (
            <div className="-mt-2 flex flex-col items-center gap-1">
              <PlayCost today={creditDay} />
              <p className="text-xs text-white/60">{t("examCost")}</p>
            </div>
          )}
          {startError && (
            <p role="alert" className="text-sm font-bold text-red-200">
              {startError}
            </p>
          )}
        </div>
      )}

      {phase === "ad" && <AdGate onDone={() => void start()} onLater={() => go("start")} />}

      {phase === "playing" && plan && current && (
        <>
          <p aria-live="polite" className="sr-only">
            {announce}
          </p>
          <ExamStatus done={log.length} at={log.length + (log.at(-1) === current ? 0 : 1)} />
          {(() => {
            const ui = uiOf(plan, current.segment);
            return (
              <div data-first={current.n === 1 || undefined} className={PLAY_AREA}>
                <ui.Play key={`${current.segment}:${current.n}`} spec={getVariant(plan.segments[current.segment].variant)} q={current.q} a={current.a} onChange={answer} />
              </div>
            );
          })()}
        </>
      )}

      {phase === "over" && plan && (
        <ExamOver
          plan={plan}
          log={log}
          date={date}
          onReview={() => {
            setReviewIndex(0);
            go("review");
          }}
          onRetake={() => void start(plan.seed)}
          onNew={() => void start(randomExamSeed())}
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
            <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")} report={noteQuestion(plan, p)}>
              <p className="flex items-center justify-center gap-2 text-sm font-bold text-white/80">
                <VariantBadges spec={spec} /> {drillName(t, s.drill)}
              </p>
              <ui.Review key={`${p.segment}:${p.n}`} spec={spec} q={p.q} a={p.a} />
              <p className="text-center text-xs text-white/60">
                {t("examNumber")} {plan.seed} · {spec.name[lang]} {t("question")} {reviewIndex + 1}
              </p>
            </ReviewNav>
          );
        })()}
    </PageShell>
  );
}

function ExamStatus({ done, at }: { done: number; at: number }) {
  const { t } = useI18n();
  return (
    <div className="mb-3 flex items-center gap-3 [@media(max-height:760px)]:mb-2 flat:mb-1!">
      <div className="min-w-0 flex-1">
        <div className="flex gap-0.5" aria-hidden>
          {Array.from({ length: EXAM_QUESTIONS }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < done ? "bg-gold-400" : i === done ? "bg-gold-200" : "bg-black/35"}`} />
          ))}
        </div>
      </div>
      <span className="tabular panel px-3 py-1.5 text-sm font-extrabold text-gold-200">{fill(t("examProgress"), { n: Math.min(at, EXAM_QUESTIONS), total: EXAM_QUESTIONS })}</span>
    </div>
  );
}

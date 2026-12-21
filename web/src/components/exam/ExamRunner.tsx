"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { track } from "@/lib/analytics";
import { playSound } from "@/lib/sound";
import { SITE_URL } from "@/lib/seo";
import { localDateString } from "@/drills/daily/daily";
import { CERT_HEIGHT, CERT_WIDTH, certificateFileName, drawCertificate, type Certificate } from "@/lib/certificate";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant } from "@/poker/variants/registry";
import { drillFor } from "@/drills/registry";
import { certificateName, EXAM_GAMES, EXAM_QUESTIONS, examPlan, examResult, isExamSeed, NAME_MAX, PASS_PERCENT, randomExamSeed, type ExamPlan, type ExamResult } from "@/drills/exam/exam";
import { subtotals, weakestSegment } from "@/drills/daily/daily";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { newPlayId, useAccess, useAdFree, useCreditToday, useCredits } from "@/stores/credits";
import { adDue, countGame } from "@/ads/gate";
import { useNotes } from "@/stores/notes";
import { PageShell } from "../Shell";
import { ReviewNav } from "../ReviewNav";
import { usePreloadDeck } from "../PlayingCard";
import { VariantBadges } from "../VariantBadges";
import { IconCheck, IconCrown, IconHistory, IconPlay, IconShare } from "../Icons";
import { AdGate } from "../AdGate";
import { DRILL_UI } from "../drills/index";
import { AdBanner, LockGate, PlayCost, useCreditError } from "../credits/Credits";

type Phase = "start" | "ad" | "playing" | "over" | "review";
const FEEDBACK_MS = 900;
const MISS_MS = 2500;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill has its own question/answer types
type Played = { segment: number; n: number; q: any; a: any };

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
const drillName = (t: (k: MessageKey) => string, drill: string) => t(`drill_${drill}` as MessageKey);
const uiOf = (plan: ExamPlan, segment: number) => DRILL_UI[plan.segments[segment].drill]!;

function makeQuestion(plan: ExamPlan, segment: number, n: number): Played {
  const s = plan.segments[segment];
  const spec = getVariant(s.variant);
  const q = drillFor(spec, s.drill)!.generate(spec, createRng(`${s.seed}:${n}`), { players: s.players, rules: APT_HOUSE_RULES });
  return { segment, n, q, a: uiOf(plan, segment).begin(q) };
}

const marks = (plan: ExamPlan, log: readonly Played[]) => log.map((p) => ({ segment: p.segment, score: uiOf(plan, p.segment).points(p.q, p.a), possible: uiOf(plan, p.segment).possible(p.q) }));

/** Mock exam: a seeded mix of every group, then a pass or not, and a certificate drawn on the device. */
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
  // Credits: an exam is paid like one practice round (ADR 0007), under one id per start attempt.
  const creditDay = useCreditToday();
  const creditsReady = useCredits((s) => s.ready);
  const access = useAccess(creditDay);
  const adFree = useAdFree();
  const play = useCredits((s) => s.play);
  const errorText = useCreditError();
  const playIdRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  useEffect(() => () => clearTimeout(timerRef.current), []);

  // A certificate's exam number replays that exam (?seed=K7MQ2XRA).
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("seed");
    if (isExamSeed(s)) urlSeed.current = s;
  }, []);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const pay = async () => {
    if (!CREDITS_ENABLED) return true;
    playIdRef.current ??= newPlayId();
    startingRef.current = true;
    setStarting(true);
    const r = await play(playIdRef.current);
    startingRef.current = false;
    setStarting(false);
    if (r.ok) {
      playIdRef.current = null;
      return true;
    }
    setStartError(r.error === "offline" ? t("needOnline") : errorText(r.error));
    go("start");
    return false;
  };

  const start = async (seed?: string) => {
    clearTimeout(timerRef.current);
    if (startingRef.current) return;
    if (CREDITS_ENABLED && access === "locked") return go("start");
    if (adDue(adFree)) return go("ad");
    setStartError("");
    if (!(await pay())) return;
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
    if (!right) {
      const seg = plan.segments[next.segment];
      useNotes.getState().miss({ variant: seg.variant, drill: seg.drill, seed: `${seg.seed}:${next.n}`, players: seg.players });
    }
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
  const locked = CREDITS_ENABLED && creditsReady && access === "locked";
  const waiting = CREDITS_ENABLED && (!creditsReady || access === null);

  return (
    <PageShell
      title={shown ? drillName(t, shown.drill) : t("examTitle")}
      game={shownSpec ? { short: shownSpec.short, name: shownSpec.name[lang] } : undefined}
      icon={<IconCrown className="h-5 w-5" />}
      onBack={phase === "playing" || phase === "review" ? leave : undefined}
    >
      {phase === "start" && waiting && <div className="min-h-[50dvh]" aria-busy="true" />}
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
              <div data-first={current.n === 1 || undefined}>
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
            <ReviewNav index={reviewIndex} total={log.length} onChange={setReviewIndex} onExit={() => go("over")}>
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
    <div className="mb-3 flex items-center gap-3">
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

function ExamOver({ plan, log, date, onReview, onRetake, onNew }: { plan: ExamPlan; log: Played[]; date: string; onReview: () => void; onRetake: () => void; onNew: () => void }) {
  const { lang, t } = useI18n();
  const m = marks(plan, log);
  const r = examResult(m);
  const weakest = weakestSegment(subtotals({ date, mix: "dealersChoice", segments: plan.segments }, m));
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center">
      <p className="eyebrow">
        {t("examTitle")} · {t("examNumber")} {plan.seed}
      </p>
      <p className={`rounded-full px-5 py-1 text-lg font-black ${r.passed ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950" : "border border-white/20 text-white/85"}`}>{t(r.passed ? "examPassed" : "examFailed")}</p>
      <div>
        <div className="tabular text-6xl font-black leading-none tracking-tight text-gold-300 drop-shadow">{r.percent}%</div>
        <div className="mt-1 text-sm text-white/70">
          {fill(t("examRight"), { n: r.questions, right: r.right })} · {fill(t("examPassLine"), { pass: PASS_PERCENT })}
        </div>
      </div>
      {r.passed ? <CertificateForm plan={plan} result={r} date={date} /> : weakest !== null && <p className="text-sm font-semibold text-lose">{fill(t("examFailHint"), { game: getVariant(plan.segments[weakest].variant).name[lang] })}</p>}
      <div className="flex w-full gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={onReview}>
          <IconHistory /> {t("review")}
        </button>
        <button type="button" className="btn-primary flex-1" onClick={onNew}>
          <IconPlay className="h-4 w-4" /> {t("examRetry")}
        </button>
      </div>
      {!r.passed && (
        <button type="button" className="text-sm font-bold text-white/60 underline underline-offset-4 hover:text-white" onClick={onRetake}>
          {t("examReplay")}
        </button>
      )}
      <AdBanner />
    </div>
  );
}

async function renderCertificate(cert: Certificate): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CERT_WIDTH;
  canvas.height = CERT_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  const logo = new Image();
  logo.src = "/logo.svg";
  const ready = await logo.decode().then(
    () => true,
    () => false,
  );
  drawCertificate(ctx, cert, ready ? logo : null);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/png"));
}

/** The name is typed here, drawn into the picture on this device, and kept nowhere. */
function CertificateForm({ plan, result, date }: { plan: ExamPlan; result: ExamResult; date: string }) {
  const { t } = useI18n();
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<MessageKey | null>(null);
  const name = certificateName(raw);

  const save = async () => {
    if (!name) return;
    setBusy(true);
    setNote(null);
    try {
      const blob = await renderCertificate({
        heading: t("examCertHeading"),
        title: `${t("appTitle")} · ${t("examTitle")}`,
        name,
        body: fill(t("examCertBody"), { n: result.questions, right: result.right, percent: result.percent }),
        facts: [
          { label: t("score"), value: `${result.right} / ${result.questions}` },
          { label: t("examDate"), value: date },
          { label: t("examNumber"), value: plan.seed },
        ],
        note: t("examCertNote"),
        site: SITE_URL.replace(/^https?:\/\//, ""),
      });
      const file = new File([blob], certificateFileName(plan.seed, date), { type: "image/png" });
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      track("certificate");
      setNote("examCertSaved");
    } catch {
      setNote("shareFailed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex w-full flex-col gap-2 rounded-2xl border border-gold-400/35 bg-gold-400/10 p-3 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor="cert-name" className="text-sm font-extrabold text-gold-100">
        {t("examCertName")}
      </label>
      <input id="cert-name" value={raw} maxLength={NAME_MAX * 2} autoComplete="name" onChange={(e) => setRaw(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-felt-950/60 px-3 text-base text-white outline-none focus:border-gold-400" />
      <p className="text-xs leading-snug text-white/65">{t("examCertNameHint")}</p>
      <button type="submit" className="btn-primary" disabled={!name || busy}>
        <IconShare /> {t("examCertSave")}
      </button>
      <p role="status" className={note ? "text-sm text-white/75" : "sr-only"}>
        {note && t(note)}
      </p>
    </form>
  );
}

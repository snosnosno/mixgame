"use client";

import { useEffect, useRef, useState } from "react";
import {
  cloneState,
  isGuessCorrect,
  newHand,
  randomBlinds,
  sanitizeBlinds,
  step,
  type PotGameState,
  type PotQuestion,
} from "@/lib/game/potGame";
import { formatAmount, parseAmount } from "@/lib/game/potLimit";
import { useI18n } from "@/i18n/useI18n";
import { playSound } from "@/lib/sound";
import { Modal, PageShell, SettingsButtons } from "../Shell";

const ACTION_MS = 1000;
const POT_ANIMATION_MS = 700;
const STALL_RESTART_MS = 2000;

type Phase = "setup" | "running" | "guessing" | "result";

interface Outcome {
  guess: number;
  correct: boolean;
}

/** Seat i sits at angle 90° + 60°·i (seat 0, the dealer, at the bottom). */
function seatStyle(i: number, n: number): React.CSSProperties {
  const angle = ((90 + (360 / n) * i) * Math.PI) / 180;
  return { left: `${50 + 34 * Math.cos(angle)}%`, top: `${50 + 38 * Math.sin(angle)}%` };
}

function actionColor(a: string) {
  if (a.startsWith("FOLD")) return "text-red-300";
  if (a.startsWith("POT")) return "text-gold-400";
  if (a.startsWith("ALL-IN")) return "text-orange-300";
  return "text-lime-300";
}

export function PotLimitGame() {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("setup");
  const [useRandom, setUseRandom] = useState(true);
  const [sbInput, setSbInput] = useState("100");
  const [bbInput, setBbInput] = useState("200");
  const [custom, setCustom] = useState({ sb: 100, bb: 200 });
  const [game, setGame] = useState<PotGameState | null>(null);
  const [guess, setGuess] = useState("");
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [guideOpen, setGuideOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const deal = () => {
    const blinds = useRandom ? randomBlinds() : custom;
    setGame(newHand(blinds.sb, blinds.bb));
    setGuess("");
    setError("");
    setOutcome(null);
    setPhase("running");
  };

  // Drive the table: one action per second until someone says POT!.
  useEffect(() => {
    if (phase !== "running" || !game) return;
    if (game.stalled) {
      const id = setTimeout(deal, STALL_RESTART_MS);
      return () => clearTimeout(id);
    }
    if (game.question) {
      playSound("pot");
      const id = setTimeout(() => setPhase("guessing"), POT_ANIMATION_MS);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => setGame((g) => (g ? step(cloneState(g)) : g)), ACTION_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deal is stable enough for a restart
  }, [phase, game]);

  useEffect(() => {
    if (phase === "guessing") inputRef.current?.focus();
  }, [phase]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = game?.question;
    const value = parseAmount(guess);
    if (!q) return;
    if (value === null) {
      setError(t("invalidNumberError"));
      return;
    }
    const correct = isGuessCorrect(value, q.answer);
    playSound(correct ? "correct" : "wrong");
    setOutcome({ guess: value, correct });
    setScore((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }));
    setPhase("result");
  };

  const applyCustom = () => {
    const sb = parseAmount(sbInput) ?? 100;
    const bb = parseAmount(bbInput) ?? 200;
    const clean = sanitizeBlinds(sb, bb);
    setCustom(clean);
    setSbInput(String(clean.sb));
    setBbInput(String(clean.bb));
    setUseRandom(false);
  };

  const q = game?.question ?? null;
  // The POT! seat pulses between the call and the answer box appearing.
  const potFlash = phase === "running" && q !== null;

  return (
    <PageShell
      title={t("potLimitCalculation")}
      onBack={phase !== "setup" ? () => setPhase("setup") : undefined}
      right={<SettingsButtons />}
    >
      {phase === "setup" ? (
        <div className="mx-auto mt-4 flex w-full max-w-sm flex-col items-center gap-4">
          <div className="panel w-full space-y-3 p-4 text-center">
            <h2 className="text-lg font-bold">{t("customBlinds")}</h2>
            <button
              type="button"
              onClick={() => setUseRandom(true)}
              className={`btn w-full ${useRandom ? "bg-gold-400 text-felt-950" : "bg-black/30"}`}
            >
              🔀 {t("useRandomBlinds")}
            </button>
            <div className={`space-y-2 rounded-xl p-2 ${!useRandom ? "bg-gold-400/20 ring-2 ring-gold-400" : ""}`}>
              <p className="text-sm text-white/80">{t("manualBlindSetting")}</p>
              <div className="flex items-center gap-2">
                <label className="flex-1">
                  <span className="sr-only">SB</span>
                  <input className="input text-center" inputMode="numeric" value={sbInput} onChange={(e) => setSbInput(e.target.value)} placeholder="SB" />
                </label>
                <span className="font-bold">/</span>
                <label className="flex-1">
                  <span className="sr-only">BB</span>
                  <input className="input text-center" inputMode="numeric" value={bbInput} onChange={(e) => setBbInput(e.target.value)} placeholder="BB" />
                </label>
              </div>
              <button type="button" className="btn-ghost w-full py-2" onClick={applyCustom}>
                {t("applyBlinds")} {!useRandom && `(${formatAmount(custom.sb)} / ${formatAmount(custom.bb)})`}
              </button>
            </div>
          </div>
          <p className="text-center text-sm text-white/80">{t("potLimitDescription")}</p>
          {score.total > 0 && (
            <p className="font-bold text-gold-400">
              {t("score")}: {score.correct} / {score.total}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" className="btn-gold" onClick={() => setGuideOpen(true)}>
              🧮 {t("potLimitGuide")}
            </button>
            <button type="button" className="btn-primary text-lg" onClick={deal}>
              {t("startGame")}
            </button>
          </div>
        </div>
      ) : (
        game && (
          <div className="flex flex-1 flex-col gap-3">
            <div className="flex items-center justify-between text-sm font-bold">
              <span className="panel px-3 py-1.5">
                {t("blinds")} <span className="text-gold-400">{formatAmount(game.sb)} / {formatAmount(game.bb)}</span>
              </span>
              <span className="panel px-3 py-1.5">
                {t("score")} <span className="text-gold-400">{score.correct}</span> / {score.total}
              </span>
            </div>

            <div className="relative mx-auto aspect-[4/5] max-h-[62dvh] w-full max-w-lg">
              <div className="absolute inset-[14%_10%] rounded-[45%] border-[10px] border-amber-900/70 bg-felt-700 shadow-[inset_0_0_40px_rgba(0,0,0,0.45)]" />
              {game.stalled && (
                <p className="absolute inset-x-8 top-1/2 -translate-y-1/2 text-center text-sm font-bold text-white/90">{t("dealingNextHand")}</p>
              )}
              {game.seats.map((seat, i) => {
                const acting = q?.actor === i;
                const toAct = !q && game.toAct === i && !game.stalled;
                return (
                  <div
                    key={seat.position}
                    style={seatStyle(i, game.seats.length)}
                    className={`absolute w-[31%] -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 bg-black/45 p-1.5 text-center shadow-lg backdrop-blur-sm transition
                      ${acting ? "border-gold-400 bg-gold-400/25" : toAct ? "border-white/60" : "border-transparent"}
                      ${seat.folded ? "opacity-50" : ""} ${acting && potFlash ? "animate-pulse-gold" : ""}`}
                  >
                    <div className="text-xs font-extrabold text-gold-400">{seat.position}</div>
                    <div className="font-mono text-sm font-bold tabular-nums">
                      <span className="sr-only">{t("stack")} </span>
                      {formatAmount(seat.stack)}
                    </div>
                    {seat.history.length > 0 && (
                      <div className="mt-1 space-y-0.5 rounded-lg bg-black/40 px-1 py-0.5 text-[11px] font-bold leading-tight">
                        {seat.history.map((a, k) => (
                          <div key={k} className={actionColor(a)}>
                            {a}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {phase === "guessing" && q && (
              <form onSubmit={submit} className="panel mx-auto w-full max-w-sm animate-pop space-y-2 p-4">
                <label htmlFor="pot-guess" className="block text-center text-lg font-bold text-gold-400">
                  {game.seats[q.actor].position} · {t("enterPotAmount")}
                </label>
                <div className="flex gap-2">
                  <input
                    id="pot-guess"
                    ref={inputRef}
                    className="input text-center font-mono text-2xl"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={t("potHint")}
                    value={guess}
                    onChange={(e) => {
                      setGuess(e.target.value.replace(/[^\d,]/g, ""));
                      setError("");
                    }}
                  />
                  <button type="submit" className="btn-gold shrink-0">
                    {t("submit")}
                  </button>
                </div>
                {error && <p className="text-center text-sm text-red-300">{error}</p>}
              </form>
            )}

            {phase === "result" && q && outcome && (
              <div className="panel mx-auto w-full max-w-sm animate-pop space-y-3 p-4 text-center">
                <p className={`text-2xl font-extrabold ${outcome.correct ? "text-emerald-300" : "text-red-300"}`}>
                  {outcome.correct ? t("correctTitle") : t("wrongTitle")}
                </p>
                <p>
                  {t("answer")}: <b className="font-mono text-xl text-gold-400">{formatAmount(q.answer)}</b>
                  {outcome.guess !== q.answer && <span className="text-white/70"> ({formatAmount(outcome.guess)})</span>}
                </p>
                <div className="flex justify-center gap-2">
                  <button type="button" className="btn-ghost" onClick={() => setCalcOpen(true)}>
                    {t("viewCalculation")}
                  </button>
                  <button type="button" className="btn-primary" onClick={deal}>
                    {t("nextGame")}
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      )}

      <Modal open={guideOpen} onClose={() => setGuideOpen(false)} title={t("potLimitGuide")}>
        <PotGuide />
      </Modal>
      <Modal open={calcOpen} onClose={() => setCalcOpen(false)} title={t("potCalculation")}>
        {q && game && <PotExplanation q={q} actorPosition={game.seats[q.actor].position} />}
      </Modal>
    </PageShell>
  );
}

function PotGuide() {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      <p className="font-bold">{t("potLimitRule")}</p>
      <div className="space-y-1 rounded-xl bg-gray-100 p-3">
        <p>{t("step1")}</p>
        <p>{t("step2")}</p>
        <p>{t("step3")}</p>
        <p className="pt-1 font-bold text-violet-700">{t("potEquation")}</p>
      </div>
      <p className="font-bold">{t("example")}</p>
      <div className="space-y-1 rounded-xl bg-gray-100 p-3">
        <p>{t("examplePot")}</p>
        <p>{t("exampleCall")}</p>
        <p>{t("exampleCalc")}</p>
        <p className="pt-1 italic">{t("exampleResult")}</p>
      </div>
      <p className="text-sm text-gray-500">{t("potToleranceNote")}</p>
    </div>
  );
}

function PotExplanation({ q, actorPosition }: { q: PotQuestion; actorPosition: string }) {
  const { t } = useI18n();
  const parts = q.contributions.map((c) => `${formatAmount(c.amount)}(${c.position})`);
  const capped = q.answer < q.potLimit;
  const rows: [string, string][] = [
    [t("currentPot"), parts.length > 1 ? `${parts.join(" + ")} = ${formatAmount(q.currentPot)}` : parts[0] ?? "0"],
    [t("callAmount"), formatAmount(q.callAmount)],
    [t("calculation"), `${formatAmount(q.currentPot)} + (${formatAmount(q.callAmount)} × 2) = ${formatAmount(q.potLimit)}`],
    [`${t("answer")} (${actorPosition})`, `${formatAmount(q.answer)}${capped ? ` — ${t("allInCap")}` : ""}`],
  ];
  return (
    <div className="space-y-3">
      <dl className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-3 font-mono text-[15px]">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="font-sans text-sm font-bold text-gray-600">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm italic text-gray-500">* {t("potEquation")}</p>
    </div>
  );
}

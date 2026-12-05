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
} from "@/poker/betting/potGame";
import { formatAmount, parseAmount } from "@/poker/betting/potLimit";
import { useI18n } from "@/i18n/useI18n";
import { playSound } from "@/lib/sound";
import { Modal, PageShell, StartScreen } from "../Shell";
import { IconCalculator, IconChips, IconPlay, IconShuffle } from "../Icons";

const ACTION_MS = 1000;
const POT_ANIMATION_MS = 700;
const STALL_RESTART_MS = 2000;

type Phase = "setup" | "running" | "guessing" | "result";

interface Outcome {
  guess: number;
  correct: boolean;
}

/** Point on the table ellipse for seat i (seat 0, the dealer, at the bottom); r scales toward the centre. */
function seatPoint(i: number, n: number, r = 1): React.CSSProperties {
  const angle = ((90 + (360 / n) * i) * Math.PI) / 180;
  return { left: `${50 + 36 * r * Math.cos(angle)}%`, top: `${50 + 39 * r * Math.sin(angle)}%` };
}

function actionColor(a: string) {
  if (a.startsWith("FOLD")) return "text-white/45";
  if (a.startsWith("POT")) return "text-gold-300";
  if (a.startsWith("ALL-IN")) return "text-orange-300";
  if (a.startsWith("RAISE") || a.startsWith("BET")) return "text-lose";
  return "text-win";
}

/** A small stack of casino chips with the amount next to it. */
function ChipStack({ amount }: { amount: number }) {
  const n = Math.min(4, Math.max(1, Math.ceil(Math.log10(amount + 1)) - 1));
  return (
    <span className="inline-flex animate-pop items-center gap-1 rounded-full bg-felt-950/70 py-0.5 pl-1 pr-2 shadow-md ring-1 ring-white/10">
      <span className="relative h-4 w-4" aria-hidden>
        {Array.from({ length: n }, (_, k) => (
          <span
            key={k}
            className="absolute left-0 h-4 w-4 rounded-full border-2 border-dashed border-white/80 bg-lose shadow-[0_1px_0_rgb(0_0_0/0.4)]"
            style={{ top: -k * 2.5 }}
          />
        ))}
      </span>
      <span className="tabular text-[11px] font-extrabold">{formatAmount(amount)}</span>
    </span>
  );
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
      icon={<IconChips className="h-5 w-5" />}
      onBack={phase !== "setup" ? () => setPhase("setup") : undefined}
    >
      {phase === "setup" ? (
        <StartScreen
          icon={<IconChips className="h-9 w-9" />}
          title={t("potLimitCalculation")}
          description={t("potLimitDescription")}
          actions={
            <>
              <button type="button" className="btn-primary text-lg sm:min-w-44" onClick={deal}>
                <IconPlay className="h-4 w-4" /> {t("startGame")}
              </button>
              <button type="button" className="btn-ghost" onClick={() => setGuideOpen(true)}>
                <IconCalculator className="h-4 w-4" /> {t("potLimitGuide")}
              </button>
            </>
          }
        >
          <fieldset className="w-full space-y-2 text-left">
            <legend className="eyebrow mb-2.5 w-full text-center">{t("customBlinds")}</legend>
            <button
              type="button"
              onClick={() => setUseRandom(true)}
              aria-pressed={useRandom}
              className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left font-bold transition ${
                useRandom ? "border-gold-400 bg-gold-400/12 text-gold-200" : "border-white/10 bg-felt-950/40 text-white/75 hover:bg-felt-950/60"
              }`}
            >
              <IconShuffle className="h-5 w-5" /> {t("useRandomBlinds")}
            </button>
            <div
              className={`space-y-2.5 rounded-2xl border px-4 py-3 transition ${
                !useRandom ? "border-gold-400 bg-gold-400/12" : "border-white/10 bg-felt-950/40"
              }`}
            >
              <p className="text-sm font-bold text-white/80">{t("manualBlindSetting")}</p>
              <div className="flex items-center gap-2">
                <label className="flex-1">
                  <span className="eyebrow mb-1 block">SB</span>
                  <input className="input text-center" inputMode="numeric" value={sbInput} onChange={(e) => setSbInput(e.target.value)} placeholder="SB" />
                </label>
                <span className="mt-5 font-bold text-white/40">/</span>
                <label className="flex-1">
                  <span className="eyebrow mb-1 block">BB</span>
                  <input className="input text-center" inputMode="numeric" value={bbInput} onChange={(e) => setBbInput(e.target.value)} placeholder="BB" />
                </label>
              </div>
              <button type="button" className="btn-gold w-full py-2" onClick={applyCustom}>
                {t("applyBlinds")} {!useRandom && `(${formatAmount(custom.sb)} / ${formatAmount(custom.bb)})`}
              </button>
            </div>
          </fieldset>
        </StartScreen>
      ) : (
        game && (
          <div className="flex flex-1 flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="panel flex items-baseline gap-2 px-4 py-2">
                <span className="eyebrow">{t("blinds")}</span>
                <span className="tabular font-extrabold text-gold-300">
                  {formatAmount(game.sb)} / {formatAmount(game.bb)}
                </span>
              </div>
              <div className="panel flex items-baseline gap-2 px-4 py-2">
                <span className="eyebrow">{t("score")}</span>
                <span className="tabular font-extrabold">
                  <span className="text-gold-300">{score.correct}</span>
                  <span className="text-white/40"> / {score.total}</span>
                </span>
              </div>
            </div>

            <div className="relative mx-auto aspect-[4/5] max-h-[62dvh] w-full max-w-lg sm:aspect-[5/4]">
              {/* rail + felt */}
              <div className="absolute inset-[13%_9%] rounded-[50%] bg-gradient-to-b from-[#6b3f1f] via-[#4a2a13] to-[#2e190a] p-[3%] shadow-[0_20px_50px_-10px_rgb(0_0_0/0.7),inset_0_2px_0_rgb(255_255_255/0.15)]">
                <div className="h-full w-full rounded-[50%] ring-2 ring-gold-500/50">
                  <div className="flex h-full w-full items-center justify-center rounded-[50%] bg-[radial-gradient(ellipse_at_center,var(--color-felt-500),var(--color-felt-700)_70%)] shadow-[inset_0_0_40px_rgb(0_0_0/0.5)]">
                    <div className="flex flex-col items-center gap-1 text-center">
                      {/* eslint-disable-next-line @next/next/no-img-element -- table logo */}
                      <img src="/logo.svg" alt="" className="h-10 w-10 opacity-30" />
                      {game.stalled ? (
                        <p className="max-w-[10rem] text-sm font-bold text-white/90">{t("dealingNextHand")}</p>
                      ) : (
                        <p className="text-[10px] font-extrabold tracking-[0.2em] text-white/30">POT LIMIT OMAHA</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* bets in front of each seat */}
              {game.seats.map((seat, i) =>
                seat.bet > 0 ? (
                  <div key={`bet-${seat.position}`} className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={seatPoint(i, game.seats.length, 0.52)}>
                    <ChipStack amount={seat.bet} />
                  </div>
                ) : null,
              )}

              {/* dealer button */}
              <div
                className="absolute z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ivory text-[11px] font-black text-felt-950 shadow-md ring-2 ring-black/10"
                style={{ left: "38%", top: "74%" }}
                aria-hidden
              >
                D
              </div>

              {game.seats.map((seat, i) => {
                const acting = q?.actor === i;
                const toAct = !q && game.toAct === i && !game.stalled;
                return (
                  <div
                    key={seat.position}
                    style={seatPoint(i, game.seats.length)}
                    className={`absolute z-20 w-[30%] max-w-36 -translate-x-1/2 -translate-y-1/2 rounded-2xl border-[1.5px] bg-felt-950/85 px-1.5 pb-1.5 pt-1 text-center shadow-lift backdrop-blur transition
                      ${acting ? "border-gold-400" : toAct ? "border-white/70" : "border-white/10"}
                      ${seat.folded ? "opacity-45" : ""} ${acting && potFlash ? "animate-pulse-gold" : ""}`}
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      <span className={`text-[11px] font-black tracking-wider ${acting ? "text-gold-300" : "text-gold-400/90"}`}>{seat.position}</span>
                      {toAct && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden />}
                    </div>
                    <div className="tabular text-sm font-extrabold">
                      <span className="sr-only">{t("stack")} </span>
                      {formatAmount(seat.stack)}
                    </div>
                    {seat.history.length > 0 && (
                      <div className="mt-1 space-y-px rounded-lg bg-black/35 px-1 py-0.5 text-[10.5px] font-bold leading-tight">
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
                <label htmlFor="pot-guess" className="flex items-center justify-center gap-2 text-base font-bold">
                  <span className="rounded-md bg-gold-400 px-1.5 py-px text-xs font-black text-felt-950">{game.seats[q.actor].position}</span>
                  {t("enterPotAmount")}
                </label>
                <div className="flex gap-2">
                  <input
                    id="pot-guess"
                    ref={inputRef}
                    className="input tabular text-center text-2xl font-bold"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={t("potHint")}
                    value={guess}
                    onChange={(e) => {
                      setGuess(e.target.value.replace(/[^\d,]/g, ""));
                      setError("");
                    }}
                  />
                  <button type="submit" className="btn-primary shrink-0">
                    {t("submit")}
                  </button>
                </div>
                {error && <p className="text-center text-sm text-lose">{error}</p>}
              </form>
            )}

            {phase === "result" && q && outcome && (
              <div className="panel mx-auto w-full max-w-sm animate-pop space-y-3 p-4 text-center">
                <p className={`text-2xl font-extrabold ${outcome.correct ? "text-win" : "text-lose"}`}>
                  {outcome.correct ? t("correctTitle") : t("wrongTitle")}
                </p>
                <p>
                  {t("answer")}: <b className="tabular text-xl text-gold-300">{formatAmount(q.answer)}</b>
                  {outcome.guess !== q.answer && <span className="text-white/70"> ({formatAmount(outcome.guess)})</span>}
                </p>
                <div className="flex justify-center gap-2">
                  <button type="button" className="btn-ghost" onClick={() => setCalcOpen(true)}>
                    <IconCalculator className="h-4 w-4" /> {t("viewCalculation")}
                  </button>
                  <button type="button" className="btn-primary" onClick={deal}>
                    <IconPlay className="h-4 w-4" />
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
      <div className="space-y-1 rounded-xl bg-felt-950/[0.05] p-3">
        <p>{t("step1")}</p>
        <p>{t("step2")}</p>
        <p>{t("step3")}</p>
        <p className="pt-1 font-bold text-felt-700">{t("potEquation")}</p>
      </div>
      <p className="font-bold">{t("example")}</p>
      <div className="space-y-1 rounded-xl bg-felt-950/[0.05] p-3">
        <p>{t("examplePot")}</p>
        <p>{t("exampleCall")}</p>
        <p>{t("exampleCalc")}</p>
        <p className="pt-1 italic">{t("exampleResult")}</p>
      </div>
      <p className="text-sm text-felt-950/55">{t("potToleranceNote")}</p>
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
      <dl className="space-y-2 rounded-xl border border-gold-500/50 bg-gold-200/30 p-3 tabular text-[15px]">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="font-sans text-sm font-bold text-felt-950/60">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm italic text-felt-950/55">* {t("potEquation")}</p>
    </div>
  );
}

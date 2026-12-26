"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { randomSeed } from "@/poker/core/rng";
import { anyKind, dealHand, SCENARIOS, type Scenario } from "@/dealing/scenario";
import { PREP } from "@/dealing/shuffle";
import { nextSeat, perform, withPrep, type DealAction, type DealMistake, type DealOutcome, type DealState } from "@/dealing/deal";
import { PageShell } from "../Shell";
import { dealStepKey } from "./stepKey";
import { TableLabels } from "./TableLabels";
import type { DealingScene } from "./scene";

const PLAYERS = 6;
/** Wrong twice at the same step: the right place lights up. */
const HINT_AFTER = 2;
const NOTE_MS = 2600;

/** One hand from the first card to pushing the pot, dealt by hand on a 3D table (plan/2026-12-26-holdem-dealing-design.md). */
export function DealingTable() {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<DealingScene | null>(null);
  const [{ hand, kind }, setHand] = useState<{ hand: number; kind: Scenario | "any" }>({ hand: 1, kind: "any" });
  const [state, setState] = useState<DealState | null>(null);
  const [mistake, setMistake] = useState<{ why: DealMistake; id: number } | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    // The first hand has a new deck: check it and wash it. After that it is only shuffled.
    let current = withPrep(dealHand(PLAYERS, kind === "any" ? anyKind(Math.random) : kind, randomSeed()), hand === 1);
    let wrongHere = 0;
    const act = (a: DealAction): DealOutcome => {
      const r = perform(current, a);
      wrongHere = r.mistake ? wrongHere + 1 : 0;
      current = r.state;
      setState(current);
      setMistake((m) => (r.mistake ? { why: r.mistake, id: (m?.id ?? 0) + 1 } : null));
      if (r.mistake) setMistakes((n) => n + 1);
      scene.current?.setHint(wrongHere >= HINT_AFTER);
      return r;
    };
    // three.js is only downloaded here, when the table opens.
    import("./scene")
      .then(({ DealingScene }) => {
        if (gone || !canvas.current || !labels.current) return;
        scene.current = new DealingScene({ canvas: canvas.current, labels: labels.current, state: current, perform: act, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
        setState(current);
        setMistake(null);
        setMistakes(0);
      })
      .catch((e: unknown) => {
        console.error("3D table failed to start:", e);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [hand, kind]);

  // New labels are put over their places by the scene.
  useLayoutEffect(() => scene.current?.refresh(), [state]);

  useEffect(() => {
    if (!mistake) return;
    const id = setTimeout(() => setMistake(null), NOTE_MS);
    return () => clearTimeout(id);
  }, [mistake]);

  const next = (to: Scenario | "any") => setHand((h) => ({ hand: h.hand + 1, kind: to }));
  const step = state ? fill(t(dealStepKey(state)), { n: stepNumber(state), k: state.board.length + 1 }) : t("dealLoading");
  const done = state?.step === "done";

  return (
    <PageShell title={t("dealing")} wide>
      <div className="relative -mx-3 -mb-8 -mt-4 min-h-[420px] flex-1 overflow-hidden bg-[#0a0605] sm:mx-0 sm:mb-0 sm:rounded-3xl">
        {/* A new canvas for every hand: a disposed WebGL context cannot be used again. */}
        <canvas key={hand} ref={canvas} className="absolute inset-0 h-full w-full cursor-grab touch-none select-none active:cursor-grabbing" aria-label={t("dealTableSr")} role="img" data-step={state?.step} />
        <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden">
          {state && TableLabels({ s: state, t })}
        </div>
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-center gap-2 text-center">
          <p aria-live="polite" className="break-keep rounded-2xl bg-black/55 px-4 py-2 text-[15px] text-balance font-bold text-white">
            {failed ? t("dealNo3d") : step}
          </p>
          <p role="status" key={mistake?.id} className={mistake ? "animate-fade-up break-keep text-balance rounded-2xl bg-[#7f1d1d]/90 px-4 py-2 text-[15px] font-bold text-white" : "sr-only"}>
            {mistake && t(`dealMistake_${mistake.why}` as MessageKey)}
          </p>
        </div>
        <div className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-2">
          {state && state.prep < PREP.length && (
            <div className="absolute bottom-full right-0 mb-2">
              <button type="button" className="btn-ghost bg-black/45" onClick={() => scene.current?.skipPrep()}>
                {t("dealSkip")}
              </button>
            </div>
          )}
          <span className="tabular rounded-full bg-black/55 px-3 py-1.5 text-sm font-bold text-white/85">{fill(t("dealMistakes"), { n: mistakes })}</span>
          <label className="flex items-center gap-1.5 rounded-full bg-black/55 pl-3 text-sm font-bold text-white/85">
            <span className="max-sm:sr-only">{t("dealKind")}</span>
            <select value={kind} onChange={(e) => next(e.target.value as Scenario | "any")} className="h-11 rounded-full bg-transparent pr-2 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-gold-300">
              {(["any", ...SCENARIOS] as const).map((k) => (
                <option key={k} value={k} className="bg-[#17110f]">
                  {t(`dealKind_${k}`)}
                </option>
              ))}
            </select>
          </label>
          {done ? (
            <button type="button" className="btn-primary" onClick={() => next(kind)}>
              {t("dealAgain")}
            </button>
          ) : (
            <button type="button" className="btn-ghost bg-black/45" disabled={!state} onClick={() => scene.current?.auto()}>
              {t("dealAuto")}
            </button>
          )}
        </div>
      </div>
    </PageShell>
  );
}

/** The seat to deal to, the side pot to push, or the winners. */
function stepNumber(s: DealState): string {
  if (s.step === "done") return [...new Set(s.won.map((w) => w.seat + 1))].sort().join(", ");
  if (s.step === "riffle") return String(PREP.slice(0, s.prep + 1).filter((m) => m === "riffle").length);
  if (s.step === "push") return String(s.payouts[s.payouts.length - 1].pot);
  const seat = nextSeat(s);
  return seat === null ? "" : String(seat + 1);
}

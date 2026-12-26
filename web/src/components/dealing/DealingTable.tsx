"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { nextSeat, perform, startDeal, type DealAction, type DealMistake, type DealOutcome, type DealState } from "@/dealing/deal";
import { PageShell } from "../Shell";
import type { DealingScene } from "./scene";

const PLAYERS = 6;
/** Wrong twice at the same step: the right place lights up. */
const HINT_AFTER = 2;
const NOTE_MS = 2600;

/** One hand from the first card to the river, dealt by hand on a 3D table (plan/2026-12-26-holdem-dealing-design.md, step 1). */
export function DealingTable() {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<DealingScene | null>(null);
  const [hand, setHand] = useState(1);
  const [state, setState] = useState<DealState | null>(null);
  const [mistake, setMistake] = useState<{ why: DealMistake; id: number } | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    let current = startDeal(PLAYERS, Math.random);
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
        if (gone || !canvas.current) return;
        scene.current = new DealingScene({ canvas: canvas.current, state: current, perform: act, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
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
  }, [hand]);

  useEffect(() => {
    if (!mistake) return;
    const id = setTimeout(() => setMistake(null), NOTE_MS);
    return () => clearTimeout(id);
  }, [mistake]);

  const seat = state && nextSeat(state);
  const stepKey = state?.step === "tap" && state.board.length > 0 ? "tapNext" : state?.step;
  const step = state ? fill(t(`dealStep_${stepKey}` as MessageKey), { n: seat === null ? "" : seat + 1, k: (state.board.length ?? 0) + 1 }) : t("dealLoading");
  const done = state?.step === "done";

  return (
    <PageShell title={t("dealing")} wide>
      <div className="relative -mx-3 -mb-8 -mt-4 min-h-[420px] flex-1 overflow-hidden bg-[#0a0605] sm:mx-0 sm:mb-0 sm:rounded-3xl">
        {/* A new canvas for every hand: a disposed WebGL context cannot be used again. */}
        <canvas key={hand} ref={canvas} className="absolute inset-0 h-full w-full cursor-grab touch-none select-none active:cursor-grabbing" aria-label={t("dealTableSr")} role="img" data-step={state?.step} />
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-center gap-2 text-center">
          <p aria-live="polite" className="rounded-2xl bg-black/55 px-4 py-2 text-[15px] font-bold text-white">
            {failed ? t("dealNo3d") : step}
          </p>
          <p role="status" key={mistake?.id} className={mistake ? "animate-fade-up rounded-2xl bg-[#7f1d1d]/90 px-4 py-2 text-[15px] font-bold text-white" : "sr-only"}>
            {mistake && t(`dealMistake_${mistake.why}` as MessageKey)}
          </p>
        </div>
        <div className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-2">
          <span className="tabular rounded-full bg-black/55 px-3 py-1.5 text-sm font-bold text-white/85">{fill(t("dealMistakes"), { n: mistakes })}</span>
          {done ? (
            <button type="button" className="btn-primary" onClick={() => setHand((n) => n + 1)}>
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

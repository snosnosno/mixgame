"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { choices, type Choice } from "@/dealing/choices";
import { nextSeat, perform, type DealAction, type DealMistake, type DealOutcome, type DealState, type DealStep } from "@/dealing/deal";
import { byHand, noteOf, report, stageOf, type Note } from "@/dealing/report";
import type { Landing } from "@/dealing/pitch";
import type { Spread } from "@/dealing/ribbon";
import { PREP } from "@/dealing/shuffle";
import { wins } from "@/dealing/winners";
import { ChipTask } from "./ChipTask";
import type { Result } from "./HandResult";
import { HandsView } from "./HandsView";
import { PotSizeTask } from "./PotSizeTask";
import { PotTask } from "./PotTask";
import { dealStepKey } from "./stepKey";
import { PotList, TableLabels } from "./TableLabels";
import type { DealingScene } from "./scene";

/** Wrong twice at the same step: the right place lights up. */
const HINT_AFTER = 2;
const NOTE_MS = 2600;
/** The button slides into place before the result comes up. */
const END_MS = 900;
/** The last card is seen arriving before the hands are shown big. */
const READ_MS = 900;
/** Steps done on a desk over the table. */
const DESK: readonly DealStep[] = ["count", "potSize", "pots", "change", "split"];

/** One hand from the shuffle to moving the button, dealt by hand on a 3D table. */
export function DealingTable({ start, onEnd }: { start: DealState; onEnd: (r: Result, button: number) => void }) {
  const { t, lang } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<DealingScene | null>(null);
  const notes = useRef<Note[]>([]);
  const began = useRef(0);
  const [state, setState] = useState<DealState | null>(null);
  const [mistake, setMistake] = useState<{ why: DealMistake; id: number } | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [spread, setSpread] = useState<Spread | null>(null);
  const [thrown, setThrown] = useState<{ how: Landing["how"]; id: number } | null>(null);
  const [failed, setFailed] = useState(false);
  /** The move picked with the arrow keys. */
  const [picked, setPicked] = useState<string | null>(null);
  /** The hands up close. */
  const [reading, setReading] = useState(false);
  /** They were read and put away: they come up by themselves once a hand. */
  const [read, setRead] = useState(false);

  useEffect(() => {
    let gone = false;
    let current = start;
    let wrongHere = 0;
    const act = (a: DealAction): DealOutcome => {
      const r = perform(current, a);
      notes.current = [...notes.current, noteOf(current, a, r.mistake)];
      wrongHere = r.mistake ? wrongHere + 1 : 0;
      current = r.state;
      setState(current);
      setMistake((m) => (r.mistake ? { why: r.mistake, id: (m?.id ?? 0) + 1 } : null));
      if (a.type === "prep" && a.spread) setSpread(a.spread);
      const how = a.type === "card" && !r.mistake ? a.landing?.how : undefined;
      setThrown((p) => (how && how !== "good" ? { how, id: (p?.id ?? 0) + 1 } : null));
      if (r.mistake) setMistakes((n) => n + 1);
      scene.current?.setHint(wrongHere >= HINT_AFTER);
      return r;
    };
    // three.js is only downloaded for this table.
    import("./scene")
      .then(({ DealingScene }) => {
        if (gone || !canvas.current || !labels.current) return;
        scene.current = new DealingScene({ canvas: canvas.current, labels: labels.current, state: current, perform: act, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
        began.current = performance.now();
        setState(current);
        canvas.current.focus({ preventScroll: true });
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
  }, [start]);

  useEffect(() => {
    if (!mistake) return;
    const id = setTimeout(() => setMistake(null), NOTE_MS);
    return () => clearTimeout(id);
  }, [mistake]);

  const end = useEffectEvent((ms: number) => onEnd({ stages: report(notes.current), ms, wins: wins(state!), byHand: byHand(notes.current) }, state!.button));
  const done = state?.step === "done";
  useEffect(() => {
    if (!done) return;
    const ms = performance.now() - began.current;
    const id = setTimeout(() => end(ms), END_MS);
    return () => clearTimeout(id);
  }, [done]);

  const shown = state?.shown.some(Boolean) ?? false;
  const toPay = shown && (state?.step === "split" || state?.step === "push");
  const canRead = shown && !done && state?.step !== "sweep" && state?.step !== "button";
  const open = reading && canRead;
  // Already at work on the pots: no need to read them first.
  const seen = read || (state?.won.length ?? 0) > 0;
  useEffect(() => {
    if (!toPay || seen) return;
    // Not over cards on their way or a pot in the hand: then a little later.
    const id = setInterval(() => scene.current?.resting && setReading(true), READ_MS);
    return () => clearInterval(id);
  }, [toPay, seen]);
  const closeHands = () => {
    setReading(false);
    if (toPay) setRead(true);
  };

  const name = (c: Choice) => fill(t(c.key), { n: c.n ?? "", pot: c.pot ?? "" });
  const list = state ? choices(state) : [];
  const at = list.findIndex((c) => name(c) === picked);

  // The picked place is lit, and new labels are put over theirs.
  useLayoutEffect(() => scene.current?.point(at < 0 ? null : list[at].action));

  const pick = (i: number) => {
    setPicked(name(list[(i + list.length) % list.length]));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at < 0 ? -1 : at - 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
    if (open || list.length === 0 || (step === undefined && e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    if (step !== undefined) return pick(step);
    if (at >= 0 && !e.repeat) scene.current?.act(list[at].action);
  };

  const help = () => {
    if (!state) return;
    const before = notes.current.length;
    if (!scene.current?.auto()) return;
    closeHands();
    const made = notes.current.slice(before);
    // The shuffle makes its move a little later: noted now, the stage is marked all the same.
    notes.current = [...notes.current.slice(0, before), ...(made.length > 0 ? made.map((n) => ({ ...n, helped: true })) : [{ stage: stageOf(state), helped: true }])];
  };

  // The button goes away with the shuffle: the keyboard goes on at the table.
  const skip = () => {
    scene.current?.skipPrep();
    canvas.current?.focus({ preventScroll: true });
  };

  // Chip work and the hands take their focused button or number pad away with them: the keyboard goes on at the desk or the table.
  const chipWork = state && DESK.includes(state.step) ? `${state.step}${state.payouts.length}` : "";
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    const desk = canvas.current?.parentElement?.querySelector<HTMLElement>("canvas[data-desk]");
    (desk ?? canvas.current)?.focus({ preventScroll: true });
  }, [chipWork, open]);

  const step = state ? fill(t(dealStepKey(state)), { n: stepNumber(state), k: state.board.length + 1 }) : t("dealLoading");

  return (
    <div className="relative -mx-3 -mb-8 -mt-4 min-h-[420px] flex-1 overflow-hidden bg-[#0a0605] sm:mx-0 sm:mb-0 sm:rounded-3xl flat:-mb-8 flat:-mt-1 flat:min-h-0 flat:rounded-none">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label={t("dealTableSr")}
        data-step={state?.step}
        onKeyDown={onKey}
        onPointerDown={() => setPicked(null)}
        className="absolute inset-0 h-full w-full cursor-grab touch-none select-none outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-gold-300 active:cursor-grabbing sm:rounded-3xl"
      />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden">
        {state && TableLabels({ s: state, t, lang })}
      </div>
      {state && <PotList s={state} />}
      {state?.step === "potSize" && <PotSizeTask key={`${chipWork}${state.turns}`} s={state} act={(a) => scene.current?.act(a)} />}
      {state?.step === "pots" && <PotTask key={chipWork} s={state} act={(a) => scene.current?.act(a)} />}
      {/* A shared pot is cut after the hands were read; opened again, they lie over the desk. */}
      {state && (state.step === "count" || state.step === "change" || (state.step === "split" && seen)) && (
        <div inert={open}>
          <ChipTask key={chipWork} s={state} act={(a) => scene.current?.act(a)} />
        </div>
      )}
      {canRead && !open && state?.step !== "split" && (
        <button type="button" className="btn-ghost absolute bottom-[4.25rem] right-3 bg-black/45 flat:bottom-2" onClick={() => setReading(true)}>
          {t("dealHands")}
        </button>
      )}
      {state && open && <HandsView s={state} onClose={closeHands} />}
      {/* On its side, a split has two buttons up there: the notes go under them. */}
      <div className={`pointer-events-none absolute inset-x-3 top-3 flex flex-col items-center gap-2 text-center flat:inset-x-40 ${state?.step === "split" ? "flat:top-14" : "flat:top-1.5"}`}>
        {/* A phone on its side: in the empty middle of the header, off the far seats. */}
        <p aria-live="polite" className="break-keep rounded-2xl bg-black/55 px-4 py-2 text-[15px] text-balance font-bold text-white flat:fixed flat:left-1/2 flat:top-6 flat:z-40 flat:w-max flat:max-w-[calc(100vw-24rem)] flat:-translate-x-1/2 flat:-translate-y-1/2 flat:bg-transparent flat:p-0 flat:text-sm flat:leading-tight">
          {failed ? t("dealNo3d") : step}
        </p>
        <p role="status" key={mistake?.id} className={mistake ? "animate-fade-up break-keep text-balance rounded-2xl bg-[#7f1d1d]/90 px-4 py-2 text-[15px] font-bold text-white" : "sr-only"}>
          {mistake && t(`dealMistake_${mistake.why}` as MessageKey)}
        </p>
        <p aria-live="polite" data-thrown key={`throw${thrown?.id}`} className={thrown ? "animate-fade-up rounded-2xl bg-gold-400 px-4 py-2 text-[15px] font-bold text-felt-950" : "sr-only"}>
          {thrown && t(`dealThrow_${thrown.how}` as MessageKey)}
        </p>
        {/* How the deck was spread, for as long as it lies there. */}
        <p aria-live="polite" data-spread className={spread && state?.step === "turnover" ? "tabular animate-fade-up break-keep text-balance rounded-2xl bg-gold-400 px-4 py-2 text-[15px] font-bold text-felt-950" : "sr-only"}>
          {spread && state?.step === "turnover" && `${fill(t("dealSpread"), { score: spread.score, seen: spread.seen })} · ${t(spreadTip(spread))}`}
        </p>
      </div>
      <div className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-2 flat:bottom-auto flat:top-1">
        {state && state.prep < PREP.length && (
          <div className="absolute bottom-full right-0 mb-2 flat:bottom-auto flat:top-full flat:mb-0 flat:mt-2">
            <button type="button" className="btn-ghost bg-black/45" onClick={skip}>
              {t("dealSkip")}
            </button>
          </div>
        )}
        <span className="tabular rounded-full bg-black/55 px-3 py-1.5 text-sm font-bold text-white/85">{fill(t("dealMistakes"), { n: mistakes })}</span>
        <p aria-live="assertive" data-pick className={at < 0 ? "sr-only" : "min-w-0 truncate rounded-full flat:absolute flat:left-0 flat:top-full flat:mt-2 bg-gold-400 px-3 py-1.5 text-sm font-bold text-felt-950"}>
          {at < 0 ? "" : name(list[at])}
        </p>
        {/* Off the desk, which fills the table down to here. */}
        {canRead && !open && state?.step === "split" && (
          <button type="button" className="btn-ghost ml-auto shrink-0 bg-black/45 max-[379px]:px-3" onClick={() => setReading(true)}>
            {t("dealHands")}
          </button>
        )}
        <button type="button" className="btn-ghost shrink-0 bg-black/45 max-[379px]:px-3" disabled={!state || done} onClick={help}>
          {t("dealAuto")}
        </button>
      </div>
    </div>
  );
}

/** What would have made the spread better. */
const spreadTip = ({ score, seen }: Spread): MessageKey => (score >= 85 ? "dealSpreadGood" : seen < 46 ? "dealSpreadWider" : "dealSpreadRounder");

const winners = (s: DealState) => [...new Set(s.won.map((w) => w.seat + 1))].sort((a, b) => a - b).join(", ");

/** The seat to deal to, the side pot to push, or the winners. */
function stepNumber(s: DealState): string {
  if (s.step === "done") return winners(s);
  if (s.step === "riffle") return String(PREP.slice(0, s.prep + 1).filter((m) => m === "riffle").length);
  if (s.step === "count") return String(s.street[s.street.length - 1].seat + 1);
  if (s.step === "potSize") return String(s.turn! + 1);
  if (s.step === "change") return String(s.over!.seat + 1);
  if (s.step === "push") return String(s.payouts[s.payouts.length - 1].pot);
  const seat = nextSeat(s);
  return seat === null ? "" : String(seat + 1);
}

"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { cardsOn, nextBoard } from "@/dealing/boards";
import { halfName } from "@/dealing/cut";
import type { Row } from "@/dealing/chipWork";
import { choices, type Choice } from "@/dealing/choices";
import { changing, heldUp, maySum, nextSeat, perform, undone, type Chore, type DealAction, type DealMistake, type DealOutcome, type DealState, type DealStep } from "@/dealing/deal";
import { byHand, noteOf, report, stageOf, type Note } from "@/dealing/report";
import type { Landing } from "@/dealing/pitch";
import { STACKED, type Lay } from "@/dealing/betLay";
import type { Spread } from "@/dealing/ribbon";
import { PREP } from "@/dealing/shuffle";
import { deckFor, prettyCard } from "@/poker/core/cards";
import { wins } from "@/dealing/winners";
import { flashedSeat, FlashTask } from "./FlashTask";
import { AnnounceTask } from "./AnnounceTask";
import { ChipTask } from "./ChipTask";
import type { Result } from "./HandResult";
import { PotSizeTask } from "./PotSizeTask";
import { PotTask } from "./PotTask";
import { ReadTask, readWhich } from "./ReadTask";
import { choreKey, dealStepKey, mistakeKey, stepBoard, undoneKey } from "./stepKey";
import { SurpriseTask } from "./SurpriseTask";
import { chipLabels, TableChips } from "./TableChips";
import { PotList, TableLabels } from "./TableLabels";
import type { DealingScene } from "./scene";

/** Wrong twice at the same step: the right place lights up. */
const HINT_AFTER = 2;
const NOTE_MS = 2600;
/** Being told off takes a little longer to read. */
const SCOLD_MS = 3800;
/** The button slides into place before the result comes up. */
const END_MS = 900;
/** The line on top: what to do. On its side it lies in the header. */
const PROMPT =
  "break-keep rounded-2xl bg-black/55 px-4 py-2 text-[15px] lg:text-lg text-balance font-bold flat:fixed flat:left-1/2 flat:top-6 flat:z-40 flat:w-max flat:max-w-[calc(100vw-24rem)] flat:-translate-x-1/2 flat:-translate-y-1/2 flat:bg-transparent flat:p-0 flat:text-sm flat:leading-tight";
/** Steps where chips are worked with: on a desk over the table, or in front of the dealer. */
const DESK: readonly DealStep[] = ["count", "announce", "rule", "early", "flash", "read", "potSize", "change", "halve", "split"];

/** One hand from the shuffle to moving the button, dealt by hand on a 3D table. */
export function DealingTable({ start, resumed, onMove, onEnd }: { start: DealState; resumed?: { notes: readonly Note[]; ms: number }; onMove: (state: DealState, notes: readonly Note[], ms: number) => void; onEnd: (r: Result, end: DealState) => void }) {
  const { t, lang } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<DealingScene | null>(null);
  const notes = useRef<readonly Note[]>(resumed?.notes ?? []);
  const began = useRef(0);
  const [state, setState] = useState<DealState | null>(null);
  const [mistake, setMistake] = useState<{ why: DealMistake; id: number } | null>(null);
  const [mistakes, setMistakes] = useState(() => (resumed?.notes ?? []).filter((n) => n.why || n.left).length);
  /** The chores just put off. `again`: not for the first time. */
  const [scold, setScold] = useState<{ chores: readonly Chore[]; again: boolean; id: number } | null>(null);
  /** The change that was put off is being cut now. */
  const [giving, setGiving] = useState(false);
  const [spread, setSpread] = useState<Spread | null>(null);
  const [thrown, setThrown] = useState<{ how: Landing["how"]; id: number } | null>(null);
  const [failed, setFailed] = useState(false);
  /** The move picked with the arrow keys. */
  const [picked, setPicked] = useState<string | null>(null);
  /** The pot being cut in front of the dealer (`for`: which one), or left there to see the cards again. */
  const [cutting, setCutting] = useState({ for: "", open: false });
  /** The chips in front of the dealer (`for`: which work), and the stack last touched. */
  const [chips, setChips] = useState<{ for: string; rows: readonly Row[]; row: number } | null>(null);
  /** The pots are worked out on the desk instead (`turns`: in which round). */
  const [sums, setSums] = useState<number | null>(null);

  /** Real table: the state in which the dealer looked up what comes next. It is hidden again with the next move. */
  const [peeked, setPeeked] = useState<DealState | null>(null);
  /** How the bet to be read out lies. */
  const [lay, setLay] = useState<Lay | null>(null);
  const bare = start.real && peeked !== state;

  /** The advice to turn the phone was put away. */
  const [turned, setTurned] = useState(false);

  /** Draw games: the stub lies spread to be counted. */
  const [counting, setCounting] = useState(false);
  const canCount = !!state?.draw && state.step === "burn";

  const canSum = state !== null && maySum(state);
  const sumOpen = canSum && sums === state.turns;
  const canGive = !!state?.late && !["count", "announce", "potSize", "read", "rule", "early"].includes(state.step);
  const lateOpen = giving && canGive;
  const chipWork = lateOpen ? "late" : state && (sumOpen || DESK.includes(state.step)) ? `${state.step}${state.payouts.length}${state.half ?? ""}${state.boardOn ?? ""}` : "";

  // A tap on the pot does what the button does.
  const openCut = useEffectEvent(() => setCutting({ for: chipWork, open: true }));
  const moved = useEffectEvent((rows: readonly Row[], row: number) => setChips({ for: chipWork, rows, row }));

  useEffect(() => {
    let gone = false;
    let current = start;
    let wrongHere = 0;
    const tellOff = (chores: readonly Chore[]) => {
      if (chores.length === 0) return;
      const again = chores.some((c) => notes.current.some((n) => n.left === c));
      notes.current = [...notes.current, ...chores.map((left) => ({ stage: stageOf(current), left }))];
      setScold((s) => ({ chores, again, id: (s?.id ?? 0) + 1 }));
      setMistakes((n) => n + chores.length);
      navigator.vibrate?.([40, 60, 40]);
    };
    const act = (a: DealAction): DealOutcome => {
      const r = perform(current, a);
      tellOff(r.skipped ?? []);
      if (a.type !== "pass" || r.mistake) notes.current = [...notes.current, noteOf(current, a, r.mistake)];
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
        scene.current = new DealingScene({ canvas: canvas.current, labels: labels.current, state: current, resumed: !!resumed, perform: act, onCut: () => openCut(), onChips: (rows, row) => moved(rows, row), onStub: setCounting, onLay: setLay, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
        began.current = performance.now() - (resumed?.ms ?? 0);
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
  }, [start, resumed]);

  // Kept after every move, once the notes of it are complete.
  const keep = useEffectEvent((s: DealState) => onMove(s, notes.current, performance.now() - began.current));
  useEffect(() => {
    if (state && state.step !== "done") keep(state);
  }, [state, mistakes]);

  useEffect(() => {
    if (!mistake) return;
    const id = setTimeout(() => setMistake(null), NOTE_MS);
    return () => clearTimeout(id);
  }, [mistake]);

  useEffect(() => {
    if (!scold) return;
    const id = setTimeout(() => setScold(null), SCOLD_MS);
    return () => clearTimeout(id);
  }, [scold]);

  const end = useEffectEvent((ms: number) => onEnd({ spec: start.spec, stages: report(notes.current), ms, real: start.real, wins: wins(state!), byHand: byHand(notes.current) }, state!));
  const done = state?.step === "done";
  useEffect(() => {
    if (!done) return;
    const ms = performance.now() - began.current;
    const id = setTimeout(() => end(ms), END_MS);
    return () => clearTimeout(id);
  }, [done]);

  /** Badeucey and badacey: what the half that is not the badugi is called. */
  const half = t(halfName(start.spec, "high"));
  const name = (c: Choice) => fill(t(c.key), { n: c.n ?? "", pot: c.pot ?? "", a: half });
  const list = state ? choices(state) : [];
  const at = list.findIndex((c) => name(c) === picked);

  // The picked place is lit, and new labels are put over theirs.
  useLayoutEffect(() => scene.current?.point(at < 0 ? null : list[at].action));

  const pick = (i: number) => {
    setPicked(name(list[(i + list.length) % list.length]));
  };
  const onKey = (e: KeyboardEvent) => {
    if (scene.current?.workKey(e.key)) return e.preventDefault();
    const step = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at < 0 ? -1 : at - 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
    if (list.length === 0 || (step === undefined && e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    if (step !== undefined) return pick(step);
    if (at >= 0 && !e.repeat) scene.current?.act(list[at].action);
  };

  const help = () => {
    if (!state) return;
    const before = notes.current.length;
    if (!scene.current?.auto()) return;
    const made = notes.current.slice(before);
    // The shuffle makes its move a little later: noted now, the stage is marked all the same.
    notes.current = [...notes.current.slice(0, before), ...(made.length > 0 ? made.map((n) => ({ ...n, helped: true })) : [{ stage: stageOf(state), helped: true }])];
  };

  const peek = () => {
    if (!state) return;
    notes.current = [...notes.current, { stage: stageOf(state), peeked: true }];
    setPeeked(state);
    onMove(state, notes.current, performance.now() - began.current);
    canvas.current?.focus({ preventScroll: true });
  };

  // The button goes away with the shuffle: the keyboard goes on at the table.
  const skip = () => {
    scene.current?.skipPrep();
    canvas.current?.focus({ preventScroll: true });
  };

  // Chip work takes its focused button or number pad away with it: the keyboard goes on at the table.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    canvas.current?.focus({ preventScroll: true });
  }, [chipWork, canCount]);
  const toCut = !!state && (state.step === "split" || state.step === "halve") && heldUp(state).length === 0;
  useEffect(() => {
    if (!canGive) return;
    scene.current?.workOn(lateOpen);
    if (lateOpen) canvas.current?.focus({ preventScroll: true });
  }, [canGive, lateOpen]);
  const cutOpen = toCut && cutting.for === chipWork && cutting.open;
  useEffect(() => {
    if (!toCut) return;
    scene.current?.workOn(cutOpen);
    if (cutOpen) canvas.current?.focus({ preventScroll: true });
  }, [toCut, cutOpen]);
  const atChips = state && chips?.for === chipWork && (state.step === "change" || lateOpen || cutOpen) ? chips : null;
  /** Change that was put off is cut as it was when it was due. */
  const desk = state && lateOpen ? changing(state) : state;

  const step = state && desk ? fill(t(dealStepKey(desk)), { n: stepNumber(desk), a: desk.step === "read" ? readWhich(desk, t) : half, all: start.spec.draws ?? "", k: state.step === "pots" ? state.pots.length - 1 : state.draw ? state.draw.round : cardsOn(state, nextBoard(state) ?? "board").length + 1 }) : t("dealLoading");

  const board = state && stepBoard(state);
  /** What is played for, and how many cards are left once the dealer has spread them: whether they are enough is for the dealer to see. */
  const { stakes } = start;
  const facts = [
    // Not over the hands while they are read.
    ...(stakes && state?.prep === PREP.length && !state.shown.some(Boolean) ? [fill(t(state.draw ? "dealLimits" : "dealStakes"), { ante: money(stakes.ante), bringIn: money(stakes.bringIn), sb: money(stakes.sb), bb: money(stakes.small), small: money(stakes.small), big: money(stakes.big) })] : []),
    ...(canCount && counting ? [fill(t("dealStub"), { n: state.stub.length })] : []),
  ].join(" · ");

  /** What was put off and is still to be done before the next card. */
  const waiting = state ? undone(state) : [];
  const seatsOf = (chore: Chore) => waiting.flatMap((u) => (u.chore === chore && u.seat !== undefined ? [u.seat + 1] : [])).join(", ");
  const left = waiting.length > 0 ? fill(t("dealLeft"), { list: [...new Set(waiting.map((u) => u.chore))].map((c) => fill(t(undoneKey(c)), { n: seatsOf(c) })).join(" · ") }) : "";

  /** What to do is only said when the dealer looks it up. The panels ask for themselves. */
  const hidden = bare && !failed && !done && state !== null && !DESK.includes(state.step);

  /** Nothing lies below the table: no list of pots, shown hands, desk or shuffle. */
  const roomBelow = state !== null && state.prep === PREP.length && state.pots.length < 2 && !state.shown.some(Boolean) && !atChips && !sumOpen && !DESK.includes(state.step);

  const stubButton = (place: string) => (
    <button type="button" data-over className={`btn-ghost bg-black/45 ${place}`} onClick={() => (counting ? scene.current?.gatherStub() : scene.current?.spreadStub())}>
      {t(counting ? "dealStubGather" : "dealStubSpread")}
    </button>
  );

  return (
    <div className="relative -mx-3 -mb-8 -mt-4 min-h-[420px] flex-1 overflow-hidden bg-[#0a0605] sm:mx-0 sm:mb-0 sm:rounded-3xl flat:-mb-8 flat:-mt-1 flat:min-h-0 flat:rounded-none">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label={t(atChips ? (desk?.step === "change" ? "chipDeskChangeSr" : "chipDeskSplitSr") : "dealTableSr")}
        data-step={state?.step}
        data-board={state?.board.length}
        data-board2={state?.board2.length}
        onKeyDown={onKey}
        onPointerDown={() => setPicked(null)}
        className="absolute inset-0 h-full w-full cursor-grab touch-none select-none outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-gold-300 active:cursor-grabbing sm:rounded-3xl"
      />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden">
        {state && TableLabels({ s: state, t, lang, bare })}
        {desk && atChips && chipLabels(desk, atChips.rows, t, bare)}
      </div>
      {state && !atChips && !bare && !["read", "rule", "early"].includes(state.step) && <PotList s={state} />}
      {state?.step === "potSize" && <PotSizeTask key={`${chipWork}${state.turns}`} s={state} act={(a) => scene.current?.act(a)} />}
      {state?.step === "announce" && <AnnounceTask key={`${chipWork}${state.turns}`} s={state} lay={lay ?? STACKED} onLay={(what) => scene.current?.layBet(what)} act={(a) => scene.current?.act(a)} pass={() => scene.current?.pass()} />}
      {(state?.step === "rule" || state?.step === "early") && <SurpriseTask key={`${chipWork}${state.turns}`} s={state} lay={lay ?? STACKED} onLay={(what) => scene.current?.layBet(what)} act={(a) => scene.current?.act(a)} />}
      {state?.step === "flash" && <FlashTask key={state.exposed.length} s={state} act={(a) => scene.current?.act(a)} />}
      {state?.step === "read" && <ReadTask key={`${chipWork}${state.reads}`} s={state} act={(a) => scene.current?.act(a)} pass={() => scene.current?.pass()} />}
      {sumOpen && <PotTask key={chipWork} s={state} act={(a) => scene.current?.act(a)} />}
      {state?.step === "count" && <ChipTask key={chipWork} s={state} act={(a) => scene.current?.act(a)} pass={() => scene.current?.pass()} />}
      {desk && atChips && <TableChips key={chipWork} s={desk} rows={atChips.rows} row={atChips.row} act={(a) => scene.current?.act(a)} pass={() => (lateOpen ? setGiving(false) : scene.current?.pass())} />}
      {state && state.board.length > 0 && <p className="sr-only">{`${t(state.spec.boards === 2 ? "dealTop" : "dealBoard")}: ${state.board.map(prettyCard).join(" ")}`}</p>}
      {state && state.board2.length > 0 && <p className="sr-only">{`${t("dealBottom")}: ${state.board2.map(prettyCard).join(" ")}`}</p>}
      {/* On its side, a split and change still to be given have two buttons up there: the notes go under them. */}
      <div className={`pointer-events-none absolute inset-x-3 bottom-3 top-3 flex flex-col items-center gap-2 text-center flat:inset-x-40 ${toCut || (canGive && !atChips) ? "flat:top-14" : "flat:top-1.5"}`}>
        {/* A phone on its side: in the empty middle of the header, off the far seats. */}
        {hidden ? (
          <button type="button" data-over data-peek className={`${PROMPT} pointer-events-auto min-h-11 text-gold-300 underline decoration-gold-300/50 underline-offset-4`} onClick={peek}>
            {t("dealPeek")}
          </button>
        ) : (
          <p data-over aria-live="polite" className={`${PROMPT} text-white`}>
            {failed ? t("dealNo3d") : board ? `${t(board === 1 ? "dealTop" : "dealBottom")}: ${step}` : step}
          </p>
        )}
        {state && facts && (
          <p data-over className="tabular -mt-1 rounded-full bg-black/55 px-3 py-0.5 text-[13px] font-bold text-gold-300">
            {facts}
          </p>
        )}
        {left && !hidden && (
          <p data-over data-left className="break-keep text-balance rounded-2xl bg-[#431407]/90 px-3 py-0.5 text-[13px] font-bold text-[#fde68a]">
            {left}
          </p>
        )}
        {/* Upright, where the text and the names of the far seats need the top: in the room below the table. */}
        <div data-notices className={`flex flex-col items-center gap-2 ${roomBelow ? "max-sm:portrait:absolute max-sm:portrait:inset-x-0 max-sm:portrait:bottom-[calc(env(safe-area-inset-bottom)+3.75rem)]" : ""}`}>
        <p role="status" key={mistake?.id} className={mistake ? "animate-fade-up break-keep text-balance rounded-2xl bg-[#7f1d1d]/90 px-4 py-2 text-[15px] font-bold text-white" : "sr-only"}>
          {mistake && fill(t(mistakeKey(mistake.why, start.spec)), { a: half })}
        </p>
        <div role="alert" data-scold key={`scold${scold?.id}`} className={scold ? "animate-fade-up break-keep text-balance rounded-2xl border-2 border-[#f59e0b] bg-[#431407]/95 px-4 py-2 text-[15px] font-bold text-[#fde68a]" : "sr-only"}>
          {scold && (
            <>
              {scold.again && <p className="text-[#fb923c]">{t("dealWarnAgain")}</p>}
              {[...new Set(scold.chores)].map((c) => (
                <p key={c}>{t(choreKey(c))}</p>
              ))}
            </>
          )}
        </div>
        <p aria-live="polite" data-thrown key={`throw${thrown?.id}`} className={thrown ? "animate-fade-up rounded-2xl bg-gold-400 px-4 py-2 text-[15px] font-bold text-felt-950" : "sr-only"}>
          {thrown && t(`dealThrow_${thrown.how}` as MessageKey)}
        </p>
        </div>
        {/* How the deck was spread, for as long as it lies there. */}
        <p aria-live="polite" data-spread className={spread && state?.step === "turnover" ? "tabular animate-fade-up break-keep text-balance rounded-2xl bg-gold-400 px-4 py-2 text-[15px] font-bold text-felt-950" : "sr-only"}>
          {spread && state?.step === "turnover" && `${fill(t("dealSpread"), { score: spread.score, seen: spread.seen, all: spread.of })} · ${t(spreadTip(spread))}`}
        </p>
      </div>
      {/* Upright the table is small: there is room below it to say what would help, but not on a short screen. Not in the way of the shuffle, the list of pots or the shown hands. */}
      {roomBelow && !turned && !mistake && !scold && !thrown && (
        <div data-over data-turn className="absolute inset-x-3 bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4rem))] mx-auto hidden w-fit max-w-full items-center gap-1 rounded-full bg-black/55 py-1 pl-4 pr-1 text-[13px] font-semibold text-white/85 max-sm:portrait:flex [@media(max-height:700px)]:!hidden">
          <span className="break-keep">{t("dealTurnPhone")}</span>
          <button type="button" aria-label={t("close")} className="grid size-9 shrink-0 place-items-center rounded-full text-lg leading-none text-white/70" onClick={() => setTurned(true)}>
            ×
          </button>
        </div>
      )}
      {/* On its side: down here, off the all-ins of the far seats. */}
      {canSum && !sumOpen && (
        <button type="button" data-over className="btn-ghost absolute bottom-2 right-3 hidden bg-black/45 flat:block" onClick={() => setSums(state.turns)}>
          {t("potOnDesk")}
        </button>
      )}
      {canCount && stubButton("absolute bottom-2 right-3 hidden flat:block")}
      <p aria-live="polite" className="sr-only">
        {state && canCount && counting && fill(t("dealStub"), { n: state.stub.length })}
      </p>
      <div className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-2 flat:bottom-auto flat:top-1">
        {state && state.prep < PREP.length && (
          <div className="absolute bottom-full right-0 mb-2 flat:bottom-auto flat:top-full flat:mb-0 flat:mt-2">
            <button type="button" className="btn-ghost bg-black/45" onClick={skip}>
              {t("dealSkip")}
            </button>
          </div>
        )}
        <span data-over className="tabular rounded-full bg-black/55 px-3 py-1.5 text-sm font-bold text-white/85">{fill(t("dealMistakes"), { n: mistakes })}</span>
        <p aria-live="assertive" data-pick className={at < 0 ? "sr-only" : "min-w-0 truncate rounded-full flat:absolute flat:left-0 flat:top-full flat:mt-2 bg-gold-400 px-3 py-1.5 text-sm font-bold text-felt-950"}>
          {at < 0 ? "" : name(list[at])}
        </p>
        {canGive && !atChips && (
          <button type="button" data-over className="btn-primary ml-auto shrink-0 max-[379px]:px-3" onClick={() => setGiving(true)}>
            {t("dealGiveChange")}
          </button>
        )}
        {toCut && (
          <button type="button" data-over autoFocus className={`${cutOpen ? "btn-ghost bg-black/45" : "btn-primary"} ml-auto shrink-0 max-[379px]:px-3`} onClick={() => setCutting({ for: chipWork, open: !cutOpen })}>
            {t(cutOpen ? "dealSeeCards" : "dealCut")}
          </button>
        )}
        {canSum && (
          <button type="button" data-over className={`btn-ghost ml-auto shrink-0 bg-black/45 max-[379px]:px-3 ${sumOpen ? "" : "flat:hidden"}`} onClick={() => setSums(sumOpen ? null : state.turns)}>
            {t(sumOpen ? "potOnTable" : "potOnDesk")}
          </button>
        )}
        {canCount && stubButton("ml-auto shrink-0 max-[379px]:px-3 flat:hidden")}
        <button type="button" data-over className="btn-ghost shrink-0 bg-black/45 max-[379px]:px-3" disabled={!state || done} onClick={help}>
          {t("dealAuto")}
        </button>
      </div>
    </div>
  );
}

const money = (n: number) => n.toLocaleString("en-US");

/** What would have made the spread better. */
const spreadTip = ({ score, seen, of }: Spread): MessageKey => (score >= 85 ? "dealSpreadGood" : seen < of * 0.88 ? "dealSpreadWider" : "dealSpreadRounder");

const winners = (s: DealState) => [...new Set(s.won.map((w) => w.seat + 1))].sort((a, b) => a - b).join(", ");

/** The seat to deal to, the side pot to push, or the winners. */
function stepNumber(s: DealState): string {
  if (s.step === "done") return winners(s);
  if (s.step === "turnover") return String(deckFor(s.spec.deck).length);
  if (s.step === "riffle") return String(PREP.slice(0, s.prep + 1).filter((m) => m === "riffle").length);
  if (s.step === "count" || s.step === "announce") return String(s.street[s.street.length - 1].seat + 1);
  if (s.step === "potSize" || s.step === "rule" || s.step === "early" || s.step === "discard") return String(s.turn! + 1);
  if (s.step === "flash") return String(flashedSeat(s) + 1);
  if (s.step === "pots") return Math.max(0, ...(s.cut ?? [])).toLocaleString("en-US");
  if (s.step === "change") return String(s.over!.seat + 1);
  if (s.step === "push") return String(s.payouts.at(-1)?.pot ?? "");
  const seat = nextSeat(s);
  return seat === null ? "" : String(seat + 1);
}

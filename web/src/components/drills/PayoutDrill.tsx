"use client";

import { payoutType } from "@/drills/questionTypes";
import { payoutSlip } from "@/drills/amountSlip";
import { MyAnswer } from "./SlipNote";
import { useAutoExplain } from "@/lib/drillPause";
import { useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { payoutCards } from "@/dealing/quiz/drillCards";
import { Beside } from "../quiz/Beside";
import { QuizTable, type HoldFn, type QuizSeat } from "../quiz/QuizTable";
import type { Box, Boxes } from "../quiz/quizScene";
import { usePress } from "../quiz/usePress";
import { Dock, DockRoom } from "../Dock";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { playSound } from "@/lib/sound";
import type { SidePayout } from "@/poker/betting/payout";
import type { VariantSpec } from "@/poker/variants/spec";
import { amountLeft, breakChip, cutInto, cutting, denominations, isStack, moveAll, moveOnFelt, payoutMarks, payoutPoints, payoutPossible, pilesFor, stackAt, stacked, stackToPick, startPayout, typeAmount, worth, type ChipPiles, type ChipPlace, type ChipStack, type Cut, type Felt, type PayoutAnswer, type PayoutQuestion, type PayoutSideQ } from "@/drills/payout/payout";
import { formatAmount, NumPad } from "../NumPad";
import { chipLabel } from "../Chips";
import { ExplainSheet } from "../ExplainSheet";
import { Badge, Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { fillText, seatLabel } from "../PotBreakdown";
import { halfName, halfTag } from "./halves";
import { Task } from "./Task";
import { buzz, useChipDrag } from "./useChipDrag";
import type { DrillUI } from "./types";

type T = (key: MessageKey) => string;

/** More than one side to pay: hi-lo halves, split draw halves, or double board. */
const twoHalves = (q: PayoutQuestion) => q.sides.length >= 2;
/** Badeucey / badacey: a low half and a badugi half. */
const splitGame = (q: PayoutQuestion) => q.sides.some((s) => s.half === "badugi");
/** "하이"/"로우" in a hi-lo game, "2-7"/"A-5"/"바두기" in a split draw game; a one-sided game just has "팟". */
const sideName = (t: T, q: PayoutQuestion, side: Pick<PayoutSideQ, "half" | "board">) => (twoHalves(q) ? halfName(t, side, q.sides) : t("poPot"));
/** The question's side a paid side came from (same half and board). */
const sourceOf = (q: PayoutQuestion, s: Pick<PayoutSideQ, "half" | "board">) => q.sides.find((x) => x.half === s.half && x.board === s.board)!;

/** What a seat won: HI / LO badges. */
function SeatWins({ q, seat }: { q: PayoutQuestion; seat: number }) {
  const { t } = useI18n();
  const wins = q.sides.filter((s) => s.winners.includes(seat));
  if (!wins.length) return null;
  return (
    <span className="mt-0.5 flex flex-wrap items-center justify-center gap-1">
      {wins.map((s, k) => (
        <span key={k} className="inline-flex items-center gap-0.5">
          {twoHalves(q) && <Badge tone={s.half === "high" ? "gold" : "sky"}>{halfTag(s, q.sides)}</Badge>}
          {!twoHalves(q) && <Badge tone="gold">{t("winBadge")}</Badge>}
        </span>
      ))}
    </span>
  );
}

/** "5,000×3 · 1,000×7 · 100×4". */
const stacksText = (stacks: readonly ChipStack[]) => stacks.map((s) => `${formatAmount(s.denomination)}×${s.count}`).join(" · ");

type Drag = ReturnType<typeof useChipDrag>;
/** Where a button or a line of text lies over the table (px). */
const at = (b: Box) => ({ left: b.left, top: b.top, width: b.width, height: b.height });
/** A pot colour is at least this high for the finger (px). */
const FINGER = 48;
const fingerTop = (b: Box) => Math.min(b.top, b.top + b.height - FINGER);

/**
 * Over the pot in the middle, one button per colour: tap it to put a chip on the dealer's
 * stack, hold it for more, or drag the chips. A colour the pot has run out of must be made by breaking
 * a bigger chip (`breaking`: a tap breaks one chip into the next smaller colour).
 */
function PotColours({ q, stacks, areas, drag, breaking, onBreak, now }: { q: PayoutQuestion; now?: boolean; stacks: readonly ChipStack[]; areas: Boxes["areas"]; drag: Drag; breaking: boolean; onBreak: (d: number) => void }) {
  const { t } = useI18n();
  const colours = denominations(q);
  return colours.map((d) => {
    const b = areas[`pot:${d}`];
    if (!b) return null;
    const count = stacks.find((s) => s.denomination === d)?.count ?? 0;
    const off = breaking ? !breakChip(stacks, d, colours) : count === 0;
    const top = fingerTop(b);
    return (
      <button
        key={d}
        type="button"
        data-tap={!off || undefined}
        disabled={off}
        aria-label={fillText(t(breaking ? "poBreakChip" : "poGive"), { chip: formatAmount(d) })}
        onPointerDown={(e) => !breaking && drag.grab(e, "pot", d, count * d)}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => (breaking ? onBreak(d) : drag.click(e, "pot", d))}
        className={`absolute z-10 flex select-none items-end justify-center rounded-xl border-2 transition-colors disabled:cursor-default ${breaking ? `cursor-pointer ${off ? "border-transparent" : "border-sky-300/70"}` : `cursor-grab touch-none ${now && !off ? "border-gold-400/70" : "border-transparent"}`}`}
        style={{ ...at(b), top, height: b.top + b.height - top }}
      >
        <span className={`tabular translate-y-1/2 rounded-md bg-black/75 px-1 text-[11px] font-black leading-[1.35] ${off ? "text-white/45" : "text-ivory"}`}>{chipLabel(d)}</span>
      </button>
    );
  });
}

function POTable({ q, a, piles, stacks = NO_STACKS, drag, breaking = false, onBreak = () => {}, onPush, now, hold, children }: { now?: boolean; q: PayoutQuestion; a: PayoutAnswer; piles: ChipPiles; stacks?: ChipPiles; drag?: Drag; breaking?: boolean; onBreak?: (d: number) => void; onPush?: (k: number) => void; hold?: Ref<HoldFn>; /** Over the dealer's stacks. */ children?: (areas: Boxes["areas"]) => ReactNode }) {
  const { t } = useI18n();
  // The table is laid out again only when chips have moved.
  const key = JSON.stringify([piles, stacks]);
  const cards = useMemo(() => {
    const [p, s] = JSON.parse(key) as [ChipPiles, ChipPiles];
    return payoutCards(q, p, s);
  }, [q, key]);
  const seats: QuizSeat[] = Array.from({ length: q.players }, (_, seat) => {
    const k = q.winners.indexOf(seat);
    const drop = drag && k >= 0 ? String(k) : undefined;
    const paid = k >= 0 ? Number(a.values[k]) : 0;
    return {
      state: "idle",
      badge: <SeatWins q={q} seat={seat} />,
      caption: paid > 0 && <span className="tabular text-gold-200">{formatAmount(paid)}</span>,
      chips: paid,
      off: k < 0,
      drop,
      hot: drop !== undefined && drag?.over === drop,
    };
  });
  const noLow = q.sides.some((s) => s.half === "low" && s.winners.length === 0) && twoHalves(q);
  const left = amountLeft(q, a);
  // The chips lying in the pot: the dealer's stack is out of it.
  const inPot = worth(piles[0]);
  return (
    <section aria-label={t("poTableLabel")} data-drop="pot" className="flex flex-1 flex-col">
      <QuizTable
        cards={cards}
        seats={seats}
        lifted={NONE}
        lit={null}
        titles={[]}
        asking={false}
        onSeat={onPush && ((seat) => onPush(q.winners.indexOf(seat)))}
        hold={hold}
        over={(areas) => {
          const own = denominations(q).flatMap((d) => areas[`pot:${d}`] ?? []);
          const [l, r] = [Math.min(...own.map((b) => b.left)), Math.max(...own.map((b) => b.left + b.width))];
          // Over the highest stack.
          const top = Math.min(...own.map((b) => fingerTop(b))) - 1;
          return (
            <>
              <div data-pot className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-full flex-col items-center" style={{ left: (l + r) / 2, top }}>
                <span className={`tabular whitespace-nowrap rounded-md bg-black/60 px-1.5 text-xs font-bold leading-[1.4] ${left < 0 ? "text-lose" : "text-gold-200"}`}>
                  {!drag || (inPot === q.pot && left === q.pot) ? stacksText(q.stacks) : left < 0 ? fillText(t("poOver"), { amount: -left }) : inPot > 0 && fillText(t("poLeft"), { amount: inPot })}
                </span>
                {noLow && <span className="text-[11px] font-bold leading-tight text-sky-200">{t("poNoLow")}</span>}
              </div>
              {drag && inPot > 0 && <PotColours q={q} stacks={piles[0]} areas={areas} drag={drag} breaking={breaking} onBreak={onBreak} now={now} />}
              {children?.(areas)}
            </>
          );
        }}
        className="flex-1"
      />
    </section>
  );
}
const NONE: readonly number[] = [];
const NO_STACKS: ChipPiles = [];

function Question({ q, how, pad }: { q: PayoutQuestion; how?: string; pad?: boolean }) {
  const { t } = useI18n();
  return <Task pad={pad} ask={fillText(t("poAsk"), { pot: q.pot })} how={how} />;
}

function Verdict({ q, a }: { q: PayoutQuestion; a: PayoutAnswer }) {
  const { t } = useI18n();
  const ok = payoutPoints(q, a) === payoutPossible(q);
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {q.winners.map((w) => `${seatLabel(t, w)} ${formatAmount(q.split.amounts[w])}`).join(" · ")}
    </Feedback>
  );
}

/** Each winner's amount: tap to choose whose is typed; after answering, marked against the answer. The chips lie on the table. */
function Rows({ q, a, active, onSelect, reveal }: { q: PayoutQuestion; a: PayoutAnswer; active?: number; onSelect?: (k: number) => void; reveal?: boolean }) {
  const { t } = useI18n();
  const marks = payoutMarks(q, a);
  return (
    <ol className={`mt-1.5 grid gap-1.5 ${q.winners.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {q.winners.map((w, k) => {
        const amount = a.values[k] === "" ? 0 : Number(a.values[k]);
        return (
          <li key={w}>
            <button
              type="button"
              disabled={!onSelect}
              onClick={() => onSelect?.(k)}
              aria-pressed={onSelect && active !== undefined ? active === k : undefined}
              aria-label={`${seatLabel(t, w)} ${formatAmount(amount)}`}
              className={`flex min-h-12 w-full select-none flex-col items-center justify-center rounded-xl border px-1.5 py-1 leading-tight transition disabled:cursor-default ${
                reveal ? (marks[k] ? "border-win/50 bg-win/10" : "border-lose/50 bg-lose/10") : active === k ? "border-gold-400 bg-gold-400/[0.09] ring-2 ring-gold-400/30" : "border-transparent bg-white/[0.06]"
              }`}
            >
              <span className="whitespace-nowrap text-xs font-extrabold">
                {reveal && <span className={marks[k] ? "text-win" : "text-lose"}>{marks[k] ? "✓" : "✗"} </span>}
                {seatLabel(t, w)}
              </span>
              <span className={`tabular text-base font-black ${amount ? "text-gold-200" : "text-white/30"}`}>{amount ? formatAmount(amount) : "—"}</span>
              {reveal && !marks[k] && <span className="tabular text-xs font-bold text-win">{formatAmount(q.split.amounts[w])}</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

type Mode = "chips" | "number";

/** The small buttons beside the cuts and over the keypad. */
const SMALL = "min-h-10 shrink-0 whitespace-nowrap rounded-lg border px-2 text-[13px] font-bold transition disabled:opacity-35";

/** Who is being paid, what is left in the pot, and the way back to chips. */
function GiveLine({ q, a, active, onChips }: { q: PayoutQuestion; a: PayoutAnswer; active: number; onChips: () => void }) {
  const { t } = useI18n();
  const left = amountLeft(q, a);
  return (
    <p className="mb-2 flex items-center justify-between gap-2 text-sm font-bold">
      <span className="text-gold-200">{fillText(t("poGiveTo"), { player: seatLabel(t, q.winners[active]) })}</span>
      <span className={`tabular ${left < 0 ? "text-lose" : "text-white/70"}`}>{fillText(t(left < 0 ? "poOver" : "poLeft"), { amount: Math.abs(left) })}</span>
      <button type="button" onClick={onChips} className={`${SMALL} border-transparent bg-white/[0.09] text-white/80`}>
        {t("poByChips")}
      </button>
    </p>
  );
}

/** Undo, everything left to the winner picked, and done: pinned to the thumb zone. */
function PushControls({ inPot, done, canUndo, onRest, onUndo, onSubmit }: { inPot: number; done: boolean; canUndo: boolean; onRest: () => void; onUndo: () => void; onSubmit: () => void }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-[1fr_auto_1.7fr] gap-1.5">
      <button type="button" className="btn-ghost min-h-12 px-1" disabled={!canUndo} onClick={onUndo}>
        {t("poUndo")}
      </button>
      <button type="button" className="btn-ghost min-h-12 whitespace-nowrap px-2.5 text-[13px]" disabled={inPot <= 0} onClick={onRest}>
        {t("poAllLeft")}
      </button>
      <button type="button" className="btn-primary min-h-12 px-2" disabled={!done} onClick={onSubmit}>
        {t("poPush")}
      </button>
    </div>
  );
}

/** Boards and halves are cut in two; at most four share a half. */
const CUTS = [2, 3, 4];

/**
 * Into how many stacks to cut: the pot, and once it is all in stacks, the stack picked. With it,
 * the toggle for breaking big chips (`onBreaking`: only with chips in the middle) and the way to the keypad. `count`: the cut under way; `can`: whether that many fit.
 */
function CutBar({ label, count, now, can, onCut, breaking, onBreaking, onNumber }: { now: boolean; label: string; count?: number; can: (n: number) => boolean; onCut: (n: number) => void; breaking: boolean; onBreaking?: () => void; onNumber: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mb-1.5 mt-2 flex items-center gap-1.5">
      {/* As wide for the pot as for a stack: the numbers stay where they are. */}
      <span className="min-w-[4.25rem] shrink-0 whitespace-nowrap text-xs font-bold text-white/80">{label}</span>
      <div role="group" aria-label={label} className="flex flex-1 gap-1">
        {CUTS.map((n) => (
          <button key={n} type="button" disabled={!can(n)} aria-pressed={count === n} onClick={() => onCut(n)} className={`tabular min-h-10 flex-1 rounded-lg border text-sm font-black transition disabled:cursor-default disabled:opacity-35 ${count === n ? "border-gold-400 bg-gold-400 text-felt-950" : now ? "border-transparent bg-gold-400/15 text-gold-200" : "border-transparent bg-white/[0.09] text-white/80"}`}>
            <span aria-hidden className="font-bold opacity-70">÷</span>
            {n}
          </button>
        ))}
      </div>
      <button type="button" aria-pressed={breaking} disabled={!onBreaking} onClick={onBreaking} className={`${SMALL} ${breaking ? "border-sky-300 bg-sky-400/25 text-sky-100 ring-2 ring-sky-300/40" : "border-transparent bg-white/[0.09] text-white/80"}`}>
        {t("poBreak")}
      </button>
      <button type="button" onClick={onNumber} className={`${SMALL} border-transparent bg-white/[0.09] text-white/80`}>
        {t("poByNumber")}
      </button>
    </div>
  );
}

/**
 * Over the dealer's stacks, which lie side by side to be compared and evened up: tap one to stack the pot's chips on it
 * and to push it, drag chips between stacks or back to the pot. A stack's chip dropped on a winner
 * pushes the whole stack. `cut`: the stacks being made now; the others wait.
 */
function Stacks({ stacks, cur, cut, onSelect, drag, areas }: { stacks: ChipPiles; cur: number; cut?: Cut; onSelect: (i: number) => void; drag: Drag; areas: Boxes["areas"] }) {
  const { t } = useI18n();
  const press = usePress(onSelect);
  return stacks.map((pile, i) => {
    const b = areas[`s${i}`];
    if (!b) return null;
    const amount = worth(pile);
    const place = stackAt(i);
    const waits = cut !== undefined && (i < cut.at || i >= cut.at + cut.n);
    const { onPointerDown, ...tap } = press(i, true);
    return (
      <button
        key={i}
        type="button"
        data-stack={i}
        data-drop={place}
        aria-pressed={cur === i}
        aria-label={fillText(t("poStackGive"), { n: String(i + 1), amount: formatAmount(amount) })}
        onPointerDown={(e) => {
          const d = Number((e.target as Element).closest<HTMLElement>("[data-chip]")?.dataset.chip);
          if (d) drag.grab(e, place, d, d * (pile.find((s) => s.denomination === d)?.count ?? 0));
          else onPointerDown(e);
        }}
        {...tap}
        onContextMenu={(e) => e.preventDefault()}
        className={`absolute z-10 flex select-none flex-col items-center justify-between rounded-xl border-2 transition-colors ${
          drag.over === place ? "border-gold-200 bg-gold-400/25 ring-4 ring-gold-400/50" : cur === i ? "border-gold-400 bg-gold-400/10 ring-2 ring-gold-400/40" : `border-dashed ${waits ? "border-white/20" : "border-white/45"}`
        }`}
        style={at(b)}
      >
        <span className="-translate-y-1/2 whitespace-nowrap rounded-md bg-black/70 px-1 text-[11px] font-bold leading-[1.35] text-white/85">{fillText(t("poStack"), { n: String(i + 1) })}</span>
        {pile.map((s) => {
          const c = areas[`${place}:${s.denomination}`];
          return c && <span key={s.denomination} data-chip={s.denomination} className="absolute cursor-grab touch-none" style={{ ...at(c), left: c.left - b.left - 2, top: c.top - b.top - 2 }} />;
        })}
        <span className={`tabular pointer-events-none relative translate-y-1/2 whitespace-nowrap rounded-md bg-black/80 px-1 text-[13px] font-black leading-[1.35] ${amount || (cut && cur === i) ? "text-gold-200" : "text-white/50"}`}>{!amount && cut && cur === i ? t("poHere") : amount ? formatAmount(amount) : "—"}</span>
      </button>
    );
  });
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: PayoutQuestion; a: PayoutAnswer; onChange: (a: PayoutAnswer) => void }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>("chips");
  const [breakOn, setBreaking] = useState(false);
  const hold = useRef<HoldFn>(null);
  // The chips as they were moved; amounts typed since then are coloured up from the number.
  const [moved, setMoved] = useState<ChipPiles>([q.stacks, ...q.winners.map(() => [])]);
  // None until the dealer says into how many to cut the pot.
  const [stacks, setStacks] = useState<ChipPiles>([]);
  const [cut, setCut] = useState<Cut>({ at: 0, n: 0 });
  const [cur, setCur] = useState(0);
  const felt: Felt = { a, piles: pilesFor(q, a, moved, stacked({ stacks })), stacks, cut };
  // Earlier states, for "undo" (every move, break, stack count; typing is undone as a whole by going back to chips).
  const [history, setHistory] = useState<Felt[]>([]);
  const show = (f: Felt) => {
    setMoved(f.piles);
    setStacks(f.stacks);
    setCut(f.cut);
    if (f.a !== a) onChange(f.a);
  };
  const change = (next: Felt | null) => {
    // Chips still in the hand when the answer went in must not change it.
    if (a.submitted || !next) return false;
    setHistory((h) => [...h, felt]);
    show(next);
    return true;
  };
  const landed = () => {
    playSound("chip");
    buzz();
  };
  const move = (from: ChipPlace, to: ChipPlace, d: number, n: number) => {
    // A stack goes to a winner whole.
    const push = isStack(from) && typeof to === "number";
    const next = push ? moveAll(q, felt, from, to) : moveOnFelt(q, felt, from, to, d, n);
    if (!next || !change(next)) return false;
    if (push) setCur(stackToPick(next, cur));
    landed();
    return true;
  };
  /** Pushes the stack picked to winner k. */
  const give = (k: number) => {
    const pile = stacks[cur] ?? [];
    if (pile.length) move(stackAt(cur), k, pile[0].denomination, 0);
  };
  const drag = useChipDrag(
    // Chips leave the pot only onto a stack: dropped on a winner, they go on the stack picked.
    (from, to, d, n) => {
      if (!move(from, from === "pot" && typeof to === "number" ? stackAt(cur) : to, d, n)) return;
      // The stack just built from the pot is the one picked.
      if (from === "pot" && isStack(to)) setCur(Number(to.slice(1)));
    },
    // A tap on the pot stacks on the stack picked; a tap on a stack's chip picks that stack.
    (from, d, n) => {
      if (isStack(from)) setCur(Number(from.slice(1)));
      else if (from === "pot" && stacks.length) move("pot", stackAt(cur), d, n);
      return null;
    },
    // The chips themselves move on the table.
    (hand) => hold.current?.(hand && { place: String(hand.from), value: hand.d, n: hand.n }, hand?.x, hand?.y),
  );
  if (a.submitted)
    return (
      <>
        <Question q={q} />
        <Beside done table={<POTable q={q} a={a} piles={felt.piles} />}>
          <Rows q={q} a={a} reveal />
          <div className="mt-2">
            <Verdict q={q} a={a} />
          </div>
        </Beside>
        <DockRoom />
      </>
    );
  const left = amountLeft(q, a);
  const submit = () => onChange({ ...a, submitted: true });
  const player = seatLabel(t, q.winners[active]);
  const inPot = worth(felt.piles[0]);
  const breakOne = (d: number) => {
    if (!change({ ...felt, piles: [breakChip(felt.piles[0], d, denominations(q)) ?? felt.piles[0], ...felt.piles.slice(1)] })) return;
    landed();
  };
  const stackRest = () => {
    if (change(moveAll(q, felt, "pot", stackAt(cur)))) landed();
  };
  // Chips in the middle belong to the cut under way; with none left, a number cuts the stack picked.
  const midCut = cutting(felt);
  const held = stacked(felt);
  const breaking = breakOn && midCut;
  // Every stack pushed and chips taken back: no cut is under way, whatever the last one was.
  const under = midCut && (held || stacks.length === cut.n) ? cut.n : undefined;
  const cutBy = (n: number) => {
    if (n === under) return;
    const next = cutInto(q, felt, cur, n);
    if (!next || !change(next)) return;
    setCur(stackToPick(next, midCut ? cur : next.cut.at));
    if (midCut) return;
    setBreaking(false);
    landed();
  };
  const undo = () => {
    const last = history[history.length - 1];
    show(last);
    setCur(stackToPick(last, cur));
    setHistory((h) => h.slice(0, -1));
  };
  // Typed amounts start from the pot: the stacks go back first.
  const toNumber = () => {
    if (history.length) change({ ...stacks.reduce((f, _, i) => moveAll(q, f, stackAt(i), "pot"), felt), stacks: [], cut: { at: 0, n: 0 } });
    setCur(0);
    setBreaking(false);
    setMode("number");
  };
  // Back to the chips as they lay before typing.
  const toChips = () => {
    if (history.length) undo();
    else show({ a: startPayout(q), piles: [q.stacks, ...q.winners.map(() => [])], stacks: [], cut: { at: 0, n: 0 } });
    setMode("chips");
  };
  const step = left === 0 && !held ? 3 : !stacks.length ? 0 : midCut ? 1 : 2;
  const hint = t(breaking ? "poBreakHint" : (["poCountHint", "poPickHint", "poStackHint", "poDone"] as const)[step]);
  return (
    <>
      <Question q={q} pad={mode === "number"} how={mode === "chips" ? hint : t("poTypeHint")} />
      <Beside
        table={
          <POTable q={q} a={a} piles={felt.piles} stacks={stacks} drag={drag} breaking={breaking} onBreak={breakOne} now={step === 1} onPush={mode === "chips" ? give : undefined} hold={hold}>
            {(areas) => mode === "chips" && step < 3 && <Stacks stacks={stacks} cur={cur} cut={midCut ? cut : undefined} onSelect={setCur} drag={drag} areas={areas} />}
          </POTable>
        }
      >
          {mode === "chips" && <CutBar label={midCut || !stacks[cur]?.length ? t("poCutPot") : fillText(t("poCutStack"), { n: String(cur + 1) })} count={under} now={step === 0} can={(n) => cutInto(q, felt, cur, n) !== null} onCut={cutBy} breaking={breaking} onBreaking={midCut ? () => setBreaking(!breaking) : undefined} onNumber={toNumber} />}
          {mode === "number" && <Rows q={q} a={a} active={active} onSelect={setActive} />}
          {mode === "chips" ? (
            <Dock>
              <PushControls
                inPot={stacks.length ? inPot : 0}
                done={left === 0 && !held}
                canUndo={history.length > 0}
                onRest={stackRest}
                onUndo={undo}
                onSubmit={submit}
              />
            </Dock>
          ) : (
            <NumPad
              value={a.values[active]}
              onChange={(v) => !a.submitted && show({ ...felt, a: typeAmount(a, active, v) })}
              compact
              label={fillText(t("poGiveTo"), { player })}
              submitLabel={left === 0 ? t("poPush") : t("poNext")}
              onSubmit={() => (left === 0 ? submit() : setActive((active + 1) % q.winners.length))}
              top={<GiveLine q={q} a={a} active={active} onChips={toChips} />}
            />
          )}
      </Beside>
      {drag.layer}
    </>
  );
}

/** The cuts as a dealer makes them: the pot, the boards, the halves, then each winner's part. */
function CutTree({ q }: { q: PayoutQuestion }) {
  const { t } = useI18n();
  const paid = q.split.sides;
  const branch = "space-y-1 border-l-2 border-felt-800/25 pl-3";
  const row = (label: ReactNode, amount: number) => (
    <span className="flex justify-between gap-3">
      <span>{label}</span>
      <b>{formatAmount(amount)}</b>
    </span>
  );
  const winners = (s: SidePayout) => s.winners.map((w, i) => <li key={w}>{row(`→ ${seatLabel(t, w)}`, s.each[i])}</li>);
  const halves = (own: SidePayout[]) =>
    own.map((s) => (
      <li key={s.half}>
        {row(halfName(t, { ...s, board: undefined }, q.sides.filter((x) => x.board === s.board).map((x) => ({ ...x, board: undefined }))), s.amount)}
        <ul className={branch}>{winners(s)}</ul>
      </li>
    ));
  // A board (or a pot) with one half only is not cut in two: straight to its winners.
  const cuts = (own: SidePayout[]) => <ul className={branch}>{q.sides.filter((x) => x.board === own[0].board).length > 1 ? halves(own) : winners(own[0])}</ul>;
  const boards = ([1, 2] as const).map((b) => paid.filter((s) => s.board === b)).filter((own) => own.length > 0);
  return (
    <section className="tabular rounded-2xl bg-felt-950/[0.05] p-3 text-[15px]" aria-label={t("poCutTree")}>
      <h3 className="mb-1.5 font-bold text-felt-800">{t("poCutTree")}</h3>
      {row(t("poPot"), q.pot)}
      {boards.length ? (
        <ul className={branch}>
          {boards.map((own) => (
            <li key={own[0].board}>
              {row(fillText(t("boardNo"), { n: String(own[0].board) }), own.reduce((x, s) => x + s.amount, 0))}
              {cuts(own)}
            </li>
          ))}
        </ul>
      ) : (
        cuts(paid)
      )}
    </section>
  );
}

/** The working: the cuts, then the chips in the pot, every odd chip and who gets it, and why. */
export function PayoutExplain({ q, a }: { q: PayoutQuestion; a: PayoutAnswer }) {
  const { t } = useI18n();
  const name = (s: number) => seatLabel(t, s);
  const slip = payoutSlip(q, a);
  const paid = q.split.sides;
  const lines: string[] = [fillText(t("poChips"), { pot: q.pot, stacks: stacksText(q.stacks) }), fillText(t("poUnitNote"), { unit: q.unit })];
  const boards = q.sides.some((s) => s.board) ? ([1, 2] as const) : ([undefined] as const);
  if (boards.length === 2) {
    const [a, b] = boards.map((bd) => paid.filter((s) => s.board === bd).reduce((x, s) => x + s.amount, 0));
    if (a !== b) lines.push(fillText(t("poBoardsOdd"), { a, b, unit: q.unit }));
  }
  for (const bd of boards) {
    const own = paid.filter((s) => s.board === bd);
    const asked = q.sides.filter((s) => s.board === bd);
    const label = bd ? t("boardNo").replace("{n}", String(bd)) : "";
    if (asked.length === 2 && own.length === 1) lines.push(bd ? fillText(t("poNoLowScoopBoard"), { board: label }) : t("poNoLowScoop"));
    const [a, b] = own.map((s) => s.amount);
    if (own.length === 2 && a !== b) {
      const line = fillText(t(splitGame(q) ? "poHalvesSplitOdd" : "poHalvesOdd"), { first: sideName(t, q, own[0]), high: a, low: b, unit: q.unit });
      lines.push(bd ? `${label} ${line}` : line);
    }
  }
  for (const s of paid) {
    const n = s.winners.length;
    const half = sideName(t, q, s);
    const units = s.amount / q.unit;
    const each = Math.floor(units / n) * q.unit;
    const left = units % n;
    if (left) lines.push(fillText(t("poSplitOdd"), { half, amount: s.amount, n: String(n), each, left: String(left), unit: q.unit }));
    if (left) {
      const order = q.orders[q.sides.indexOf(sourceOf(q, s))].map(name).join(" → ");
      lines.push(fillText(t("poOrderButton"), { order }));
      lines.push(fillText(t("poOddTo"), { players: s.oddChips.map(name).join(", ") }));
    }
  }
  return (
    <div className="space-y-3">
      {slip && (
        <MyAnswer title={t("myAnswer")}>
          <p>{slip.kind === "even" ? t("poSlip_even") : fillText(t("poSlip_oddChip"), { over: slip.over.map(name).join(", "), under: slip.under.map(name).join(", ") })}</p>
        </MyAnswer>
      )}
      <CutTree q={q} />
      <ol className="tabular list-decimal space-y-1 pl-5 text-[15px]">
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ol>
      <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("payoutTitle")}>
        <h3 className="mb-1.5 font-bold text-felt-800">{t("payoutTitle")}</h3>
        <ul className="tabular space-y-1 text-[15px]">
          {q.winners.map((w) => (
            <li key={w} className="flex justify-between gap-3">
              <span>{name(w)}</span>
              <b>{formatAmount(q.split.amounts[w])}</b>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-sm">
        {t("poRuleButton")}
        {q.sides.some((s) => s.board) && ` ${t("payoutOddBoard")}`}
        {q.sides.some((s, k) => q.sides.some((x, j) => j !== k && x.board === s.board)) && ` ${t(splitGame(q) ? "poRuleSplit" : "poRuleHalves")}`}
      </p>
      <p className="text-sm text-felt-950/70">{t("poRuleSource")}</p>
    </div>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: PayoutQuestion; a: PayoutAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Question q={q} />
      <div className="flex min-h-[min(48dvh,30rem)] flex-[1000] flex-col flat:min-h-44">
        <POTable q={q} a={a} piles={pilesFor(q, a, [])} />
      </div>
      <div className="mt-2 space-y-2">
        <Rows q={q} a={a} reveal />
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <PayoutExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const payoutUI: DrillUI<PayoutQuestion, PayoutAnswer> = {
  table3D: true,
  pointRule: "payoutPointRule",
  begin: startPayout,
  isDone: (_q, a) => a.submitted,
  points: payoutPoints,
  possible: payoutPossible,
  tag: payoutType,
  Play,
  Review,
};

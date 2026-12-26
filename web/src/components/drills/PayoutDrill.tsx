"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useRef, useState, type ReactNode } from "react";
import { Dock } from "../Dock";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { playSound } from "@/lib/sound";
import { isRed, prettyCard } from "@/poker/core/cards";
import type { SidePayout } from "@/poker/betting/payout";
import type { VariantSpec } from "@/poker/variants/spec";
import { amountLeft, breakChip, cutInto, cutting, denominations, isStack, moveAll, moveOnFelt, payoutMarks, payoutPoints, payoutPossible, pilesFor, stackAt, stacked, stackToPick, startPayout, typeAmount, worth, type ChipPiles, type ChipPlace, type ChipStack, type Cut, type Felt, type PayoutAnswer, type PayoutQuestion, type PayoutSideQ } from "@/drills/payout/payout";
import { formatAmount, NumPad } from "../NumPad";
import { BetTable, type BetTableSeat } from "../BetTable";
import { ChipColumn, chipLabel, ChipPile } from "../Chips";
import { ExplainSheet } from "../ExplainSheet";
import { Badge, Feedback } from "../Table";
import { IconChevron, IconInfo } from "../Icons";
import { fillText, seatLabel } from "../PotBreakdown";
import { halfName, halfTag } from "./halves";
import { Split, Task } from "./Task";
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

function StudCard({ code }: { code: string }) {
  return <span className={`rounded bg-ivory px-1 font-black ${isRed(code) ? "text-lose" : "text-felt-950"}`}>{prettyCard(code)}</span>;
}

/** What a seat won: HI / LO badges, and in stud the highest card of each winning five. */
function SeatWins({ q, seat }: { q: PayoutQuestion; seat: number }) {
  const { t } = useI18n();
  const wins = q.sides.filter((s) => s.winners.includes(seat));
  if (!wins.length) return null;
  return (
    <span className="mt-0.5 flex flex-wrap items-center justify-center gap-1">
      {wins.map((s, k) => (
        <span key={k} className="inline-flex items-center gap-0.5">
          {twoHalves(q) && <Badge tone={s.half === "high" ? "gold" : "sky"}>{halfTag(s, q.sides)}</Badge>}
          {!twoHalves(q) && q.kind === "button" && <Badge tone="gold">{t("winBadge")}</Badge>}
          {s.cards?.[seat] && <StudCard code={s.cards[seat]!} />}
        </span>
      ))}
    </span>
  );
}

/** "5,000×3 · 1,000×7 · 100×4". */
const stacksText = (stacks: readonly ChipStack[]) => stacks.map((s) => `${formatAmount(s.denomination)}×${s.count}`).join(" · ");

type Drag = ReturnType<typeof useChipDrag>;
/** Chips drawn in one pot stack; a higher one would cover the seats. */
const MAX_HIGH = 12;

/**
 * The pot in the middle of the felt, one stack per colour: tap a stack to put a chip on the dealer's
 * stack, hold it for more, or drag the chips. A colour the pot has run out of must be made by breaking
 * a bigger chip (`breaking`: a tap breaks one chip into the next smaller colour).
 */
function PotStacks({ q, stacks, drag, breaking, onBreak, now }: { q: PayoutQuestion; now?: boolean; stacks: readonly ChipStack[]; drag: Drag; breaking: boolean; onBreak: (d: number) => void }) {
  const { t } = useI18n();
  const colours = denominations(q);
  return (
    <span className="flex items-end justify-center gap-1">
      {colours.map((d) => {
        const count = stacks.find((s) => s.denomination === d)?.count ?? 0;
        const off = breaking ? !breakChip(stacks, d, colours) : count === 0;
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
            className={`flex min-h-14 w-11 select-none flex-col items-center justify-end rounded-xl pb-0.5 transition active:scale-95 disabled:cursor-default disabled:opacity-30 sm:w-13 ${breaking ? "cursor-pointer ring-1 ring-sky-300/50" : `cursor-grab touch-none ${now && !off ? "bg-gold-400/10 ring-1 ring-gold-400/70" : ""}`}`}
          >
            <ChipColumn d={d} count={Math.min(count, MAX_HIGH)} ghost={count === 0} size={38} />
            <span className="tabular text-[11px] font-black leading-tight text-ivory">{chipLabel(d)}</span>
          </button>
        );
      })}
    </span>
  );
}

function POTable({ q, a, stacks = q.stacks, drag, breaking = false, onBreak = () => {}, onPush, now }: { now?: boolean; q: PayoutQuestion; a: PayoutAnswer; stacks?: readonly ChipStack[]; drag?: Drag; breaking?: boolean; onBreak?: (d: number) => void; onPush?: (k: number) => void }) {
  const { t } = useI18n();
  const seats: BetTableSeat[] = Array.from({ length: q.players }, (_, seat) => {
    const k = q.winners.indexOf(seat);
    const drop = drag && k >= 0 ? String(k) : undefined;
    return {
      position: seatLabel(t, seat),
      bet: 0,
      mark: k >= 0 ? "target" : undefined,
      status: <SeatWins q={q} seat={seat} />,
      off: k < 0,
      drop,
      hot: drop !== undefined && drag?.over === drop,
    };
  });
  const noLow = q.sides.some((s) => s.half === "low" && s.winners.length === 0) && twoHalves(q);
  const left = amountLeft(q, a);
  // The chips lying in the pot: the dealer's stack is out of it.
  const inPot = worth(stacks);
  return (
    <div data-drop="pot">
      <BetTable
        seats={seats}
        button={q.button}
        onSeatClick={onPush && ((seat) => onPush(q.winners.indexOf(seat)))}
        label={t("poTableLabel")}
        dealerLabel={t("dealer")}
        center={
          <div data-pot className="flex flex-col items-center gap-0.5">
            {!drag && (
              <span className="tabular text-[15px] font-black leading-tight text-ivory">
                {t("poPot")} {formatAmount(q.pot)}
              </span>
            )}
            {drag ? <PotStacks q={q} stacks={stacks} drag={drag} breaking={breaking} onBreak={onBreak} now={now} /> : <ChipPile stacks={q.stacks} size={24} />}
            <span className={`tabular whitespace-nowrap text-[11px] font-bold ${left < 0 ? "text-lose" : "text-gold-200"}`}>
              {!drag || (inPot === q.pot && left === q.pot) ? stacksText(q.stacks) : left < 0 ? fillText(t("poOver"), { amount: -left }) : fillText(t("poLeft"), { amount: inPot })}
            </span>
            {noLow && <span className="text-[11px] font-bold leading-tight text-sky-200">{t("poNoLow")}</span>}
          </div>
        }
      />
    </div>
  );
}

/** Cut, stack, push: where the dealer is, and what to press now. `step` past the last: all done. */
function Steps({ step, hint }: { step: number; hint: string }) {
  const { t } = useI18n();
  return (
    <>
      <span className="flex items-center justify-center gap-1.5 text-[13px] font-bold">
        {([t("poStepCut"), t("poStepStack"), t("poStepPush")] as const).map((name, i) => (
          <span key={name} className="flex items-center gap-1.5">
            {i > 0 && <IconChevron className="h-3 w-3 text-white/40" />}
            <span aria-current={i === step ? "step" : undefined} className={`rounded-full px-2.5 py-0.5 ${i === step ? "bg-gold-400 text-felt-950" : "text-white/60"}`}>
              {name}
            </span>
          </span>
        ))}
      </span>
      <span className="mt-1 block">{hint}</span>
    </>
  );
}

function Question({ q, how }: { q: PayoutQuestion; how?: ReactNode }) {
  const { t } = useI18n();
  return <Task note={q.kind === "stud" ? t("poStudCardNote") : undefined} ask={fillText(t("poAsk"), { pot: q.pot })} how={how} />;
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

/**
 * One pile per winner: tap to choose who the chips go to, drop chips on it, or drag chips off it.
 * After answering, marked against the answer.
 */
/** `ready`: money in the stack to be pushed next: every winner is a place to push it, and shows what it would get. */
function Rows({ q, a, piles = pilesFor(q, a, []), active, onSelect, reveal, fresh, drag, ready }: { q: PayoutQuestion; a: PayoutAnswer; piles?: ChipPiles; active?: number; onSelect?: (k: number) => void; reveal?: boolean; fresh?: { to: ChipPlace; d: number }; drag?: Drag; ready?: number }) {
  const { t } = useI18n();
  const marks = payoutMarks(q, a);
  // A press that did not pick up chips: settled when let go, since a touch screen does not always send a click.
  const press = useRef<{ k: number; x: number; y: number } | null>(null);
  return (
    <ol className={`grid gap-1.5 ${q.winners.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {q.winners.map((w, k) => {
        const amount = a.values[k] === "" ? 0 : Number(a.values[k]);
        const pile = piles[k + 1];
        return (
          <li key={w}>
            <button
              type="button"
              data-drop={drag ? k : undefined}
              data-tray={k}
              disabled={!onSelect}
              onPointerDown={(e) => {
                const chip = (e.target as Element).closest<HTMLElement>("[data-chip]");
                if (drag && chip) drag.grab(e, k, Number(chip.dataset.chip), Number(chip.dataset.chip) * (pile.find((s) => s.denomination === Number(chip.dataset.chip))?.count ?? 0));
                else press.current = { k, x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                const p = press.current;
                press.current = null;
                if (p?.k === k && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) onSelect?.(k);
              }}
              onContextMenu={(e) => e.preventDefault()}
              aria-pressed={onSelect && active !== undefined ? active === k : undefined}
              aria-label={`${seatLabel(t, w)} ${formatAmount(amount)}`}
              // Keyboard and screen readers only: a pointer press was settled on pointerup.
              onClick={(e) => e.detail === 0 && onSelect?.(k)}
              className={`flex min-h-28 w-full select-none [@media(max-height:760px)]:min-h-20 flex-col items-center justify-between gap-1 rounded-2xl border px-1.5 py-1.5 transition disabled:cursor-default ${
                reveal ? (marks[k] ? "border-win/50 bg-win/10" : "border-lose/50 bg-lose/10") : drag?.over === String(k) ? "scale-[1.03] border-gold-200 bg-gold-400/25 ring-4 ring-gold-400/50" : active === k ? "border-gold-400 bg-gold-400/[0.09] ring-2 ring-gold-400/30" : ready ? "cursor-pointer border-dashed border-gold-400/70 bg-gold-400/[0.05]" : "border-white/15 bg-white/[0.03]"
              }`}
            >
              <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-sm font-extrabold">
                {reveal && <span className={marks[k] ? "text-win" : "text-lose"}>{marks[k] ? "✓" : "✗"}</span>}
                <span className="shrink-0 whitespace-nowrap">{seatLabel(t, w)}</span>
                <SeatWins q={q} seat={w} />
              </span>
              <span className={drag && amount ? "cursor-grab touch-none" : undefined}>
                <ChipPile stacks={pile} size={pile.length > 3 ? 21 : 26} fresh={fresh?.to === k ? fresh.d : undefined} />
              </span>
              <span className="tabular text-center leading-tight">
                <span className={`block text-base font-black ${amount ? "text-gold-200" : "text-white/30"}`}>{amount ? formatAmount(amount) : ready ? "" : "—"}</span>
                {ready !== undefined && (
                  <span aria-hidden className={`block text-xs font-bold ${ready ? "text-gold-200/80" : "invisible"}`}>
                    +{formatAmount(ready)}
                  </span>
                )}
                {reveal && !marks[k] && <span className="block text-xs font-bold text-win">{formatAmount(q.split.amounts[w])}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

type Mode = "chips" | "number";

/** Chips or keypad: how the dealer pays the winner being filled. */
function ModeTabs({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  const { t } = useI18n();
  const tab = (m: Mode) => `flex-1 rounded-lg py-1.5 text-sm font-bold transition ${mode === m ? "bg-gold-400 text-felt-950" : "text-white/70 hover:bg-white/10"}`;
  return (
    <div role="tablist" aria-label={t("poInputMode")} className="mb-2 flex gap-1 rounded-xl border border-white/10 bg-felt-950/60 p-1">
      <button type="button" role="tab" aria-selected={mode === "chips"} className={tab("chips")} onClick={() => onMode("chips")}>
        {t("poByChips")}
      </button>
      <button type="button" role="tab" aria-selected={mode === "number"} className={tab("number")} onClick={() => onMode("number")}>
        {t("poByNumber")}
      </button>
    </div>
  );
}

/** Who is being paid and what is left in the pot. */
function GiveLine({ q, a, active }: { q: PayoutQuestion; a: PayoutAnswer; active: number }) {
  const { t } = useI18n();
  const left = amountLeft(q, a);
  return (
    <p className="mb-2 flex items-center justify-between gap-2 text-sm font-bold">
      <span className="text-gold-200">{fillText(t("poGiveTo"), { player: seatLabel(t, q.winners[active]) })}</span>
      <span className={`tabular ${left < 0 ? "text-lose" : "text-white/70"}`}>{fillText(t(left < 0 ? "poOver" : "poLeft"), { amount: Math.abs(left) })}</span>
    </p>
  );
}

/** Undo, everything left to the winner picked, and done: pinned to the thumb zone. */
function PushControls({ inPot, done, canUndo, onRest, onUndo, onSubmit }: { inPot: number; done: boolean; canUndo: boolean; onRest: () => void; onUndo: () => void; onSubmit: () => void }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-4 gap-1.5">
      <button type="button" className="btn-ghost min-h-12 px-1" disabled={!canUndo} onClick={onUndo}>
        {t("poUndo")}
      </button>
      <button type="button" className="btn-ghost min-h-12 whitespace-nowrap px-1 text-[13px]" disabled={inPot <= 0} onClick={onRest}>
        {t("poAllLeft")}
      </button>
      <button type="button" className="btn-primary col-span-2 min-h-12" disabled={!done} onClick={onSubmit}>
        {t("poPush")}
      </button>
    </div>
  );
}

const trayOf = (k: number) => document.querySelector(`[data-tray="${k}"]`);
const seatEl = (seat: number) => document.querySelectorAll("[data-seat]")[seat] ?? null;
const stackEl = (i: number) => document.querySelector(`[data-stack="${i}"]`);

/**
 * Into how many stacks to cut (from two): the pot, and once it is all in stacks, the stack picked. With it,
 * the toggle for breaking big chips. `count`: the cut under way; `can`: whether that many fit.
 */
function CutBar({ q, label, count, now, can, onCut, breaking, onBreaking }: { now: boolean; q: PayoutQuestion; label: string; count?: number; can: (n: number) => boolean; onCut: (n: number) => void; breaking: boolean; onBreaking: () => void }) {
  const { t } = useI18n();
  return (
    // On phones, clear of the seats that hang over the table's lower edge.
    <div className="mb-1.5 flex items-center gap-1.5 max-md:mt-2">
      {/* As wide for the pot as for a stack: the numbers stay where they are. */}
      <span className="min-w-[4.25rem] shrink-0 whitespace-nowrap text-xs font-bold text-white/80">{label}</span>
      <div role="group" aria-label={label} className="flex flex-1 gap-1">
        {Array.from({ length: q.players - 1 }, (_, i) => i + 2).map((n) => (
          <button key={n} type="button" disabled={!can(n)} aria-pressed={count === n} onClick={() => onCut(n)} className={`tabular min-h-10 flex-1 rounded-lg border text-sm font-black transition disabled:cursor-default disabled:opacity-35 ${count === n ? "border-gold-400 bg-gold-400 text-felt-950" : now ? "border-gold-400/70 bg-gold-400/10 text-gold-200" : "border-white/15 bg-white/[0.04] text-white/80"}`}>
            <span aria-hidden className="font-bold opacity-70">÷</span>
            {n}
          </button>
        ))}
      </div>
      <button type="button" aria-pressed={breaking} onClick={onBreaking} className={`min-h-10 shrink-0 rounded-lg border px-2 text-[13px] font-bold transition ${breaking ? "border-sky-300 bg-sky-400/25 text-sky-100 ring-2 ring-sky-300/40" : "border-white/15 bg-white/[0.04] text-white/80"}`}>
        {t("poBreak")}
      </button>
    </div>
  );
}

/**
 * The dealer's stacks side by side, to be compared and evened up: tap one to stack the pot's chips on it
 * and to push it, drag chips between stacks or back to the pot. A stack's chip dropped on a winner
 * pushes the whole stack. `cut`: the stacks being made now; the others wait, dimmed.
 */
function Stacks({ stacks, cur, cut, onSelect, drag, fresh }: { stacks: ChipPiles; cur: number; cut?: Cut; onSelect: (i: number) => void; drag: Drag; fresh?: { to: ChipPlace; d: number } }) {
  const { t } = useI18n();
  const press = useRef<{ i: number; x: number; y: number } | null>(null);
  return (
    <ol className={`mb-1.5 grid gap-1.5 ${stacks.length ? "rounded-2xl bg-felt-950/45 p-1.5" : ""} ${stacks.length >= 4 ? "grid-cols-4" : stacks.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {stacks.map((pile, i) => {
        const amount = worth(pile);
        const place = stackAt(i);
        const waits = cut !== undefined && (i < cut.at || i >= cut.at + cut.n);
        return (
          <li key={i}>
            <button
              type="button"
              data-stack={i}
              data-drop={place}
              aria-pressed={cur === i}
              aria-label={fillText(t("poStackGive"), { n: String(i + 1), amount: formatAmount(amount) })}
              onPointerDown={(e) => {
                const chip = (e.target as Element).closest<HTMLElement>("[data-chip]");
                const d = Number(chip?.dataset.chip);
                if (chip) drag.grab(e, place, d, d * (pile.find((s) => s.denomination === d)?.count ?? 0));
                else press.current = { i, x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                const p = press.current;
                press.current = null;
                if (p?.i === i && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) onSelect(i);
              }}
              onClick={(e) => e.detail === 0 && onSelect(i)}
              onContextMenu={(e) => e.preventDefault()}
              className={`flex min-h-20 w-full select-none [@media(max-height:760px)]:min-h-16 flex-col items-center justify-between gap-0.5 rounded-2xl border px-1 py-1 transition ${
                drag.over === place ? "scale-[1.03] border-gold-200 bg-gold-400/25 ring-4 ring-gold-400/50" : cur === i ? "border-gold-400 bg-gold-400/[0.1] ring-2 ring-gold-400/40" : "border-dashed border-white/25 bg-white/[0.02]"
              } ${waits && cur !== i ? "opacity-60" : ""}`}
            >
              <span className="text-xs font-bold text-white/70">
                {fillText(t("poStack"), { n: String(i + 1) })}
                {waits && ` · ${t("poWaits")}`}
              </span>
              <span className={amount ? "cursor-grab touch-none" : undefined}>
                <ChipPile stacks={pile} size={pile.length > 3 || stacks.length > 3 ? 17 : 28} fresh={fresh?.to === place ? fresh.d : undefined} />
              </span>
              {!amount && cut && cur === i ? (
                <span className="text-xs font-bold text-gold-200">{t("poHere")}</span>
              ) : (
                <span className={`tabular text-sm font-black ${amount ? "text-gold-200" : "text-white/30"}`}>{amount ? formatAmount(amount) : "—"}</span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: PayoutQuestion; a: PayoutAnswer; onChange: (a: PayoutAnswer) => void }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>("chips");
  const [breaking, setBreaking] = useState(false);
  const [fresh, setFresh] = useState<{ to: ChipPlace; d: number } | undefined>();
  // The chips as they were moved; amounts typed since then are coloured up from the number.
  const [moved, setMoved] = useState<ChipPiles>([q.stacks, ...q.winners.map(() => [])]);
  // None until the dealer says into how many to cut the pot.
  const [stacks, setStacks] = useState<ChipPiles>([]);
  const [cut, setCut] = useState<Cut>({ at: 0, n: 0 });
  const [cur, setCur] = useState(0);
  const felt: Felt = { a, piles: pilesFor(q, a, moved, stacked({ stacks })), stacks, cut };
  // Earlier states, for "undo" (every move, break, stack count or typed amount).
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
  const landed = (to: ChipPlace, d: number) => {
    setFresh({ to, d });
    playSound("chip");
    buzz();
  };
  const move = (from: ChipPlace, to: ChipPlace, d: number, n: number) => {
    // A stack goes to a winner whole.
    const push = isStack(from) && typeof to === "number";
    const next = push ? moveAll(q, felt, from, to) : moveOnFelt(q, felt, from, to, d, n);
    if (!next || !change(next)) return false;
    if (push) setCur(stackToPick(next, cur));
    landed(to, d);
    return true;
  };
  /** Pushes the stack picked to winner k; `to`: where it was tapped (its pile, or its seat at the table). */
  const give = (k: number, to = trayOf(k)) => {
    const pile = stacks[cur] ?? [];
    if (!pile.length || !move(stackAt(cur), k, pile[0].denomination, 0)) return;
    drag.fly(pile[0].denomination, pile.reduce((n, s) => n + s.count, 0), stackEl(cur), to);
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
      if (isStack(from)) {
        setCur(Number(from.slice(1)));
        return null;
      }
      return from === "pot" && stacks.length && move("pot", stackAt(cur), d, n) ? stackEl(cur) : null;
    },
  );
  if (a.submitted)
    return (
      <>
        <Question q={q} />
        <POTable q={q} a={a} />
        <Rows q={q} a={a} piles={felt.piles} reveal />
        <div className="mt-2">
          <Verdict q={q} a={a} />
        </div>
      </>
    );
  const left = amountLeft(q, a);
  const submit = () => onChange({ ...a, submitted: true });
  const player = seatLabel(t, q.winners[active]);
  const inPot = worth(felt.piles[0]);
  const breakOne = (d: number) => {
    if (!change({ ...felt, piles: [breakChip(felt.piles[0], d, denominations(q)) ?? felt.piles[0], ...felt.piles.slice(1)] })) return;
    setFresh(undefined);
    playSound("chip");
    buzz();
  };
  const stackRest = () => {
    const chips = felt.piles[0];
    if (!change(moveAll(q, felt, "pot", stackAt(cur)))) return;
    playSound("chip");
    buzz();
    const pot = document.querySelector("[data-pot]");
    for (const s of chips) drag.fly(s.denomination, s.count, pot, stackEl(cur));
  };
  // Chips in the middle belong to the cut under way; with none left, a number cuts the stack picked.
  const midCut = cutting(felt);
  const held = stacked(felt);
  // Every stack pushed and chips taken back: no cut is under way, whatever the last one was.
  const under = midCut && (held || stacks.length === cut.n) ? cut.n : undefined;
  const cutBy = (n: number) => {
    if (n === under) return;
    const next = cutInto(q, felt, cur, n);
    if (!next || !change(next)) return;
    setCur(stackToPick(next, midCut ? cur : next.cut.at));
    setFresh(undefined);
    if (midCut) return;
    playSound("chip");
    buzz();
    for (const s of stacks[cur]) drag.fly(s.denomination, s.count, stackEl(cur), document.querySelector("[data-pot]"));
  };
  const step = left === 0 && !held ? 3 : !stacks.length ? 0 : midCut ? 1 : 2;
  const hint = t(breaking ? "poBreakHint" : (["poCountHint", "poPickHint", "poStackHint", "poDone"] as const)[step]);
  return (
    <>
      <Question q={q} how={mode === "chips" ? <Steps step={step} hint={hint} /> : t("poTypeHint")} />
      <Split table={<POTable q={q} a={a} stacks={felt.piles[0]} drag={drag} breaking={breaking} onBreak={breakOne} now={step === 1} onPush={mode === "chips" ? (k) => give(k, seatEl(q.winners[k])) : undefined} />} fit="max-sm:[&_section]:max-h-[max(24dvh,calc(100dvh-40rem))]">
          {mode === "chips" && (
            <>
              <CutBar q={q} label={midCut || !stacks[cur]?.length ? t("poCutPot") : fillText(t("poCutStack"), { n: String(cur + 1) })} count={under} now={step === 0} can={(n) => cutInto(q, felt, cur, n) !== null} onCut={cutBy} breaking={breaking} onBreaking={() => setBreaking((b) => !b)} />
              <Stacks stacks={stacks} cur={cur} cut={midCut ? cut : undefined} onSelect={setCur} drag={drag} fresh={fresh} />
            </>
          )}
          {mode === "chips" ? <Rows q={q} a={a} piles={felt.piles} onSelect={(k) => give(k)} fresh={fresh} drag={drag} ready={step === 2 ? worth(stacks[cur] ?? []) : 0} /> : <Rows q={q} a={a} piles={felt.piles} active={active} onSelect={setActive} fresh={fresh} />}
          {mode === "chips" ? (
            <Dock>
              <ModeTabs
                mode={mode}
                onMode={(m) => {
                  // Typed amounts start from the pot: the stacks go back first.
                  if (held) change({ ...stacks.reduce((f, _, i) => moveAll(q, f, stackAt(i), "pot"), felt), stacks: [], cut: { at: 0, n: 0 } });
                  setCur(0);
                  setBreaking(false);
                  setMode(m);
                }}
              />
              <PushControls
                inPot={stacks.length ? inPot : 0}
                done={left === 0 && !held}
                canUndo={history.length > 0}
                onRest={stackRest}
                onUndo={() => {
                  const last = history[history.length - 1];
                  show(last);
                  setCur(stackToPick(last, cur));
                  setHistory((h) => h.slice(0, -1));
                  setFresh(undefined);
                }}
                onSubmit={submit}
              />
            </Dock>
          ) : (
            <NumPad
              value={a.values[active]}
              onChange={(v) => change({ ...felt, a: typeAmount(a, active, v) })}
              compact
              label={fillText(t("poGiveTo"), { player })}
              submitLabel={left === 0 ? t("poPush") : t("poNext")}
              onSubmit={() => (left === 0 ? submit() : setActive((active + 1) % q.winners.length))}
              top={
                <>
                  <ModeTabs
                    mode={mode}
                    onMode={(m) => {
                      setMode(m);
                      setBreaking(false);
                    }}
                  />
                  <GiveLine q={q} a={a} active={active} />
                </>
              }
            />
          )}
      </Split>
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

/** The working: chips in the pot, the halves, each split and who gets the odd chips, and why. */
export function PayoutExplain({ q }: { q: PayoutQuestion }) {
  const { t } = useI18n();
  const name = (s: number) => seatLabel(t, s);
  const paid = q.split.sides;
  const lines: string[] = [fillText(t("poChips"), { pot: q.pot, stacks: stacksText(q.stacks) }), fillText(t("poUnitNote"), { unit: q.unit })];
  const boards = q.sides.some((s) => s.board) ? ([1, 2] as const) : ([undefined] as const);
  if (boards.length === 2) {
    const [a, b] = boards.map((bd) => paid.filter((s) => s.board === bd).reduce((x, s) => x + s.amount, 0));
    lines.push(fillText(t(a === b ? "poBoards" : "poBoardsOdd"), { a, b, unit: q.unit }));
  }
  for (const bd of boards) {
    const own = paid.filter((s) => s.board === bd);
    const asked = q.sides.filter((s) => s.board === bd);
    const label = bd ? t("boardNo").replace("{n}", String(bd)) : "";
    if (asked.length === 2 && own.length === 1) lines.push(bd ? fillText(t("poNoLowScoopBoard"), { board: label }) : t("poNoLowScoop"));
    if (own.length === 2) {
      const [a, b] = own.map((s) => s.amount);
      const line = fillText(t(splitGame(q) ? (a === b ? "poHalvesSplit" : "poHalvesSplitOdd") : a === b ? "poHalves" : "poHalvesOdd"), { first: sideName(t, q, own[0]), high: a, low: b, unit: q.unit });
      lines.push(bd ? `${label} ${line}` : line);
    }
  }
  for (const s of paid) {
    const n = s.winners.length;
    const half = sideName(t, q, s);
    if (n === 1) {
      lines.push(fillText(t("poAlone"), { half, amount: s.amount, player: name(s.winners[0]) }));
      continue;
    }
    const units = s.amount / q.unit;
    const each = Math.floor(units / n) * q.unit;
    const left = units % n;
    lines.push(fillText(t(left ? "poSplitOdd" : "poSplitEven"), { half, amount: s.amount, n: String(n), each, left: String(left), unit: q.unit }));
    if (left) {
      const side = sourceOf(q, s);
      const order = q.kind === "button" ? q.orders[q.sides.indexOf(side)].map(name).join(" → ") : s.winners.map((w) => `${name(w)} ${prettyCard(side.cards![w]!)}`).join(" > ");
      lines.push(fillText(t(q.kind === "button" ? "poOrderButton" : "poOrderStud"), { order }));
      lines.push(fillText(t("poOddTo"), { players: s.oddChips.map(name).join(", ") }));
    }
  }
  const lowStud = q.kind === "stud" && q.sides.some((s) => s.half === "low");
  return (
    <div className="space-y-3">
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
        {t(q.kind === "button" ? "poRuleButton" : "poRuleStud")}
        {q.sides.some((s) => s.board) && ` ${t("payoutOddBoard")}`}
        {q.sides.some((s, k) => q.sides.some((x, j) => j !== k && x.board === s.board)) && ` ${t(splitGame(q) ? "poRuleSplit" : "poRuleHalves")}`}
      </p>
      {lowStud && <p className="text-sm">{t("poRuleRazz")}</p>}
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
      <POTable q={q} a={a} />
      <div className="mt-2 space-y-2">
        <Rows q={q} a={a} reveal />
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <PayoutExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const payoutUI: DrillUI<PayoutQuestion, PayoutAnswer> = {
  pointRule: "payoutPointRule",
  begin: startPayout,
  isDone: (_q, a) => a.submitted,
  points: payoutPoints,
  possible: payoutPossible,
  Play,
  Review,
};

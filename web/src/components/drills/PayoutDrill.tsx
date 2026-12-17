"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { playSound } from "@/lib/sound";
import { isRed, prettyCard } from "@/poker/core/cards";
import type { VariantSpec } from "@/poker/variants/spec";
import { amountLeft, denominations, moveChips, movePile, payoutMarks, payoutPoints, payoutPossible, pilesFor, startPayout, typeAmount, type ChipPiles, type ChipPlace, type ChipStack, type PayoutAnswer, type PayoutQuestion, type PayoutSideQ } from "@/drills/payout/payout";
import { formatAmount, NumPad } from "../NumPad";
import { BetTable, type BetTableSeat } from "../BetTable";
import { ChipColumn, chipLabel, ChipPile } from "../Chips";
import { ExplainSheet } from "../ExplainSheet";
import { Badge, Feedback } from "../Table";
import { IconInfo } from "../Icons";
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
 * The pot in the middle of the felt, one stack per colour: tap a stack to push a chip, hold it for
 * more, or drag the chips to a winner. A colour the pot has run out of can still be taken while the
 * rest covers it (the dealer makes change), so its stack shows faintly.
 */
function PotStacks({ q, a, stacks, drag }: { q: PayoutQuestion; a: PayoutAnswer; stacks: readonly ChipStack[]; drag: Drag }) {
  const { t } = useI18n();
  const left = amountLeft(q, a);
  return (
    <span className="flex items-end justify-center gap-1">
      {denominations(q).map((d) => {
        const count = stacks.find((s) => s.denomination === d)?.count ?? 0;
        return (
          <button
            key={d}
            type="button"
            data-tap={d <= left || undefined}
            disabled={d > left}
            aria-label={fillText(t("poGive"), { chip: formatAmount(d) })}
            onPointerDown={(e) => drag.grab(e, "pot", d, left)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => drag.click(e, "pot", d)}
            className="flex min-h-14 w-11 cursor-grab touch-none select-none flex-col items-center justify-end rounded-xl pb-0.5 transition active:scale-95 disabled:cursor-default disabled:opacity-30 sm:w-13"
          >
            <ChipColumn d={d} count={Math.min(count, MAX_HIGH)} ghost={count === 0} size={38} />
            <span className="tabular text-[11px] font-black leading-tight text-ivory">{chipLabel(d)}</span>
          </button>
        );
      })}
    </span>
  );
}

function POTable({ q, a, stacks = q.stacks, drag }: { q: PayoutQuestion; a: PayoutAnswer; stacks?: readonly ChipStack[]; drag?: Drag }) {
  const { t } = useI18n();
  const seats: BetTableSeat[] = Array.from({ length: q.players }, (_, seat) => {
    const k = q.winners.indexOf(seat);
    const drop = drag && k >= 0 ? String(k) : undefined;
    return {
      position: seatLabel(t, seat),
      bet: 0,
      mark: k >= 0 ? "target" : undefined,
      status: <SeatWins q={q} seat={seat} />,
      drop,
      hot: drop !== undefined && drag?.over === drop,
    };
  });
  const noLow = q.sides.some((s) => s.half === "low" && s.winners.length === 0) && twoHalves(q);
  const left = amountLeft(q, a);
  const untouched = left === q.pot;
  return (
    <div data-drop="pot">
      <BetTable
        seats={seats}
        button={q.button}
        label={t("poTableLabel")}
        dealerLabel={t("dealer")}
        center={
          <div data-pot className="flex flex-col items-center gap-0.5">
            {!drag && (
              <span className="tabular text-[15px] font-black leading-tight text-ivory">
                {t("poPot")} {formatAmount(q.pot)}
              </span>
            )}
            {drag ? <PotStacks q={q} a={a} stacks={stacks} drag={drag} /> : <ChipPile stacks={q.stacks} size={24} />}
            <span className={`tabular whitespace-nowrap text-[11px] font-bold ${left < 0 ? "text-lose" : "text-gold-200"}`}>
              {untouched || !drag ? stacksText(q.stacks) : fillText(t(left < 0 ? "poOver" : "poLeft"), { amount: Math.abs(left) })}
            </span>
            {noLow && <span className="text-[11px] font-bold leading-tight text-sky-200">{t("poNoLow")}</span>}
          </div>
        }
      />
    </div>
  );
}

function Question({ q, how }: { q: PayoutQuestion; how?: string }) {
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
function Rows({ q, a, piles = pilesFor(q, a, []), active, onSelect, reveal, fresh, drag }: { q: PayoutQuestion; a: PayoutAnswer; piles?: ChipPiles; active?: number; onSelect?: (k: number) => void; reveal?: boolean; fresh?: { k: number; d: number }; drag?: Drag }) {
  const { t } = useI18n();
  const marks = payoutMarks(q, a);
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
                if (drag && chip) drag.grab(e, k, Number(chip.dataset.chip), amount);
              }}
              onContextMenu={(e) => e.preventDefault()}
              aria-pressed={onSelect ? active === k : undefined}
              aria-label={`${seatLabel(t, w)} ${formatAmount(amount)}`}
              onClick={() => onSelect?.(k)}
              className={`flex min-h-28 w-full select-none flex-col items-center justify-between gap-1 rounded-2xl border px-1.5 py-1.5 transition disabled:cursor-default ${
                reveal ? (marks[k] ? "border-win/50 bg-win/10" : "border-lose/50 bg-lose/10") : drag?.over === String(k) ? "scale-[1.03] border-gold-200 bg-gold-400/25 ring-4 ring-gold-400/50" : active === k ? "border-gold-400 bg-gold-400/[0.09] ring-2 ring-gold-400/30" : "border-white/15 bg-white/[0.03]"
              }`}
            >
              <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-sm font-extrabold">
                {reveal && <span className={marks[k] ? "text-win" : "text-lose"}>{marks[k] ? "✓" : "✗"}</span>}
                <span className="shrink-0 whitespace-nowrap">{seatLabel(t, w)}</span>
                <SeatWins q={q} seat={w} />
              </span>
              <span className={drag && amount ? "cursor-grab touch-none" : undefined}>
                <ChipPile stacks={pile} size={pile.length > 3 ? 21 : 26} fresh={fresh?.k === k ? fresh.d : undefined} />
              </span>
              <span className="tabular text-center leading-tight">
                <span className={`block text-base font-black ${amount ? "text-gold-200" : "text-white/30"}`}>{amount ? formatAmount(amount) : "—"}</span>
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

const PAD = "sticky bottom-0 z-30 -mx-3 mt-3 border-t border-white/[0.08] bg-felt-950/85 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl sm:mx-0 sm:rounded-2xl sm:border";

/** Undo, everything left to the winner picked, and done: pinned to the thumb zone. */
function PushControls({ left, canUndo, onRest, onUndo, onSubmit }: { left: number; canUndo: boolean; onRest: () => void; onUndo: () => void; onSubmit: () => void }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-4 gap-1.5">
      <button type="button" className="btn-ghost min-h-12 px-1" disabled={!canUndo} onClick={onUndo}>
        {t("poUndo")}
      </button>
      <button type="button" className="btn-ghost min-h-12 whitespace-nowrap px-1 text-[13px]" disabled={left <= 0} onClick={onRest}>
        {t("poAllLeft")}
      </button>
      <button type="button" className="btn-primary col-span-2 min-h-12" disabled={left !== 0} onClick={onSubmit}>
        {t("poPush")}
      </button>
    </div>
  );
}

const trayOf = (k: number) => document.querySelector(`[data-tray="${k}"]`);

function Play({ q, a, onChange }: { spec: VariantSpec; q: PayoutQuestion; a: PayoutAnswer; onChange: (a: PayoutAnswer) => void }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>("chips");
  const [fresh, setFresh] = useState<{ k: number; d: number } | undefined>();
  // The chips as they were moved; amounts typed since then are coloured up from the number.
  const [moved, setMoved] = useState<ChipPiles>([q.stacks, ...q.winners.map(() => [])]);
  const piles = pilesFor(q, a, moved);
  // Earlier answers and their chips, for "undo" (every move of chips).
  const [history, setHistory] = useState<{ a: PayoutAnswer; piles: ChipPiles }[]>([]);
  const change = (next: PayoutAnswer, chips: ChipPiles = piles) => {
    // Chips still in the hand when the answer went in must not change it.
    if (a.submitted || next === a) return false;
    setHistory((h) => [...h, { a, piles }]);
    setMoved(chips);
    onChange(next);
    return true;
  };
  const move = (from: ChipPlace, to: ChipPlace, d: number, n: number) => {
    if (!change(moveChips(q, a, from, to, d * n), movePile(piles, from, to, d, n))) return false;
    setFresh(to === "pot" ? undefined : { k: to, d });
    playSound("chip");
    buzz();
    return true;
  };
  const drag = useChipDrag(
    (from, to, d, n) => {
      if (move(from, to, d, n) && to !== "pot") setActive(to);
    },
    (from, d, n) => {
      if (from === "pot") return move("pot", active, d, n) ? trayOf(active) : null;
      setActive(from);
      return null;
    },
  );
  if (a.submitted)
    return (
      <>
        <Question q={q} />
        <POTable q={q} a={a} />
        <Rows q={q} a={a} piles={piles} reveal />
        <div className="mt-2">
          <Verdict q={q} a={a} />
        </div>
      </>
    );
  const left = amountLeft(q, a);
  const submit = () => onChange({ ...a, submitted: true });
  const player = seatLabel(t, q.winners[active]);
  const pushRest = () => {
    const chips = piles[0];
    if (!change(moveChips(q, a, "pot", active, left), chips.reduce((p, s) => movePile(p, "pot", active, s.denomination, s.count), piles))) return;
    playSound("chip");
    buzz();
    const pot = document.querySelector("[data-pot]");
    for (const s of chips) drag.fly(s.denomination, s.count, pot, trayOf(active));
  };
  return (
    <>
      <Question q={q} how={left === 0 ? t("poDone") : fillText(t("poPickHint"), { player })} />
      <Split table={<POTable q={q} a={a} stacks={piles[0]} drag={drag} />} fit="max-sm:[&_section]:max-h-[max(28dvh,calc(100dvh-29.5rem))]">
          <Rows q={q} a={a} piles={piles} active={active} onSelect={setActive} fresh={fresh} drag={drag} />
          {mode === "chips" ? (
            <div className={PAD}>
              <ModeTabs mode={mode} onMode={setMode} />
              <PushControls
                left={left}
                canUndo={history.length > 0}
                onRest={pushRest}
                onUndo={() => {
                  const last = history[history.length - 1];
                  onChange(last.a);
                  setMoved(last.piles);
                  setHistory((h) => h.slice(0, -1));
                  setFresh(undefined);
                }}
                onSubmit={submit}
              />
            </div>
          ) : (
            <NumPad
              value={a.values[active]}
              onChange={(v) => change(typeAmount(a, active, v))}
              compact
              label={fillText(t("poGiveTo"), { player })}
              submitLabel={left === 0 ? t("poPush") : t("poNext")}
              onSubmit={() => (left === 0 ? submit() : setActive((active + 1) % q.winners.length))}
              top={
                <>
                  <ModeTabs mode={mode} onMode={setMode} />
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

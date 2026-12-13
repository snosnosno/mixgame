"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { isRed, prettyCard } from "@/poker/core/cards";
import type { VariantSpec } from "@/poker/variants/spec";
import { amountLeft, chipsFor, denominations, payoutMarks, payoutPoints, payoutPossible, pushChip, pushRest, startPayout, typeAmount, type ChipStack, type PayoutAnswer, type PayoutQuestion, type PayoutSideQ } from "@/drills/payout/payout";
import type { ChipDenomination } from "@/poker/core/chips";
import { formatAmount, NumPad } from "../NumPad";
import { BetTable, CHIP_COLORS, type BetTableSeat } from "../BetTable";
import { ExplainSheet } from "../ExplainSheet";
import { Badge, Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { fillText, seatLabel } from "../PotBreakdown";
import { halfName, halfTag } from "./halves";
import type { DrillUI } from "./types";

type T = (key: MessageKey) => string;

const twoHalves = (q: PayoutQuestion) => q.sides.length === 2;
/** Badeucey / badacey: a low half and a badugi half. */
const splitGame = (q: PayoutQuestion) => q.sides.some((s) => s.half === "badugi");
/** "하이"/"로우" in a hi-lo game, "2-7"/"A-5"/"바두기" in a split draw game; a one-sided game just has "팟". */
const sideName = (t: T, q: PayoutQuestion, half: PayoutSideQ["half"]) => (twoHalves(q) ? halfName(t, q.sides.find((s) => s.half === half)!, q.sides) : t("poPot"));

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
      {wins.map((s) => (
        <span key={s.half} className="inline-flex items-center gap-0.5">
          {twoHalves(q) && <Badge tone={s.half === "high" ? "gold" : "sky"}>{halfTag(s, q.sides)}</Badge>}
          {!twoHalves(q) && q.kind === "button" && <Badge tone="gold">{t("winBadge")}</Badge>}
          {s.cards?.[seat] && <StudCard code={s.cards[seat]!} />}
        </span>
      ))}
    </span>
  );
}

/**
 * A pile of mixed chips: one column per ten chips of a colour, largest colour first (how a dealer cuts
 * a pot), so it can be counted at a glance. The `fresh` colour's top chip pops in (the chip just pushed).
 */
function ChipPile({ stacks, size = 16, fresh }: { stacks: readonly ChipStack[]; size?: number; fresh?: number }) {
  const h = Math.round(size * 0.3);
  const columns = stacks.flatMap((s) => Array.from({ length: Math.ceil(s.count / 10) }, (_, k) => ({ d: s.denomination, n: Math.min(10, s.count - k * 10), last: (k + 1) * 10 >= s.count })));
  return (
    <span className="flex min-h-[1px] flex-wrap items-end justify-center gap-[3px]" aria-hidden>
      {columns.map((c, k) => (
        <span key={k} className="relative" style={{ width: size, height: h + 9 * 3 + 2 }}>
          {Array.from({ length: c.n }, (_, i) => (
            <span
              key={i}
              className={`absolute left-0 rounded-[50%] border border-dashed border-white/80 shadow-[0_1px_0_rgb(0_0_0/0.45)] ${c.last && i === c.n - 1 && fresh === c.d ? "animate-pop" : ""}`}
              style={{ width: size, height: h, bottom: i * 3, backgroundColor: CHIP_COLORS[c.d as ChipDenomination] ?? CHIP_COLORS[100] }}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

/** "5,000×3 · 1,000×7 · 100×4". */
const stacksText = (stacks: readonly ChipStack[]) => stacks.map((s) => `${formatAmount(s.denomination)}×${s.count}`).join(" · ");

/** A chip disc with its value, for the chip buttons and the legend. */
function ChipDisc({ d, className = "h-7 w-7 text-[9px]" }: { d: number; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full border-2 border-dashed border-white/85 font-black text-white shadow-[0_1px_0_rgb(0_0_0/0.5)] ${className}`} style={{ backgroundColor: CHIP_COLORS[d as ChipDenomination] ?? CHIP_COLORS[100] }} aria-hidden>
      {d >= 1000 ? `${d / 1000}K` : d}
    </span>
  );
}

function POTable({ q, a }: { q: PayoutQuestion; a?: PayoutAnswer }) {
  const { t } = useI18n();
  const seats: BetTableSeat[] = Array.from({ length: q.players }, (_, seat) => ({
    position: seatLabel(t, seat),
    bet: 0,
    mark: q.winners.includes(seat) ? "target" : undefined,
    status: <SeatWins q={q} seat={seat} />,
  }));
  const noLow = twoHalves(q) && q.sides[1].winners.length === 0;
  const left = a ? amountLeft(q, a) : 0;
  const untouched = a !== undefined && left === q.pot;
  // The pot as dealt until the first chip moves; after that, what is left, coloured up.
  const pile = untouched ? q.stacks : chipsFor(left, denominations(q)).stacks;
  // Shorter on phones so the winners' piles show above the chip buttons.
  return (
    <div className="max-sm:[&>section]:max-h-[32dvh]">
      <BetTable
        seats={seats}
        button={q.button}
        label={t("poTableLabel")}
        dealerLabel={t("dealer")}
        center={
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/70">{t("poPot")}</span>
            <span className="tabular text-lg font-black text-ivory">{formatAmount(q.pot)}</span>
            <ChipPile stacks={pile} size={15} />
            <span className="tabular text-[10px] font-bold text-gold-200">{untouched ? stacksText(q.stacks) : a ? fillText(t(left < 0 ? "poOver" : "poLeft"), { amount: Math.abs(left) }) : fillText(t("poChipUnit"), { unit: q.unit })}</span>
            {noLow && <span className="text-[10px] font-bold text-sky-200">{t("poNoLow")}</span>}
          </div>
        }
      />
    </div>
  );
}

function Question({ q }: { q: PayoutQuestion }) {
  const { t } = useI18n();
  return (
    <>
      <p className="mb-1 text-center text-[17px] font-bold text-gold-200">{fillText(t("poAsk"), { pot: q.pot })}</p>
      <p className="mb-1 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-white/60">
        <span>{fillText(t("poChipUnit"), { unit: q.unit })}</span>
        {q.kind === "stud" && <span>· {t("poStudCardNote")}</span>}
      </p>
    </>
  );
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

/** One pile per winner: tap to choose who the chips go to; after answering, marked against the answer. */
function Rows({ q, a, active, onSelect, reveal, fresh }: { q: PayoutQuestion; a: PayoutAnswer; active?: number; onSelect?: (k: number) => void; reveal?: boolean; fresh?: { k: number; d: number } }) {
  const { t } = useI18n();
  const marks = payoutMarks(q, a);
  return (
    <ol className={`grid gap-1.5 ${q.winners.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {q.winners.map((w, k) => {
        const amount = a.values[k] === "" ? 0 : Number(a.values[k]);
        const pile = chipsFor(amount, denominations(q));
        return (
          <li key={w}>
            <button
              type="button"
              disabled={!onSelect}
              aria-pressed={onSelect ? active === k : undefined}
              aria-label={`${seatLabel(t, w)} ${formatAmount(amount)}`}
              onClick={() => onSelect?.(k)}
              className={`flex min-h-24 w-full flex-col items-center justify-between gap-1 rounded-2xl border px-1.5 py-1.5 transition disabled:cursor-default ${
                reveal ? (marks[k] ? "border-win/50 bg-win/10" : "border-lose/50 bg-lose/10") : active === k ? "border-gold-400 bg-gold-400/[0.09] ring-2 ring-gold-400/30" : "border-white/10 bg-white/[0.03]"
              }`}
            >
              <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-sm font-extrabold">
                {reveal && <span className={marks[k] ? "text-win" : "text-lose"}>{marks[k] ? "✓" : "✗"}</span>}
                <span className="shrink-0 whitespace-nowrap">{seatLabel(t, w)}</span>
                <SeatWins q={q} seat={w} />
              </span>
              <ChipPile stacks={pile.stacks} size={18} fresh={fresh?.k === k ? fresh.d : undefined} />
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

/** Chip buttons (one per colour in the pot), pinned to the thumb zone on phones like the keypad. */
function ChipControls({ q, a, canUndo, onChip, onRest, onUndo, onSubmit }: { q: PayoutQuestion; a: PayoutAnswer; canUndo: boolean; onChip: (d: number) => void; onRest: () => void; onUndo: () => void; onSubmit: () => void }) {
  const { t } = useI18n();
  const left = amountLeft(q, a);
  const ds = [...denominations(q)].reverse();
  const key = "min-h-12 rounded-xl border border-white/10 bg-white/[0.06] font-black transition active:scale-95 disabled:opacity-35 [@media(max-height:760px)]:min-h-11";
  return (
    <>
      <div className={`grid gap-1.5 ${ds.length === 4 ? "grid-cols-4" : ds.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {ds.map((d) => (
          <button key={d} type="button" className={`${key} tabular flex items-center justify-center gap-1.5 px-1 text-[15px]`} disabled={d > left} onClick={() => onChip(d)} aria-label={fillText(t("poGive"), { chip: formatAmount(d) })}>
            <ChipDisc d={d} />
            <span className="max-[380px]:hidden">+{formatAmount(d)}</span>
          </button>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-4 gap-1.5">
        <button type="button" className={`${key} text-[15px]`} disabled={!canUndo} onClick={onUndo}>
          {t("poUndo")}
        </button>
        <button type="button" className={`${key} text-[15px]`} disabled={left <= 0} onClick={onRest}>
          {t("poAllLeft")}
        </button>
        <button type="button" className={`${key} btn-primary col-span-2 text-[15px]`} disabled={left !== 0} onClick={onSubmit}>
          {t("poPush")}
        </button>
      </div>
    </>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: PayoutQuestion; a: PayoutAnswer; onChange: (a: PayoutAnswer) => void }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>("chips");
  const [fresh, setFresh] = useState<{ k: number; d: number } | undefined>();
  // Earlier answers, for "undo" (chip pushes and "all the rest").
  const [history, setHistory] = useState<PayoutAnswer[]>([]);
  if (a.submitted)
    return (
      <>
        <POTable q={q} a={a} />
        <Question q={q} />
        <Rows q={q} a={a} reveal />
        <div className="mt-2">
          <Verdict q={q} a={a} />
        </div>
      </>
    );
  const move = (next: PayoutAnswer, d?: number) => {
    if (next === a) return;
    setHistory((h) => [...h, a]);
    setFresh(d ? { k: active, d } : undefined);
    onChange(next);
  };
  const left = amountLeft(q, a);
  const submit = () => onChange({ ...a, submitted: true });
  const pad = "sticky bottom-0 z-30 -mx-3 mt-3 border-t border-white/[0.08] bg-felt-950/85 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl sm:mx-0 sm:rounded-2xl sm:border";
  return (
    // Wide screens: the table on the left, the winners and the controls on the right (both stay in view).
    <div className="md:grid md:grid-cols-2 md:items-start md:gap-5">
      <div className="md:sticky md:top-16">
        <POTable q={q} a={a} />
      </div>
      <div className="max-md:contents">
        <Question q={q} />
        <p className="mb-2 text-center text-xs text-white/60">{t("poPickHint")}</p>
        <Rows q={q} a={a} active={active} onSelect={setActive} fresh={fresh} />
        {mode === "chips" ? (
          <div className={pad}>
            <ModeTabs mode={mode} onMode={setMode} />
            <GiveLine q={q} a={a} active={active} />
            <ChipControls
              q={q}
              a={a}
              canUndo={history.length > 0}
              onChip={(d) => move(pushChip(q, a, active, d), d)}
              onRest={() => move(pushRest(q, a, active))}
              onUndo={() => {
                onChange(history[history.length - 1]);
                setHistory((h) => h.slice(0, -1));
                setFresh(undefined);
              }}
              onSubmit={submit}
            />
          </div>
        ) : (
          <NumPad
            value={a.values[active]}
            onChange={(v) => move(typeAmount(a, active, v))}
            compact
            label={fillText(t("poGiveTo"), { player: seatLabel(t, q.winners[active]) })}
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
      </div>
    </div>
  );
}

/** The working: chips in the pot, the halves, each split and who gets the odd chips, and why. */
export function PayoutExplain({ q }: { q: PayoutQuestion }) {
  const { t } = useI18n();
  const name = (s: number) => seatLabel(t, s);
  const paid = q.split.sides;
  const lines: string[] = [fillText(t("poChips"), { pot: q.pot, stacks: stacksText(q.stacks) }), fillText(t("poUnitNote"), { unit: q.unit })];
  if (twoHalves(q) && paid.length === 1) lines.push(t("poNoLowScoop"));
  if (paid.length === 2) {
    const [a, b] = paid.map((s) => s.amount);
    lines.push(fillText(t(splitGame(q) ? (a === b ? "poHalvesSplit" : "poHalvesSplitOdd") : a === b ? "poHalves" : "poHalvesOdd"), { first: sideName(t, q, paid[0].half), high: a, low: b, unit: q.unit }));
  }
  for (const s of paid) {
    const n = s.winners.length;
    const half = sideName(t, q, s.half);
    if (n === 1) {
      lines.push(fillText(t("poAlone"), { half, amount: s.amount, player: name(s.winners[0]) }));
      continue;
    }
    const units = s.amount / q.unit;
    const each = Math.floor(units / n) * q.unit;
    const left = units % n;
    lines.push(fillText(t(left ? "poSplitOdd" : "poSplitEven"), { half, amount: s.amount, n: String(n), each, left: String(left), unit: q.unit }));
    if (left) {
      const side = q.sides.find((x) => x.half === s.half)!;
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
        {twoHalves(q) && ` ${t(splitGame(q) ? "poRuleSplit" : "poRuleHalves")}`}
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
      <POTable q={q} a={a} />
      <Question q={q} />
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
  description: "payoutDrillDescription",
  pointRule: "payoutPointRule",
  begin: startPayout,
  isDone: (_q, a) => a.submitted,
  points: payoutPoints,
  possible: payoutPossible,
  Play,
  Review,
};

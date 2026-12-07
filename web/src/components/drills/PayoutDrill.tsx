"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { isRed, prettyCard } from "@/poker/core/cards";
import type { VariantSpec } from "@/poker/variants/spec";
import { chipsLeft, chipsOf, payoutMarks, payoutPoints, payoutPossible, potChips, pushChips, startPayout, type PayoutAnswer, type PayoutQuestion, type PayoutSideQ } from "@/drills/payout/payout";
import type { ChipDenomination } from "@/poker/core/chips";
import { formatAmount } from "../NumPad";
import { BetTable, CHIP_COLORS, type BetTableSeat } from "../BetTable";
import { ExplainSheet } from "../ExplainSheet";
import { Badge, Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { fillText, seatLabel } from "../PotBreakdown";
import type { DrillUI } from "./types";

type T = (key: MessageKey) => string;

const twoHalves = (q: PayoutQuestion) => q.sides.length === 2;
/** "하이"/"로우" in a hi-lo game; a one-sided game just has "팟". */
const sideName = (t: T, q: PayoutQuestion, half: PayoutSideQ["half"]) => (twoHalves(q) ? t(half === "high" ? "halfHigh" : "halfLow") : t("poPot"));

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
          {twoHalves(q) && <Badge tone={s.half === "high" ? "gold" : "sky"}>{s.half === "high" ? "HI" : "LO"}</Badge>}
          {!twoHalves(q) && q.kind === "button" && <Badge tone="gold">{t("winBadge")}</Badge>}
          {s.cards?.[seat] && <StudCard code={s.cards[seat]!} />}
        </span>
      ))}
    </span>
  );
}

/**
 * Chips of one colour in stacks of ten (how a dealer cuts a pot), so a pile can be counted at a glance.
 * `fresh` chips (the last ones moved) pop in.
 */
function ChipPile({ chips, unit, size = 16, fresh = 0 }: { chips: number; unit: number; size?: number; fresh?: number }) {
  const color = CHIP_COLORS[unit as ChipDenomination] ?? CHIP_COLORS[100];
  const stacks = Array.from({ length: Math.ceil(chips / 10) }, (_, k) => Math.min(10, chips - k * 10));
  const h = Math.round(size * 0.3);
  return (
    <span className="flex min-h-[1px] flex-wrap items-end justify-center gap-[3px]" aria-hidden>
      {stacks.map((n, k) => (
        <span key={k} className="relative" style={{ width: size, height: h + 9 * 3 + 2 }}>
          {Array.from({ length: n }, (_, c) => {
            const idx = k * 10 + c;
            return (
              <span
                key={c}
                className={`absolute left-0 rounded-[50%] border border-dashed border-white/80 shadow-[0_1px_0_rgb(0_0_0/0.45)] ${idx >= chips - fresh ? "animate-pop" : ""}`}
                style={{ width: size, height: h, bottom: c * 3, backgroundColor: color }}
              />
            );
          })}
        </span>
      ))}
    </span>
  );
}

function POTable({ q, left }: { q: PayoutQuestion; left?: number }) {
  const { t } = useI18n();
  const seats: BetTableSeat[] = Array.from({ length: q.players }, (_, seat) => ({
    position: seatLabel(t, seat),
    bet: 0,
    mark: q.winners.includes(seat) ? "target" : undefined,
    status: <SeatWins q={q} seat={seat} />,
  }));
  const noLow = twoHalves(q) && q.sides[1].winners.length === 0;
  const chips = left ?? potChips(q);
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
            <ChipPile chips={chips} unit={q.unit} size={13} />
            <span className="tabular text-[10px] font-bold text-gold-200">
              {fillText(t("poChipUnit"), { unit: q.unit })} · {fillText(t(left === undefined ? "poChipCount" : "poChipsLeftShort"), { n: String(chips) })}
            </span>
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
      <p className="mb-1 text-center text-[17px] font-bold text-gold-200">{fillText(t("poAsk"), { pot: q.pot, chips: String(potChips(q)) })}</p>
      {q.kind === "stud" && <p className="mb-1 text-center text-xs text-white/55">{t("poStudCardNote")}</p>}
    </>
  );
}

function Verdict({ q, a }: { q: PayoutQuestion; a: PayoutAnswer }) {
  const { t } = useI18n();
  const ok = payoutPoints(q, a) === payoutPossible(q);
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {q.winners.map((w) => `${seatLabel(t, w)} ${fillText(t("poChipCount"), { n: String(q.split.amounts[w] / q.unit) })} (${formatAmount(q.split.amounts[w])})`).join(" · ")}
    </Feedback>
  );
}

/** One pile per winner: tap to choose who the chips go to; after answering, marked against the answer. */
function Rows({ q, a, active, onSelect, reveal, fresh }: { q: PayoutQuestion; a: PayoutAnswer; active?: number; onSelect?: (k: number) => void; reveal?: boolean; fresh?: { k: number; n: number } }) {
  const { t } = useI18n();
  const marks = payoutMarks(q, a);
  return (
    <ol className={`grid gap-1.5 ${q.winners.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {q.winners.map((w, k) => {
        const chips = chipsOf(q, a.values[k]);
        return (
          <li key={w}>
            <button
              type="button"
              disabled={!onSelect}
              aria-pressed={onSelect ? active === k : undefined}
              aria-label={`${seatLabel(t, w)} ${fillText(t("poChipCount"), { n: String(chips) })}`}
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
              <ChipPile chips={chips} unit={q.unit} fresh={fresh?.k === k ? fresh.n : 0} />
              <span className="tabular text-center leading-tight">
                <span className={`block text-base font-black ${chips ? "text-gold-200" : "text-white/30"}`}>{fillText(t("poChipCount"), { n: String(chips) })}</span>
                <span className="block text-[11px] font-bold text-white/55">{chips ? formatAmount(chips * q.unit) : "—"}</span>
                {reveal && !marks[k] && (
                  <span className="block text-xs font-bold text-win">
                    {fillText(t("poChipCount"), { n: String(q.split.amounts[w] / q.unit) })} · {formatAmount(q.split.amounts[w])}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Chip buttons, pinned to the thumb zone on phones like the keypad. */
function ChipControls({ q, a, active, onPush, onSubmit }: { q: PayoutQuestion; a: PayoutAnswer; active: number; onPush: (delta: number) => void; onSubmit: () => void }) {
  const { t } = useI18n();
  const left = chipsLeft(q, a);
  const have = chipsOf(q, a.values[active]);
  const key = "min-h-12 rounded-xl border border-white/10 bg-white/[0.06] text-lg font-black transition active:scale-95 disabled:opacity-35 [@media(max-height:760px)]:min-h-11";
  return (
    <div className="sticky bottom-0 z-30 -mx-3 mt-3 border-t border-white/[0.08] bg-felt-950/85 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl sm:mx-0 sm:rounded-2xl sm:border">
      <p className="mb-2 flex items-center justify-between text-sm font-bold">
        <span className="text-gold-200">{fillText(t("poGiveTo"), { player: seatLabel(t, q.winners[active]) })}</span>
        <span className="tabular text-white/70">{fillText(t("poChipsLeft"), { n: String(left) })}</span>
      </p>
      <div className="grid grid-cols-4 gap-1.5">
        <button type="button" className={key} disabled={have === 0} onClick={() => onPush(-1)} aria-label={t("poMinusOne")}>
          −1
        </button>
        <button type="button" className={key} disabled={left === 0} onClick={() => onPush(1)} aria-label={fillText(t("poPlus"), { n: "1" })}>
          +1
        </button>
        <button type="button" className={key} disabled={left === 0} onClick={() => onPush(5)} aria-label={fillText(t("poPlus"), { n: "5" })}>
          +5
        </button>
        <button type="button" className={key} disabled={left === 0} onClick={() => onPush(10)} aria-label={fillText(t("poPlus"), { n: "10" })}>
          +10
        </button>
        <button type="button" className={`${key} col-span-2 text-[15px]`} disabled={left === 0} onClick={() => onPush(left)}>
          {t("poAllLeft")}
        </button>
        <button type="button" className={`${key} btn-primary col-span-2 text-[15px]`} disabled={left !== 0} onClick={onSubmit}>
          {t("poPush")}
        </button>
      </div>
    </div>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: PayoutQuestion; a: PayoutAnswer; onChange: (a: PayoutAnswer) => void }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [fresh, setFresh] = useState<{ k: number; n: number } | undefined>();
  if (a.submitted)
    return (
      <>
        <POTable q={q} left={0} />
        <Question q={q} />
        <Rows q={q} a={a} reveal />
        <div className="mt-2">
          <Verdict q={q} a={a} />
        </div>
      </>
    );
  const push = (delta: number) => {
    const next = pushChips(q, a, active, delta);
    setFresh({ k: active, n: Math.max(0, chipsOf(q, next.values[active]) - chipsOf(q, a.values[active])) });
    onChange(next);
  };
  return (
    // Wide screens: the table on the left, the winners and chip buttons on the right (both stay in view).
    <div className="md:grid md:grid-cols-2 md:items-start md:gap-5">
      <div className="md:sticky md:top-16">
        <POTable q={q} left={chipsLeft(q, a)} />
      </div>
      <div className="max-md:contents">
        <Question q={q} />
        <p className="mb-2 text-center text-xs text-white/60">{t("poPickHint")}</p>
        <Rows q={q} a={a} active={active} onSelect={setActive} fresh={fresh} />
        <ChipControls q={q} a={a} active={active} onPush={push} onSubmit={() => onChange({ ...a, submitted: true })} />
      </div>
    </div>
  );
}

/** The working: chips in the pot, the halves, each split and who gets the odd chips, and why. */
export function PayoutExplain({ q }: { q: PayoutQuestion }) {
  const { t } = useI18n();
  const name = (s: number) => seatLabel(t, s);
  const chips = q.pot / q.unit;
  const paid = q.split.sides;
  const lines: string[] = [fillText(t("poChips"), { pot: q.pot, unit: q.unit, chips: String(chips) })];
  if (twoHalves(q) && paid.length === 1) lines.push(t("poNoLowScoop"));
  if (paid.length === 2) {
    const [a, b] = paid.map((s) => s.amount / q.unit);
    lines.push(
      fillText(t(a === b ? "poHalves" : "poHalvesOdd"), {
        high: String(a),
        low: String(b),
      }),
    );
  }
  for (const s of paid) {
    const n = s.winners.length;
    const half = sideName(t, q, s.half);
    const sChips = s.amount / q.unit;
    if (n === 1) {
      lines.push(
        fillText(t("poAlone"), {
          half,
          chips: String(sChips),
          player: name(s.winners[0]),
        }),
      );
      continue;
    }
    const each = Math.floor(sChips / n);
    const left = sChips - each * n;
    lines.push(
      fillText(t(left ? "poSplitOdd" : "poSplitEven"), {
        half,
        chips: String(sChips),
        n: String(n),
        each: String(each),
        left: String(left),
      }),
    );
    if (left) {
      const side = q.sides.find((x) => x.half === s.half)!;
      const order = q.kind === "button" ? q.orders[q.sides.indexOf(side)].map(name).join(" → ") : s.winners.map((w) => `${name(w)} ${prettyCard(side.cards![w]!)}`).join(" > ");
      lines.push(
        fillText(t(q.kind === "button" ? "poOrderButton" : "poOrderStud"), {
          order,
        }),
      );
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
        {twoHalves(q) && ` ${t("poRuleHalves")}`}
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
      <POTable q={q} left={0} />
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

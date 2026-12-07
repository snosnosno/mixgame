"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { isRed, prettyCard } from "@/poker/core/cards";
import type { VariantSpec } from "@/poker/variants/spec";
import { payoutMarks, payoutPoints, payoutPossible, startPayout, type PayoutAnswer, type PayoutQuestion, type PayoutSideQ } from "@/drills/payout/payout";
import { formatAmount, NumPad } from "../NumPad";
import { BetTable, type BetTableSeat } from "../BetTable";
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

function POTable({ q }: { q: PayoutQuestion }) {
  const { t } = useI18n();
  const seats: BetTableSeat[] = Array.from({ length: q.players }, (_, seat) => ({
    position: seatLabel(t, seat),
    bet: 0,
    mark: q.winners.includes(seat) ? "target" : undefined,
    status: <SeatWins q={q} seat={seat} />,
  }));
  const noLow = twoHalves(q) && q.sides[1].winners.length === 0;
  // Shorter on phones so the answer rows show above the keypad.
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
            <span className="tabular text-xl font-black text-ivory">{formatAmount(q.pot)}</span>
            <span className="tabular text-[10px] font-bold text-gold-200">{fillText(t("poUnit"), { unit: q.unit })}</span>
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
      {q.kind === "stud" && <p className="mb-1 text-center text-xs text-white/55">{t("poStudCardNote")}</p>}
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

/** One row per winner: tap to enter its amount on the keypad; after answering, marked against the answer. */
function Rows({ q, a, active, onSelect, reveal }: { q: PayoutQuestion; a: PayoutAnswer; active?: number; onSelect?: (k: number) => void; reveal?: boolean }) {
  const { t } = useI18n();
  const marks = payoutMarks(q, a);
  const sum = a.values.reduce((s, v) => s + (Number(v) || 0), 0);
  return (
    <div className="space-y-1.5">
      <ol className={`grid gap-1.5 ${q.winners.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {q.winners.map((w, k) => (
          <li key={w} data-po-row={k} className="scroll-mb-76">
            <button
              type="button"
              disabled={!onSelect}
              aria-pressed={active === k}
              onClick={() => onSelect?.(k)}
              className={`flex min-h-11 w-full items-center justify-between gap-1 rounded-2xl border px-2 text-left transition disabled:cursor-default ${
                reveal ? (marks[k] ? "border-win/50 bg-win/10" : "border-lose/50 bg-lose/10") : active === k ? "border-gold-400/70 bg-gold-400/[0.07]" : "border-white/10 bg-white/[0.03]"
              }`}
            >
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-extrabold">
                {reveal && <span className={marks[k] ? "text-win" : "text-lose"}>{marks[k] ? "✓" : "✗"}</span>}
                <span className="shrink-0 whitespace-nowrap">{seatLabel(t, w)}</span>
                <SeatWins q={q} seat={w} />
              </span>
              <span className="tabular text-right">
                <span className={`text-base font-black ${a.values[k] ? "text-gold-200" : "text-white/30"}`}>{a.values[k] ? formatAmount(Number(a.values[k])) : "—"}</span>
                {reveal && !marks[k] && <span className="block text-xs font-bold text-win">{formatAmount(q.split.amounts[w])}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="tabular text-right text-xs text-white/55">
        {fillText(t("poTotal"), { total: sum })} / {formatAmount(q.pot)}
      </p>
    </div>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: PayoutQuestion; a: PayoutAnswer; onChange: (a: PayoutAnswer) => void }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const shown = useRef(active);
  // Keep the winner being paid above the sticky keypad on phones (not on the first render).
  useEffect(() => {
    if (shown.current === active) return;
    shown.current = active;
    document.querySelector(`[data-po-row="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (a.submitted)
    return (
      <>
        <POTable q={q} />
        <Question q={q} />
        <Rows q={q} a={a} reveal />
        <div className="mt-2">
          <Verdict q={q} a={a} />
        </div>
      </>
    );
  const setValue = (v: string) => onChange({ ...a, values: a.values.map((x, i) => (i === active ? v : x)) });
  const next = () => {
    // Move on to the next winner without an amount; submit once every winner has one.
    const empty = a.values.findIndex((v, i) => v === "" && i !== active);
    if (empty >= 0) setActive(empty);
    else onChange({ ...a, submitted: true });
  };
  return (
    // Wide screens: the table on the left, the winners and keypad on the right (both stay in view).
    <div className="md:grid md:grid-cols-2 md:items-start md:gap-5">
      <div className="md:sticky md:top-16">
        <POTable q={q} />
      </div>
      {/* Phones: no box of its own, so the pad can stay pinned while the page scrolls. */}
      <div className="max-md:contents">
        {/* The question and the winners being paid ride in the pinned pad: the keypad never hides them. */}
        <NumPad
          value={a.values[active]}
          onChange={setValue}
          label={fillText(t("poAmountLabel"), { player: seatLabel(t, q.winners[active]) })}
          onSubmit={next}
          hideDisplay
          top={
            <div className="mb-2">
              <Question q={q} />
              <Rows q={q} a={a} active={active} onSelect={setActive} />
            </div>
          }
        />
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
      <POTable q={q} />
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

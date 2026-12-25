"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { filledRows, matchRows, seatsWithChips, sidePotPoints, sidePotPossible, startSidePot, type SidePotAnswer, type SidePotQuestion, type SPRole, type SPRow } from "@/drills/sidePot/sidePot";
import { formatAmount, NumPad } from "../NumPad";
import { BetTable, type BetTableSeat } from "../BetTable";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconClose, IconInfo, IconPlus } from "../Icons";
import { fillText, PotBreakdown, potName, seatLabel } from "../PotBreakdown";
import { Split, Task } from "./Task";
import type { DrillUI } from "./types";

type T = (key: MessageKey) => string;

const ROLE: Record<SPRole, MessageKey> = {
  allIn: "spRoleAllIn",
  bet: "spRoleBet",
  call: "spRoleCall",
  fold: "spRoleFold",
};
const ROLE_TONE: Record<SPRole, string> = {
  allIn: "text-orange-300",
  bet: "text-lose",
  call: "text-win",
  fold: "text-white/50",
};
/** More pots than any scene needs (4 all-ins → 5 pots), with room for one mistake. */
const MAX_ROWS = 6;

/**
 * S8 chip stacks: every seat's chips for the hand in front of it, all-ins in orange. While building a
 * pot (`rows`, `active`): its players are lit, seats with nothing left for it stand back, and tapping
 * a seat puts it in or out.
 */
function SPTable({ q, button, rows, active = 0, onToggle }: { q: SidePotQuestion; button?: number; rows?: SPRow[]; active?: number; onToggle?: (seat: number) => void }) {
  const { t } = useI18n();
  const total = q.seats.reduce((s, x) => s + x.amount, 0);
  const inPot = rows && seatsWithChips(q, rows, active);
  const seats: BetTableSeat[] = q.seats.map((s, seat) => ({
    position: seatLabel(t, seat),
    bet: s.amount,
    allIn: s.role === "allIn",
    folded: s.role === "fold",
    picked: rows?.[active].eligible.includes(seat),
    dimBet: inPot && !inPot[seat],
    status: <span className={ROLE_TONE[s.role]}>{t(ROLE[s.role])}</span>,
  }));
  return (
      <BetTable
        button={button}
        seats={seats}
        onSeatClick={onToggle}
        label={t("spTableLabel")}
        dealerLabel={t("dealer")}
        center={
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/70">{t("spTableLabel")}</span>
            <span className="tabular text-base font-black text-ivory">{fillText(t("spTotal"), { total })}</span>
          </div>
        }
      />
  );
}

/** The pots so far on one line: tap one to edit it (its amount on the keypad, its players on the table). */
function PotTabs({ rows, cur, onSelect, onAdd, onRemove }: { rows: SPRow[]; cur: number; onSelect: (k: number) => void; onAdd: () => void; onRemove: (k: number) => void }) {
  const { t } = useI18n();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.children[cur]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [cur, rows.length]);
  return (
    <div className="flex shrink-0 gap-1.5">
      <div ref={list} role="group" aria-label={t("spMyPots")} className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
        {rows.map((row, k) => {
          const name = potName(t, k);
          const amount = row.amount ? formatAmount(Number(row.amount)) : "—";
          const on = k === cur;
          return (
            <div key={k} className={`flex flex-1 items-stretch rounded-xl border transition ${on && rows.length > 1 ? "min-w-[7.75rem]" : "min-w-[5.25rem]"} ${on ? "border-gold-400/70 bg-gold-400/[0.12]" : "border-white/10 bg-white/[0.03]"}`}>
              <button
                type="button"
                aria-pressed={on}
                aria-label={`${name} ${amount} · ${t("spEligible")} ${row.eligible.map((s) => seatLabel(t, s)).join(", ") || t("spNone")}`}
                onClick={() => onSelect(k)}
                className="min-h-12 min-w-0 flex-1 px-2 py-1 text-left leading-tight"
              >
                <span className="block truncate text-[11px] font-bold text-white/75">
                  {name}
                  {row.eligible.length > 0 && <span className="tabular ml-1 text-gold-200/90 max-sm:hidden">({row.eligible.map((s) => s + 1).join("·")})</span>}
                </span>
                <span className={`tabular block text-base font-black ${row.amount ? "text-gold-200" : "text-white/40"}`}>{amount}</span>
              </button>
              {on && rows.length > 1 && (
                <button type="button" onClick={() => onRemove(k)} aria-label={fillText(t("spRemovePot"), { pot: name })} className="inline-flex w-11 shrink-0 items-center justify-center text-white/60 hover:text-lose">
                  <IconClose className="h-4 w-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {rows.length < MAX_ROWS && (
        <button type="button" onClick={onAdd} aria-label={t("spAddPot")} className="btn-ghost min-h-12 shrink-0 px-3">
          <IconPlus className="h-4 w-4" /> <span className={rows.length > 1 ? "max-sm:hidden" : undefined}>{t("spAddPot")}</span>
        </button>
      )}
    </div>
  );
}

function Verdict({ q, a }: { q: SidePotQuestion; a: SidePotAnswer }) {
  const { t } = useI18n();
  const points = sidePotPoints(q, a);
  const total = sidePotPossible(q);
  const ok = points === total;
  const right = matchRows(q, { ...a, rows: filledRows(a) }).filter((k) => k !== null).length;
  const extra = Math.max(0, filledRows(a).length - total);
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {fillText(t("spPotsRight"), {
        right: String(right),
        total: String(total),
      })}
      {extra > 0 && <> · {fillText(t("spExtraPots"), { n: String(extra) })}</>}
    </Feedback>
  );
}

/** The table on a phone: what is left above the pinned keypad. */
const FIT = "max-sm:[&_section]:max-h-[max(min(29dvh,calc(100dvh-29rem)),calc(100dvh-37.5rem))]";

/**
 * Building the pots, then the pots marked. `button`: the seat with the dealer button, where the hand has
 * one; `fit`: the table's height on a phone, when more than the question sits above it.
 */
export function PotBuilder({ q, a, onChange, button, fit = FIT }: { q: SidePotQuestion; a: SidePotAnswer; onChange: (a: SidePotAnswer) => void; button?: number; fit?: string }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const rows = a.rows;
  const setRow = (k: number, row: SPRow) => onChange({ ...a, rows: rows.map((r, i) => (i === k ? row : r)) });
  const toggle = (k: number, seat: number) => {
    const e = rows[k].eligible;
    setRow(k, {
      ...rows[k],
      eligible: e.includes(seat) ? e.filter((s) => s !== seat) : [...e, seat].sort((x, y) => x - y),
    });
  };
  const add = () => {
    // A new side pot starts with the players of the pot below it (side pots only lose players).
    onChange({
      ...a,
      rows: [...rows, { amount: "", eligible: [...rows[rows.length - 1].eligible] }],
    });
    setActive(rows.length);
  };
  const remove = (k: number) => {
    onChange({ ...a, rows: rows.filter((_, i) => i !== k) });
    setActive((x) => Math.max(0, x >= k ? x - 1 : x));
  };
  const cur = Math.min(active, rows.length - 1);
  if (a.submitted)
    return (
      <>
        <Task ask={t("spAsk")} />
        <SPTable q={q} button={button} />
        <div className="mt-2 space-y-2">
          <Verdict q={q} a={a} />
          <Compare q={q} a={a} />
        </div>
      </>
    );
  // "Submit" checks the pots once each has an amount; before that it moves to the first empty one.
  const submit = () => {
    const empty = rows.findIndex((r, i) => r.amount === "" && i !== cur);
    if (empty >= 0) setActive(empty);
    else onChange({ ...a, submitted: true });
  };
  return (
    <>
      <Task still ask={t("spAsk")} how={t("spHint")} />
      <Split
        fit={fit}
        table={<SPTable q={q} button={button} rows={rows} active={cur} onToggle={(s) => toggle(cur, s)} />}
      >
        <PotTabs rows={rows} cur={cur} onSelect={setActive} onAdd={add} onRemove={remove} />
        <NumPad
          value={rows[cur].amount}
          onChange={(v) => setRow(cur, { ...rows[cur], amount: v })}
          label={fillText(t("spAmountLabel"), { pot: potName(t, cur) })}
          onSubmit={submit}
          submitLabel={t("spCheck")}
          hideDisplay
          compact
        />
      </Split>
    </>
  );
}

/** Your pots against the right ones, each marked. */
export function Compare({ q, a }: { q: SidePotQuestion; a: SidePotAnswer }) {
  const { t } = useI18n();
  const mine = filledRows(a);
  const marks = matchRows(q, { ...a, rows: mine });
  const name = (s: number) => seatLabel(t as T, s);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <section className="panel p-3" aria-label={t("spMyPots")}>
        <h3 className="eyebrow mb-1.5">{t("spMyPots")}</h3>
        <ol className="tabular space-y-1 text-sm">
          {mine.length === 0 && <li className="text-white/50">{t("spNone")}</li>}
          {mine.map((r, k) => (
            <li key={k} className={marks[k] !== null ? "text-win" : "text-lose"}>
              {marks[k] !== null ? "✓" : "✗"} {potName(t, k)} · <b>{r.amount ? formatAmount(Number(r.amount)) : "—"}</b> · {r.eligible.length ? r.eligible.map(name).join(", ") : t("spNone")}
            </li>
          ))}
        </ol>
      </section>
      <section className="panel p-3" aria-label={t("spRightPots")}>
        <h3 className="eyebrow mb-1.5">{t("spRightPots")}</h3>
        <ol className="tabular space-y-1 text-sm text-white/85">
          {q.result.pots.map((p, k) => (
            <li key={k}>
              {potName(t, k)} · <b>{formatAmount(p.amount)}</b> · {p.eligible.map(name).join(", ")}
            </li>
          ))}
          {q.result.returned && (
            <li className="text-gold-200">
              {fillText(t("spReturnedShort"), {
                amount: q.result.returned.amount,
              })}{" "}
              → {name(q.result.returned.seat)}
            </li>
          )}
        </ol>
      </section>
    </div>
  );
}

export function SidePotExplain({ q }: { q: SidePotQuestion }) {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      <p className="text-sm">{t("spHow")}</p>
      <PotBreakdown result={q.result} name={(s) => seatLabel(t, s)} folded={(s) => q.seats[s].role === "fold"} />
      <p className="text-sm text-felt-950/70">{t("spRuleSource")}</p>
    </div>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: SidePotQuestion; a: SidePotAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Task ask={t("spAsk")} />
      <SPTable q={q} />
      <div className="mt-2 space-y-2">
        <Verdict q={q} a={a} />
        <Compare q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <SidePotExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const sidePotUI: DrillUI<SidePotQuestion, SidePotAnswer> = {
  pointRule: "sidePotPointRule",
  begin: startSidePot,
  isDone: (_q, a) => a.submitted,
  points: sidePotPoints,
  possible: sidePotPossible,
  Play: PotBuilder,
  Review,
};

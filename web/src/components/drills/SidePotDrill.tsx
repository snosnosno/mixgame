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
import { Task } from "./Task";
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
function SPTable({ q, rows, active = 0, onToggle }: { q: SidePotQuestion; rows?: SPRow[]; active?: number; onToggle?: (seat: number) => void }) {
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
  // Shorter on phones so the answer rows show above the keypad.
  return (
    <div className="max-sm:[&>section]:max-h-[33dvh]">
      <BetTable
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
    </div>
  );
}

function SeatToggles({ q, row, onToggle, disabled }: { q: SidePotQuestion; row: SPRow; onToggle?: (seat: number) => void; disabled?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("spEligible")}>
      {q.seats.map((_, seat) => {
        const on = row.eligible.includes(seat);
        return (
          <button
            key={seat}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onToggle?.(seat)}
            className={`tabular min-h-11 min-w-12 rounded-lg border px-2 text-sm font-bold transition ${
              on ? "border-gold-400 bg-gold-400 text-felt-950" : "border-white/15 bg-white/[0.04] text-white/70 hover:bg-white/10"
            } disabled:cursor-default`}
          >
            {seatLabel(t, seat)}
          </button>
        );
      })}
    </div>
  );
}

/** S8 PotRow: a pot's name and amount (tap to edit it on the keypad) and who can win it. */
function PotRow({
  q,
  index,
  row,
  active,
  onSelect,
  onToggle,
  onRemove,
}: {
  q: SidePotQuestion;
  index: number;
  row: SPRow;
  active: boolean;
  onSelect: () => void;
  onToggle: (seat: number) => void;
  onRemove?: () => void;
}) {
  const { t } = useI18n();
  const name = potName(t, index);
  return (
    <li className={`scroll-mt-20 scroll-mb-76 rounded-2xl border p-2.5 transition ${active ? "border-gold-400/70 bg-gold-400/[0.07]" : "border-white/10 bg-white/[0.03]"}`}>
      <div className="mb-2 flex items-center gap-2">
        <button type="button" onClick={onSelect} aria-pressed={active} className="flex min-h-11 flex-1 items-center justify-between gap-2 rounded-xl px-2 text-left">
          <span className="font-extrabold">{name}</span>
          <span className={`tabular text-lg font-black ${row.amount ? "text-gold-200" : "text-white/30"}`}>{row.amount ? formatAmount(Number(row.amount)) : "—"}</span>
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={fillText(t("spRemovePot"), { pot: name })}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/50 hover:bg-lose/15 hover:text-lose"
          >
            <IconClose className="h-4 w-4" />
          </button>
        )}
      </div>
      <SeatToggles q={q} row={row} onToggle={onToggle} />
    </li>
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

function Play({ q, a, onChange }: { spec: VariantSpec; q: SidePotQuestion; a: SidePotAnswer; onChange: (a: SidePotAnswer) => void }) {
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
  const listRef = useRef<HTMLOListElement>(null);
  const shown = useRef(cur);
  // Keep the row being edited above the sticky keypad (phones), e.g. right after "add pot".
  // Not on the first render: the first row already fits, and the timer should stay in view.
  useEffect(() => {
    if (shown.current === cur) return;
    shown.current = cur;
    listRef.current?.children[cur]?.scrollIntoView({ block: "nearest" });
  }, [cur]);
  if (a.submitted)
    return (
      <>
        <Task ask={t("spAsk")} />
        <SPTable q={q} />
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
      {/* Wide screens: the table on the left, the pot builder and keypad on the right (both stay in view). */}
      <div className="max-md:flex max-md:flex-1 max-md:flex-col md:grid md:grid-cols-2 md:items-start md:gap-5 flat:grid! flat:grid-cols-2 flat:items-start flat:gap-3">
        <div className="md:sticky md:top-40 flat:sticky flat:top-13 flat:[&_section]:max-h-[calc(100dvh-9rem)]!">
          <SPTable q={q} rows={rows} active={cur} onToggle={(s) => toggle(cur, s)} />
        </div>
        <div className="max-md:contents flat:block!">
          <ol ref={listRef} className="space-y-2">
            {rows.map((row, k) => (
              <PotRow key={k} q={q} index={k} row={row} active={k === cur} onSelect={() => setActive(k)} onToggle={(s) => toggle(k, s)} onRemove={rows.length > 1 ? () => remove(k) : undefined} />
            ))}
          </ol>
          {rows.length < MAX_ROWS && (
            <button type="button" className="btn-ghost mx-auto mt-2 flex min-h-11" onClick={add}>
              <IconPlus className="h-4 w-4" /> {t("spAddPot")}
            </button>
          )}
          <NumPad
            value={rows[cur].amount}
            onChange={(v) => setRow(cur, { ...rows[cur], amount: v })}
            label={fillText(t("spAmountLabel"), { pot: potName(t, cur) })}
            onSubmit={submit}
            submitLabel={t("spCheck")}
            // The pot rows above grow as pots are added: a pinned pad would cover them.
            pinned={false}
            hideDisplay
            compact
          />
        </div>
      </div>
    </>
  );
}

/** Your pots against the right ones, each marked. */
function Compare({ q, a }: { q: SidePotQuestion; a: SidePotAnswer }) {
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
  Play,
  Review,
};

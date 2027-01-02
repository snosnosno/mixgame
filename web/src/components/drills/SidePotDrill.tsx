"use client";

import { sidePotType } from "@/drills/questionTypes";
import { sidePotSlips } from "@/drills/amountSlip";
import { MyAnswer } from "./SlipNote";
import { useAutoExplain } from "@/lib/drillPause";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { filledRows, matchRows, seatsWithChips, sidePotPoints, sidePotPossible, startSidePot, type SidePotAnswer, type SidePotQuestion, type SPRole, type SPRow } from "@/drills/sidePot/sidePot";
import { formatAmount, NumPad } from "../NumPad";
import { sidePotCards } from "@/dealing/quiz/drillCards";
import { DockRoom } from "../Dock";
import { Beside } from "../quiz/Beside";
import { QuizTable, type QuizSeat } from "../quiz/QuizTable";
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
 * Every seat's chips for the hand in front of it, all-ins in orange. While building a
 * pot (`rows`, `active`): its players are lit, the chips of seats with nothing left for it stand back, and tapping
 * a seat puts it in or out.
 */
function SPTable({ q, rows, active = 0, onToggle }: { q: SidePotQuestion; rows?: SPRow[]; active?: number; onToggle?: (seat: number) => void }) {
  const { t } = useI18n();
  const total = q.seats.reduce((s, x) => s + x.amount, 0);
  const inPot = rows && seatsWithChips(q, rows, active);
  const dim = q.seats.flatMap((_, seat) => (inPot && !inPot[seat] ? [seat] : [])).join();
  const cards = useMemo(() => sidePotCards(q, dim ? dim.split(",").map(Number) : []), [q, dim]);
  const seats: QuizSeat[] = q.seats.map((s, seat) => {
    const picked = rows?.[active].eligible.includes(seat);
    return { state: picked ? "picked" : "idle", picked, caption: <span className={ROLE_TONE[s.role]}>{t(ROLE[s.role])}</span> };
  });
  return (
    <section aria-label={t("spTableLabel")} className="flex flex-1 flex-col">
      <QuizTable cards={cards} seats={seats} lifted={NONE} lit={null} titles={[]} note={<span className="tabular">{fillText(t("spTotal"), { total })}</span>} asking={false} onSeat={onToggle} className="flex-1" />
    </section>
  );
}
const NONE: readonly number[] = [];

/** The pots so far on one line: tap one to edit it (its amount on the keypad, its players on the table). */
function PotTabs({ rows, cur, onSelect, onAdd, onRemove }: { rows: SPRow[]; cur: number; onSelect: (k: number) => void; onAdd: () => void; onRemove: (k: number) => void }) {
  const { t } = useI18n();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.children[cur]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [cur, rows.length]);
  return (
    <div className="mt-1.5 flex shrink-0 gap-1.5">
      <div ref={list} role="group" aria-label={t("spMyPots")} className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
        {rows.map((row, k) => {
          const name = potName(t, k);
          const amount = row.amount ? formatAmount(Number(row.amount)) : "—";
          const on = k === cur;
          return (
            <div key={k} className={`flex flex-1 items-stretch rounded-xl border transition ${on && rows.length > 1 ? "min-w-[7.75rem]" : "min-w-[5.25rem]"} ${on ? "border-gold-400/70 bg-gold-400/[0.12]" : "border-transparent bg-white/[0.07]"}`}>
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
  if (a.submitted)
    return (
      <>
        <Task ask={t("spAsk")} />
        <Beside done table={<SPTable q={q} />}>
          <div className="mt-2 space-y-2">
            <Verdict q={q} a={a} />
            <Compare q={q} a={a} />
          </div>
        </Beside>
        <DockRoom />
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
      <Task still pad ask={t("spAsk")} how={t("spHint")} />
      <Beside table={<SPTable q={q} rows={rows} active={cur} onToggle={(s) => toggle(cur, s)} />}>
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
      </Beside>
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
    <div className="grid grid-cols-2 gap-2 max-sm:[&_ol]:text-[13px]">
      <section className="panel p-2.5" aria-label={t("spMyPots")}>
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
      <section className="panel p-2.5" aria-label={t("spRightPots")}>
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

export function SidePotExplain({ q, a }: { q: SidePotQuestion; a: SidePotAnswer }) {
  const { t } = useI18n();
  const name = (s: number) => seatLabel(t, s);
  const rows = filledRows(a);
  return (
    <div className="space-y-3">
      {sidePotSlips(q, a).map((slips, k) =>
        slips.length === 0 ? null : (
          <MyAnswer key={k} title={`${t("myAnswer")} · ${potName(t, k)} ${rows[k].amount ? formatAmount(Number(rows[k].amount)) : ""}`}>
            {slips.map((s) => (
              <p key={s.kind}>{fillText(t(`spSlip_${s.kind}`), { ...("seats" in s && { players: s.seats.map(name).join(", ") }), ...("amount" in s && { amount: s.amount }) })}</p>
            ))}
          </MyAnswer>
        ),
      )}
      <p className="text-sm">{t("spHow")}</p>
      <PotBreakdown result={q.result} name={name} folded={(s) => q.seats[s].role === "fold"} />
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
      <div className="flex min-h-[min(48dvh,30rem)] flex-[1000] flex-col flat:min-h-44">
        <SPTable q={q} />
      </div>
      <div className="mt-2 space-y-2">
        <Verdict q={q} a={a} />
        <Compare q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <SidePotExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const sidePotUI: DrillUI<SidePotQuestion, SidePotAnswer> = {
  table3D: true,
  pointRule: "sidePotPointRule",
  begin: startSidePot,
  isDone: (_q, a) => a.submitted,
  points: sidePotPoints,
  possible: sidePotPossible,
  tag: sidePotType,
  Play,
  Review,
};

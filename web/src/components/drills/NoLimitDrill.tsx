"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { isAnswered, isCorrect, noLimitPoints, shortAllIns, startNoLimit, type NLAnswer, type NLQuestion, type NLStep } from "@/drills/noLimit/noLimit";
import { seatPositions, tableView } from "@/drills/noLimit/table";
import { formatAmount, NumPad } from "../NumPad";
import { BetTable, type BetTableSeat } from "../BetTable";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import type { DrillUI } from "./types";

type T = (key: MessageKey) => string;
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(typeof vars[k] === "number" ? formatAmount(vars[k] as number) : vars[k]));

/** Seats are named by position (SB, BB, UTG … BTN), as a dealer calls them. */
function useSeatName() {
  return (q: NLQuestion, seat: number) => seatPositions(q.players)[seat];
}

/** Time between actions when the betting is replayed on the table. */
const REPLAY_MS = 700;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function actionText(t: T, s: NLStep) {
  switch (s.kind) {
    case "fold":
      return t("nlFold");
    case "check":
      return t("nlCheck");
    case "call":
      return t("nlCall");
    case "bet":
      return fill(t("nlBet"), { to: s.to! });
    case "raise":
      return fill(t("nlRaise"), { to: s.to! });
    case "allIn":
      return fill(t("nlAllIn"), { to: s.to! });
  }
}

/** The betting in order, one line per action; raises show whether they were full or short. */
function ActionLog({ q }: { q: NLQuestion }) {
  const { t } = useI18n();
  const name = useSeatName();
  return (
    <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("nlActionOrder")}>
      <h3 className="mb-1.5 font-bold text-felt-800">{t("nlActionOrder")}</h3>
      <ol className="space-y-1">
        {q.actions.map((s, i) => {
          return (
            <li key={i} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="text-felt-950/70">
                <span className="tabular mr-1.5 text-xs text-felt-950/45">{i + 1}</span>
                {name(q, s.seat)}
              </span>
              <span className="tabular text-right font-semibold">
                {actionText(t, s)}
                {s.effect && s.effect !== "call" && (
                  <span className={`ml-2 rounded-md px-1.5 py-px text-[11px] font-bold ${s.effect === "full" ? "bg-felt-700/15 text-felt-700" : "bg-lose/15 text-lose"}`}>
                    {s.effect === "full" ? t("nlFullRaise") : t("nlShortRaise")} +{formatAmount(s.increase)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The betting on a dealer's-view table: chips in front of each seat, replayed one action at a time. */
function NLTable({ q, shown, reveal }: { q: NLQuestion; shown: number; reveal: boolean }) {
  const { t } = useI18n();
  const v = tableView(q, shown);
  const done = shown >= q.actions.length;
  const seats: BetTableSeat[] = v.seats.map((s, i) => {
    const last = s.actions[s.actions.length - 1];
    const badge =
      reveal && last?.effect && last.effect !== "call" ? (
        <span className={`block ${last.effect === "full" ? "text-win" : "text-orange-300"}`}>{last.effect === "full" ? t("nlFullShort") : t("nlShortShort")}</span>
      ) : null;
    return {
      position: s.position,
      bet: s.bet,
      folded: s.folded,
      allIn: s.allIn,
      mark: i === q.target && done ? "target" : i === v.toAct && !done ? "turn" : undefined,
      status: last ? (
        <span className={last.kind === "fold" ? "text-white/50" : last.kind === "allIn" ? "text-orange-300" : last.kind === "call" || last.kind === "check" ? "text-win" : "text-lose"}>
          {actionText(t, last)}
          {badge}
        </span>
      ) : i === q.target && done ? (
        <span className="text-gold-300">?</span>
      ) : null,
    };
  });
  return (
    <BetTable
      seats={seats}
      button={v.button}
      label={t("nlActions")}
      dealerLabel={t("dealer")}
      center={
        <div className="flex flex-col items-center gap-0.5">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/45">{t(q.street === "preflop" ? "preflop" : "postflop")}</span>
          <span className="tabular text-sm font-extrabold text-gold-200">
            {formatAmount(q.blinds.small)}/{formatAmount(q.blinds.big)}
          </span>
        </div>
      }
    />
  );
}

function Question({ q }: { q: NLQuestion }) {
  const { t } = useI18n();
  const name = useSeatName();
  return (
    <p className="mb-1 text-center text-[17px] font-bold text-gold-200">
      {fill(t(q.kind === "minRaise" ? "nlAskMinRaise" : "nlAskReopen"), { player: name(q, q.target) })}
    </p>
  );
}

/** Why the answer is what it is, as short sentences (the sheet and the feedback strip share these). */
export function NoLimitExplain({ q }: { q: NLQuestion }) {
  const { t } = useI18n();
  const name = useSeatName();
  const shorts = shortAllIns(q);
  const lines: string[] = [];
  if (q.kind === "minRaise") {
    lines.push(fill(t("nlWhyMin"), { bet: q.currentBet, full: q.lastFull, min: q.minRaiseTo }));
    if (q.currentBet === 0) lines.push(fill(t("nlWhyMinBet"), { bb: q.blinds.big }));
  } else {
    lines.push(fill(t(q.canRaise ? "nlWhyReopenYes" : "nlWhyReopenNo"), { player: name(q, q.target), faced: q.faced, full: q.lastFull }));
    if (q.canRaise) lines.push(fill(t("nlWhyMin"), { bet: q.currentBet, full: q.lastFull, min: q.minRaiseTo }));
  }
  if (shorts.length > 0) lines.push(t("nlWhyShort"));
  return (
    <div className="space-y-3">
      <ActionLog q={q} />
      <ul className="space-y-2">
        {lines.map((l) => (
          <li key={l} className="flex gap-2">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-felt-700" />
            {l}
          </li>
        ))}
      </ul>
      <p className="text-sm text-felt-950/70">{t("nlRuleSource")}</p>
    </div>
  );
}

function Verdict({ q, a }: { q: NLQuestion; a: NLAnswer }) {
  const { t } = useI18n();
  const ok = isCorrect(q, a);
  const right = q.kind === "minRaise" ? formatAmount(q.minRaiseTo) : t(q.canRaise ? "nlYesRaise" : "nlNoRaise");
  const mine = typeof a.value === "number" ? formatAmount(a.value) : a.value === null ? "-" : t(a.value ? "nlYesRaise" : "nlNoRaise");
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {t("answer")}: <b>{right}</b>
      {!ok && (
        <>
          {" "}
          · {t("myAnswer")}: {mine}
        </>
      )}
    </Feedback>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: NLQuestion; a: NLAnswer; onChange: (a: NLAnswer) => void }) {
  const { t } = useI18n();
  const [entry, setEntry] = useState("");
  const all = q.actions.length;
  const [shown, setShown] = useState(() => (reducedMotion() ? all : 0));
  const done = isAnswered(a);
  const replaying = shown < all && !done;
  useEffect(() => {
    if (!replaying) return;
    const id = setTimeout(() => setShown((k) => k + 1), REPLAY_MS);
    return () => clearTimeout(id);
  }, [replaying, shown]);
  return (
    <>
      <NLTable q={q} shown={done ? all : shown} reveal={done} />
      <div className="mb-1 flex h-7 items-center justify-center">
        {replaying && (
          <button type="button" className="text-sm font-bold text-white/60 underline underline-offset-4 hover:text-white" onClick={() => setShown(all)}>
            {t("nlSkipReplay")}
          </button>
        )}
      </div>
      <Question q={q} />
      {done ? (
        <div className="mt-2">
          <Verdict q={q} a={a} />
        </div>
      ) : q.kind === "minRaise" ? (
        <NumPad value={entry} onChange={setEntry} label={t("nlMinRaiseLabel")} onSubmit={() => onChange({ value: Number(entry) })} />
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" className="btn-primary min-h-14 text-base" onClick={() => onChange({ value: true })}>
            {t("nlYesRaise")}
          </button>
          <button type="button" className="btn-ghost min-h-14 text-base" onClick={() => onChange({ value: false })}>
            {t("nlNoRaise")}
          </button>
        </div>
      )}
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: NLQuestion; a: NLAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <NLTable q={q} shown={q.actions.length} reveal />
      <Question q={q} />
      <div className="mt-2 space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <NoLimitExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const noLimitUI: DrillUI<NLQuestion, NLAnswer> = {
  description: "noLimitDrillDescription",
  pointRule: "onePointEach",
  begin: startNoLimit,
  isDone: (_q, a) => isAnswered(a),
  points: noLimitPoints,
  possible: () => 1,
  Play,
  Review,
};

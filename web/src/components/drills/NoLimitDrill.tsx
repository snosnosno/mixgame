"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { formatAmount } from "@/poker/betting/potLimit";
import {
  answerNoLimit,
  explainNoLimit,
  isDone,
  points,
  possiblePoints,
  startAttempt,
  type NlAction,
  type NoLimitAttempt,
  type NoLimitQuestion,
} from "@/drills/noLimit/noLimit";
import { NumPad } from "../NumPad";
import { ExplainSheet } from "../ExplainSheet";
import { IconInfo } from "../Icons";
import type { DrillUI } from "./types";

/** "{p} raises" → filled from the values. */
const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? `{${k}}`));
const money = (n: number) => formatAmount(n);

function useSeat() {
  const { t } = useI18n();
  return (seat: number) => `${t("player")} ${seat + 1}`;
}

const actionTone = (a: NlAction) =>
  a.kind === "allIn" ? "text-lose" : a.kind === "fold" ? "text-white/40" : a.to > a.before ? "text-gold-300" : "text-white/80";

/** The round so far, one line per action (blinds first, preflop). */
function ActionLog({ q, highlight }: { q: NoLimitQuestion; highlight?: boolean }) {
  const { t } = useI18n();
  const seat = useSeat();
  const n = q.players;
  return (
    <section className="panel mx-auto w-full max-w-sm px-4 py-3">
      <h2 className="eyebrow mb-2 flex justify-between">
        <span>{t(q.family === "draw" ? (q.street === "preflop" ? "nlPredraw" : "nlPostdraw") : q.street === "preflop" ? "nlPreflop" : "nlPostflop")}</span>
        <span className="tabular">{fill(t("nlBlinds"), { sb: money(q.smallBlind), bb: money(q.bigBlind) })}</span>
      </h2>
      <ol className="space-y-1 text-[15px]">
        {q.street === "preflop" &&
          [
            [n - 2, t("nlSb"), q.smallBlind],
            [n - 1, t("nlBb"), q.bigBlind],
          ].map(([s, label, amount]) => (
            <li key={label} className="flex justify-between text-white/55">
              <span>
                {seat(s as number)} <span className="text-xs">({label})</span>
              </span>
              <span className="tabular">
                {t("act_post")} {money(amount as number)}
              </span>
            </li>
          ))}
        {q.actions.map((a) => (
          <li key={a.seat} className="flex justify-between">
            <span className="font-semibold">{seat(a.seat)}</span>
            <span className={`tabular font-bold ${actionTone(a)}`}>
              {t(`act_${a.kind}` as MessageKey)}
              {a.kind !== "fold" && a.kind !== "check" && ` ${money(a.to)}`}
              {highlight && a.kind === "allIn" && a.to > a.before && !a.full && <span className="ml-1 rounded bg-lose/20 px-1 text-[11px]">{t("nlShortTag")}</span>}
            </span>
          </li>
        ))}
        <li className="flex justify-between border-t border-white/10 pt-1 font-bold text-gold-300">
          <span>{seat(q.actor)}</span>
          <span aria-hidden>?</span>
        </li>
      </ol>
    </section>
  );
}

function Prompt({ q }: { q: NoLimitQuestion }) {
  const { t } = useI18n();
  const seat = useSeat();
  const text = q.kind === "minRaise" ? fill(t("nlAskMinRaise"), { p: seat(q.actor) }) : fill(t("nlAskReopen"), { p: seat(q.actor), at: money(q.actorActedAt ?? 0) });
  return <p className="px-2 py-2 text-center text-base font-bold text-gold-300">{text}</p>;
}

function Result({ q, a }: { q: NoLimitQuestion; a: NoLimitAttempt }) {
  const { t } = useI18n();
  const ok = a.status === "correct";
  const show = (v: number | boolean | null) => (v === null ? "-" : typeof v === "number" ? money(v) : t(v ? "nlYes" : "nlNo"));
  return (
    <div role="status" className={`panel mx-auto w-full max-w-sm animate-fade-up px-4 py-3 text-center ${ok ? "text-win" : "text-lose"}`}>
      <p className="text-lg font-extrabold">{ok ? t("correctTitle") : t("wrongTitle")}</p>
      <p className="text-white/85">
        {t("answer")}: <b className="tabular text-gold-300">{show(q.answer)}</b>
        {!ok && (
          <span className="text-white/60">
            {" "}
            · {t("yourAnswer")}: {show(a.input)}
          </span>
        )}
      </p>
    </div>
  );
}

/** Why the answer is what it is: the last full raise, short all-ins, and the TDA rule. */
export function NoLimitExplain({ q }: { q: NoLimitQuestion }) {
  const { t } = useI18n();
  const seat = useSeat();
  const e = explainNoLimit(q);
  const size = money(e.fullRaise);
  return (
    <div className="space-y-2">
      <p>
        {e.lastFull.seat === null
          ? fill(t(q.street === "preflop" ? "nlBlindIsFull" : "nlNoFullBet"), { bb: money(q.bigBlind) })
          : fill(t("nlLastFull"), { who: seat(e.lastFull.seat), from: money(e.lastFull.from), to: money(e.lastFull.to), size })}
      </p>
      {e.shortAllIns.length > 0 && (
        <p>{fill(t("nlShortAllIns"), { list: e.shortAllIns.map((a) => `${seat(a.seat)} ${money(a.before)} → ${money(a.to)}`).join(", ") })}</p>
      )}
      {q.kind === "minRaise" ? (
        <p className="font-bold">{fill(t("nlMinRaiseCalc"), { bet: money(e.currentBet), size, to: money(e.minRaiseTo) })}</p>
      ) : (
        <>
          <p>{fill(t("nlFacing"), { p: seat(q.actor), at: money(q.actorActedAt ?? 0), bet: money(e.currentBet), facing: money(e.facing ?? 0) })}</p>
          <p className="font-bold">{fill(t(q.answer ? "nlReopenYes" : "nlReopenNo"), { facing: money(e.facing ?? 0), size })}</p>
        </>
      )}
      <p className="text-sm text-felt-950/70">{t(q.kind === "minRaise" ? "nlRule45" : "nlRule49")}</p>
    </div>
  );
}

function Answer({ q, a, onChange }: { q: NoLimitQuestion; a: NoLimitAttempt; onChange: (a: NoLimitAttempt) => void }) {
  const { t } = useI18n();
  const [digits, setDigits] = useState("");
  if (q.kind === "minRaise")
    return <NumPad label={t("yourAnswer")} value={digits} onChange={setDigits} onSubmit={() => digits && onChange(answerNoLimit(q, a, Number(digits)))} />;
  return (
    <div className="mx-auto flex w-full max-w-sm gap-2">
      <button type="button" className="btn-primary min-h-12 flex-1" onClick={() => onChange(answerNoLimit(q, a, true))}>
        {t("nlYes")}
      </button>
      <button type="button" className="btn-ghost min-h-12 flex-1" onClick={() => onChange(answerNoLimit(q, a, false))}>
        {t("nlNo")}
      </button>
    </div>
  );
}

function Play({ q, a, onChange }: { q: NoLimitQuestion; a: NoLimitAttempt; onChange: (a: NoLimitAttempt) => void }) {
  const done = isDone(q, a);
  return (
    <div className="space-y-3">
      <ActionLog q={q} highlight={done} />
      {done ? <Result q={q} a={a} /> : <Prompt q={q} />}
      {!done && <Answer q={q} a={a} onChange={onChange} />}
    </div>
  );
}

function Review({ q, a }: { q: NoLimitQuestion; a: NoLimitAttempt }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <ActionLog q={q} highlight />
      <Prompt q={q} />
      <Result q={q} a={a} />
      <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
        <IconInfo className="h-4 w-4" /> {t("explanation")}
      </button>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <NoLimitExplain q={q} />
      </ExplainSheet>
    </div>
  );
}

export const noLimitUI: DrillUI<NoLimitQuestion, NoLimitAttempt> = {
  description: "noLimitDrillDescription",
  pointRule: "pointPerQuestion",
  begin: startAttempt,
  isDone,
  points,
  possible: possiblePoints,
  Play,
  Review,
};

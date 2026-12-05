"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { isAnswered, isCorrect, noLimitPoints, shortAllIns, startNoLimit, type NLAnswer, type NLQuestion, type NLStep } from "@/drills/noLimit/noLimit";
import { formatAmount, NumPad } from "../NumPad";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import type { DrillUI } from "./types";

type T = (key: MessageKey) => string;
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(typeof vars[k] === "number" ? formatAmount(vars[k] as number) : vars[k]));

function useSeatName() {
  const { t } = useI18n();
  return (q: NLQuestion, seat: number) => {
    const pos = q.street === "preflop" ? (seat === 0 ? " (SB)" : seat === 1 ? " (BB)" : "") : "";
    return `${t("player")} ${seat + 1}${pos}`;
  };
}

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

/** The betting so far, one line per action. In review, raises show whether they were full or short. */
function ActionLog({ q, reveal }: { q: NLQuestion; reveal: boolean }) {
  const { t } = useI18n();
  const name = useSeatName();
  return (
    <section className="panel mb-3 px-4 py-3" aria-label={t("nlActions")}>
      <p className="eyebrow mb-2 flex flex-wrap justify-between gap-x-3">
        <span>
          {t("blinds")} {formatAmount(q.blinds.small)}/{formatAmount(q.blinds.big)}
        </span>
        <span>{t(q.street === "preflop" ? "preflop" : "postflop")}</span>
      </p>
      <ol className="space-y-1">
        {q.actions.map((s, i) => {
          return (
            <li key={i} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="text-white/70">{name(q, s.seat)}</span>
              <span className="tabular text-right font-semibold">
                {actionText(t, s)}
                {reveal && s.effect && s.effect !== "call" && (
                  <span className={`ml-2 rounded-md px-1.5 py-px text-[11px] font-bold ${s.effect === "full" ? "bg-win/20 text-win" : "bg-lose/20 text-lose"}`}>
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
  const done = isAnswered(a);
  return (
    <>
      <ActionLog q={q} reveal={done} />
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
      <ActionLog q={q} reveal />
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

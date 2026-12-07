"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { VariantSpec } from "@/poker/variants/spec";
import { isAnswered, isCorrect, noLimitPoints, shortAllIns, startNoLimit, type NLAnswer, type NLQuestion } from "@/drills/noLimit/noLimit";
import { formatAmount, NumPad } from "../NumPad";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import type { DrillUI } from "./types";
import { ActionLog, fillAmounts as fill, SceneTable, seatName, SkipReplay, useReplay } from "./SceneTable";

function NLTable({ q, shown, reveal, draw }: { q: NLQuestion; shown: number; reveal: boolean; draw?: boolean }) {
  const { t } = useI18n();
  return (
    <SceneTable
      q={q}
      shown={shown}
      reveal={reveal}
      center={
        <div className="flex flex-col items-center gap-0.5">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/70">{t(q.street === "preflop" ? (draw ? "roundPreDraw" : "preflop") : draw ? "roundPostDraw" : "postflop")}</span>
          <span className="tabular text-xs font-extrabold sm:text-sm text-gold-200">
            {formatAmount(q.blinds.small)}/{formatAmount(q.blinds.big)}
          </span>
        </div>
      }
    />
  );
}

function Question({ q }: { q: NLQuestion }) {
  const { t } = useI18n();
  const name = seatName;
  return (
    <p className="mb-1 text-center text-[17px] font-bold text-gold-200">
      {fill(t(q.kind === "minRaise" ? "nlAskMinRaise" : "nlAskReopen"), { player: name(q, q.target) })}
    </p>
  );
}

/** Why the answer is what it is, as short sentences (the sheet and the feedback strip share these). */
export function NoLimitExplain({ q }: { q: NLQuestion }) {
  const { t } = useI18n();
  const name = seatName;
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

function Play({ spec, q, a, onChange }: { spec: VariantSpec; q: NLQuestion; a: NLAnswer; onChange: (a: NLAnswer) => void }) {
  const { t } = useI18n();
  const [entry, setEntry] = useState("");
  const done = isAnswered(a);
  const replay = useReplay(q.actions.length, done);
  return (
    <>
      <NLTable q={q} shown={replay.shown} reveal={done} draw={spec.family === "draw"} />
      <SkipReplay replaying={replay.replaying} onSkip={replay.skip} />
      <Question q={q} />
      {done ? (
        <div className="mt-2">
          <Verdict q={q} a={a} />
        </div>
      ) : q.kind === "minRaise" ? (
        <NumPad value={entry} onChange={setEntry} label={t("nlMinRaiseLabel")} onSubmit={() => onChange({ value: Number(entry) })} />
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" className="btn-ghost min-h-14 text-base" onClick={() => onChange({ value: true })}>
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

function Review({ spec, q, a }: { spec: VariantSpec; q: NLQuestion; a: NLAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <NLTable q={q} shown={q.actions.length} reveal draw={spec.family === "draw"} />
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

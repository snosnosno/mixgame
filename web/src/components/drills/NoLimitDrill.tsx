"use client";

import { minRaiseSlip } from "@/drills/amountSlip";
import { noLimitType } from "@/drills/questionTypes";
import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { VariantSpec } from "@/poker/variants/spec";
import { answerOf, isAnswered, isCorrect, noLimitPoints, shortAllIns, startNoLimit, type NLAnswer, type NLQuestion } from "@/drills/noLimit/noLimit";
import { Dock, DockRoom } from "../Dock";
import { Beside } from "../quiz/Beside";
import { formatAmount, NumPad } from "../NumPad";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { SlipNote } from "./SlipNote";
import { Task } from "./Task";
import type { DrillUI } from "./types";
import { chipRulingLines, ChipsClose, ChipsText, chipTotalText } from "./ChipsClose";
import { PadRoom } from "./PadRoom";
import { ActionLog, ActionTicker, fillAmounts as fill, REPLAY_MS, SceneTable, seatName, useReplay } from "./SceneTable";

/** The betting; and when chips were put out without a word, those chips from close by. */
function NLTable({ q, spec, shown, reveal, onReady }: { q: NLQuestion; spec: VariantSpec; shown: number; reveal: boolean; onReady?: () => void }) {
  if (q.chips && shown >= q.actions.length) return <ChipsClose q={q} chips={q.chips} draw={spec.family === "draw"} />;
  return <SceneTable q={q} spec={spec} shown={shown} reveal={reveal} onReady={onReady} />;
}

/** During the replay: what will be asked, so the eye knows what to follow. */
function Question({ q, watching, done }: { q: NLQuestion; watching?: boolean; done?: boolean }) {
  const { t } = useI18n();
  const number = q.kind === "minRaise" && !q.chips;
  if (watching) return <Task pad={number} ask={t("watchBetting")} how={t(q.chips ? "watchChips" : number ? "watchMinRaise" : "watchReopen")} />;
  return <Task pad={number} ask={fill(t(q.chips ? "nlAskChips" : number ? "nlAskMinRaise" : "nlAskReopen"), { player: seatName(q, q.target) })} how={done ? undefined : t(number ? "howAmount" : "howOption")} />;
}

/** Why the answer is what it is, as short sentences (the sheet and the feedback strip share these). */
export function NoLimitExplain({ q, a }: { q: NLQuestion; a: NLAnswer }) {
  const amount = q.kind === "minRaise" && !q.chips && typeof a.value === "number" ? a.value : null;
  const { t } = useI18n();
  const name = seatName;
  const shorts = shortAllIns(q);
  const lines: string[] = [];
  if (q.chips) {
    lines.push(...chipRulingLines(t, q, q.chips));
  } else if (q.kind === "minRaise") {
    lines.push(fill(t("nlWhyMin"), { bet: q.currentBet, full: q.lastFull, min: q.minRaiseTo }));
    if (q.currentBet === 0) lines.push(fill(t("nlWhyMinBet"), { bb: q.blinds.big }));
  } else {
    lines.push(fill(t(q.canRaise ? "nlWhyReopenYes" : "nlWhyReopenNo"), { player: name(q, q.target), faced: q.faced, full: q.lastFull }));
    if (q.canRaise) lines.push(fill(t("nlWhyMin"), { bet: q.currentBet, full: q.lastFull, min: q.minRaiseTo }));
  }
  if (shorts.length > 0 && !q.chips) lines.push(t("nlWhyShort"));
  return (
    <div className="space-y-3">
      <SlipNote slip={minRaiseSlip(q, amount)} value={amount} />
      <ActionLog q={q} />
      {q.chips && <ChipsText chips={q.chips} />}
      <ul className="space-y-2">
        {lines.map((l) => (
          <li key={l} className="flex gap-2">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-felt-700" />
            {l}
          </li>
        ))}
      </ul>
      <p className="text-sm text-felt-950/70">{t(q.chips ? "nlChipRuleSource" : "nlRuleSource")}</p>
    </div>
  );
}

function Verdict({ q, a }: { q: NLQuestion; a: NLAnswer }) {
  const { t } = useI18n();
  const ok = isCorrect(q, a);
  const say = (v: NLAnswer["value"]) =>
    v === null ? "-" : typeof v === "boolean" ? t(v ? "nlYesRaise" : "nlNoRaise") : q.chips ? chipTotalText(t, q, v) : formatAmount(v);
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {t("answer")}: <b>{say(answerOf(q))}</b>
      {!ok && (
        <>
          {" "}
          · {t("myAnswer")}: {say(a.value)}
        </>
      )}
    </Feedback>
  );
}

function Play({ spec, q, a, onChange }: { spec: VariantSpec; q: NLQuestion; a: NLAnswer; onChange: (a: NLAnswer) => void }) {
  const { t } = useI18n();
  const [entry, setEntry] = useState("");
  const done = isAnswered(a);
  const [ready, setReady] = useState(false);
  const replay = useReplay(q.actions.length, done, REPLAY_MS, 0, ready);
  return (
    <>
      <Question q={q} watching={replay.replaying} done={done} />
      <Beside done={done} table={<NLTable q={q} spec={spec} shown={replay.shown} reveal={done} onReady={() => setReady(true)} />}>
        {done ? (
          <Verdict q={q} a={a} />
        ) : replay.replaying ? (
          <PadRoom onSkip={replay.skip} pad={q.kind === "minRaise"} />
        ) : q.kind === "minRaise" ? (
          <NumPad compact value={entry} onChange={setEntry} label={t("nlMinRaiseLabel")} onSubmit={() => onChange({ value: Number(entry) })} top={<ActionTicker q={q} className="mb-1.5 max-md:[@media(max-height:620px)_and_(orientation:portrait)]:hidden" />} />
        ) : (
          <Dock>
            {/* The folds are on the table. */}
            <ActionTicker q={{ ...q, actions: q.actions.filter((s) => s.kind !== "fold") }} className="mb-2" />
            {q.chips ? (
              <div className="grid grid-cols-3 gap-2">
                {q.chips.options.map((to) => (
                  <button key={to} type="button" className="btn-ghost min-h-14 px-1 text-[15px] leading-tight" onClick={() => onChange({ value: to })}>
                    {chipTotalText(t, q, to)}
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" className="btn-ghost min-h-14 text-base" onClick={() => onChange({ value: true })}>
                  {t("nlYesRaise")}
                </button>
                <button type="button" className="btn-ghost min-h-14 text-base" onClick={() => onChange({ value: false })}>
                  {t("nlNoRaise")}
                </button>
              </div>
            )}
          </Dock>
        )}
      </Beside>
      {done && <DockRoom />}
    </>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: NLQuestion; a: NLAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Question q={q} done />
      <div className="flex min-h-[min(48dvh,30rem)] flex-[1000] flex-col flat:min-h-44">
        <NLTable q={q} spec={spec} shown={q.actions.length} reveal />
      </div>
      <div className="mt-2 space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <NoLimitExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const noLimitUI: DrillUI<NLQuestion, NLAnswer> = {
  table3D: true,
  pointRule: "onePointEach",
  begin: startNoLimit,
  isDone: (_q, a) => isAnswered(a),
  points: noLimitPoints,
  possible: () => 1,
  tag: noLimitType,
  Play,
  Review,
};

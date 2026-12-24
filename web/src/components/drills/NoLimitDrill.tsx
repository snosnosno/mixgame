"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { VariantSpec } from "@/poker/variants/spec";
import { answerOf, isAnswered, isCorrect, noLimitPoints, shortAllIns, startNoLimit, type NLAnswer, type NLQuestion } from "@/drills/noLimit/noLimit";
import { Dock } from "../Dock";
import { formatAmount, NumPad } from "../NumPad";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { Split, Task } from "./Task";
import type { DrillUI } from "./types";
import { ChipPanel, chipRulingLines, chipTotalText } from "./ChipPanel";
import { ActionLog, ActionTicker, fillAmounts as fill, SceneCenter, SceneTable, seatName, SkipReplay, useReplay } from "./SceneTable";

function NLTable({ q, shown, reveal, draw }: { q: NLQuestion; shown: number; reveal: boolean; draw?: boolean }) {
  return (
    <SceneTable
      q={q}
      shown={shown}
      reveal={reveal}
      center={
        <SceneCenter street={q.street} board={q.board} draw={draw}>
          <span className="tabular text-xs font-extrabold text-gold-200 sm:text-sm">
            {formatAmount(q.blinds.small)}/{formatAmount(q.blinds.big)}
          </span>
        </SceneCenter>
      }
    />
  );
}

/** During the replay: what will be asked, so the eye knows what to follow. */
function Question({ q, watching, done }: { q: NLQuestion; watching?: boolean; done?: boolean }) {
  const { t } = useI18n();
  const number = q.kind === "minRaise" && !q.chips;
  if (watching) return <Task ask={t("watchBetting")} how={t(q.chips ? "watchChips" : number ? "watchMinRaise" : "watchReopen")} />;
  return <Task ask={fill(t(q.chips ? "nlAskChips" : number ? "nlAskMinRaise" : "nlAskReopen"), { player: seatName(q, q.target) })} how={done ? undefined : t(number ? "howAmount" : "howOption")} />;
}

/** Why the answer is what it is, as short sentences (the sheet and the feedback strip share these). */
export function NoLimitExplain({ q }: { q: NLQuestion }) {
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
      <ActionLog q={q} />
      {q.chips && <ChipPanel q={q} chips={q.chips} />}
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
  const replay = useReplay(q.actions.length, done);
  return (
    <>
      <Question q={q} watching={replay.replaying} done={done} />
      <Split table={<NLTable q={q} shown={replay.shown} reveal={done} draw={spec.family === "draw"} />}>
        {replay.replaying && <ActionTicker q={q} shown={replay.shown} className="mt-1" />}
        {/* The chips need the room on a small phone once the replay is over. */}
        {(replay.replaying || !q.chips) && <SkipReplay replaying={replay.replaying} onSkip={replay.skip} />}
        {!done && q.kind !== "minRaise" && !replay.replaying && (
          // Chip questions need the height for the chips; the folds are on the seats anyway.
          <ActionTicker q={q.chips ? { ...q, actions: q.actions.filter((s) => s.kind !== "fold") } : q} className="mb-1.5" />
        )}
        {q.chips && !replay.replaying && <ChipPanel q={q} chips={q.chips} className="mb-2" />}
        {replay.replaying ? null : done ? (
          <div className="mt-2">
            <Verdict q={q} a={a} />
          </div>
        ) : q.kind === "minRaise" ? (
          <NumPad value={entry} onChange={setEntry} label={t("nlMinRaiseLabel")} onSubmit={() => onChange({ value: Number(entry) })} top={<ActionTicker q={q} className="mb-1.5" />} />
        ) : q.chips ? (
          <Dock className="grid grid-cols-3 gap-2">
            {q.chips.options.map((to) => (
              <button key={to} type="button" className="btn-ghost min-h-14 px-1 text-[15px] leading-tight" onClick={() => onChange({ value: to })}>
                {chipTotalText(t, q, to)}
              </button>
            ))}
          </Dock>
        ) : (
          <Dock className="grid grid-cols-2 gap-2.5">
            <button type="button" className="btn-ghost min-h-14 text-base" onClick={() => onChange({ value: true })}>
              {t("nlYesRaise")}
            </button>
            <button type="button" className="btn-ghost min-h-14 text-base" onClick={() => onChange({ value: false })}>
              {t("nlNoRaise")}
            </button>
          </Dock>
        )}
      </Split>
    </>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: NLQuestion; a: NLAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Question q={q} done />
      <NLTable q={q} shown={q.actions.length} reveal draw={spec.family === "draw"} />
      {q.chips && <ChipPanel q={q} chips={q.chips} className="my-2" />}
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
  pointRule: "onePointEach",
  begin: startNoLimit,
  isDone: (_q, a) => isAnswered(a),
  points: noLimitPoints,
  possible: () => 1,
  Play,
  Review,
};

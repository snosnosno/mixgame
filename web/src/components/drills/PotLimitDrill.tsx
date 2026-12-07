"use client";

import { useAutoExplain, usePauseWhile } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { VariantSpec } from "@/poker/variants/spec";
import { tableView } from "@/drills/noLimit/table";
import { currentStage, potLimitPoints, potLimitPossible, stagePoints, startPotLimit, type PLAnswer, type PLHand, type PLQuestion } from "@/drills/potLimit/potLimit";
import type { MessageKey } from "@/i18n/messages";
import { formatAmount, NumPad } from "../NumPad";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import type { DrillUI } from "./types";
import { ActionLog, ActionTicker, fillAmounts as fill, SceneCenter, SceneTable, seatName, SkipReplay, useReplay } from "./SceneTable";

function PLTable({ q, shown, reveal, draw, stack = true }: { q: PLQuestion; shown: number; reveal: boolean; draw?: boolean; stack?: boolean }) {
  const { t } = useI18n();
  const done = shown >= q.actions.length;
  return (
    <SceneTable
      q={q}
      shown={shown}
      reveal={reveal}
      targetText="POT!"
      // Chips behind matter only for the seat that says POT! (a short stack goes all-in for less).
      extra={(seat) =>
        seat === q.target && done && stack ? (
          <span className="block text-[10px] font-semibold text-white/60">
            {t("plBehind")} {formatAmount(q.behind[seat])}
          </span>
        ) : null
      }
      center={
        <SceneCenter street={q.street} board={q.board} draw={draw}>
          {q.deadPot > 0 && (
            <span className="tabular text-sm font-black text-ivory sm:text-base">
              {t("plPot")} {formatAmount(q.deadPot)}
            </span>
          )}
          <span className="tabular text-xs font-extrabold text-gold-200">
            {formatAmount(q.blinds.small)}/{formatAmount(q.blinds.big)}
          </span>
        </SceneCenter>
      }
    />
  );
}

function Question({ q }: { q: PLQuestion }) {
  const { t } = useI18n();
  return <p className="mb-1 text-center text-[17px] font-bold text-gold-200">{fill(t("plAsk"), { player: seatName(q, q.target) })}</p>;
}

/** The count, step by step: call first, then raise by the pot (06-house-rules). */
export function PotLimitExplain({ q }: { q: PLQuestion }) {
  const { t } = useI18n();
  const v = tableView(q);
  const onTable = v.seats.filter((s) => s.bet > 0);
  const sum = v.total;
  const call = q.currentBet - q.own;
  const after = q.deadPot + sum + call;
  const player = seatName(q, q.target);
  const chips = onTable.map((s) => `${formatAmount(s.bet)}(${s.position})`).join(" + ");
  const lines: string[] = [];
  if (q.deadPot > 0) lines.push(fill(t("plWhyDead"), { pot: q.deadPot }));
  if (onTable.length > 0) lines.push(`${t("plWhyTable")}: ${chips} = ${formatAmount(sum)}`);
  lines.push(q.own > 0 ? fill(t("plWhyCallOwn"), { player, bet: q.currentBet, own: q.own, call }) : fill(t("plWhyCall"), { player, call }));
  lines.push(fill(t("plWhyAfter"), { after }));
  lines.push(fill(t("plWhyMax"), { bet: q.currentBet, after, max: q.potMax }));
  if (q.allIn) lines.push(fill(t("plWhyAllIn"), { player, total: q.answer }));
  return (
    <div className="space-y-3">
      <ActionLog q={q} />
      <ol className="space-y-2">
        {lines.map((l, i) => (
          <li key={l} className="flex gap-2">
            <span className="tabular mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-felt-700/15 text-xs font-bold text-felt-800">{i + 1}</span>
            <span className="tabular">{l}</span>
          </li>
        ))}
      </ol>
      <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm">
        {fill(t("plQuick"), { others: q.deadPot + sum - q.own, bet: q.currentBet, max: q.potMax })}
      </p>
      {q.own > 0 && <p className="text-sm font-semibold text-felt-800">{fill(t("plOwnNote"), { own: q.own })}</p>}
      <p className="text-sm text-felt-950/70">{t("plRuleSource")}</p>
    </div>
  );
}

function Verdict({ q, value, label }: { q: PLQuestion; value: number | null; label?: string }) {
  const { t } = useI18n();
  const ok = stagePoints(q, value) === 1;
  return (
    <Feedback tone={ok ? "win" : "lose"} title={`${label ? `${label} · ` : ""}${ok ? t("correctTitle") : t("wrongTitle")}`}>
      {t("answer")}: <b>{formatAmount(q.answer)}</b>
      {q.allIn && <> ({t("plAllInShort")})</>}
      {!ok && (
        <>
          {" "}
          · {t("myAnswer")}: {value === null ? "-" : formatAmount(value)}
        </>
      )}
    </Feedback>
  );
}

const streetLabel = (t: (k: MessageKey) => string, k: number) => t(k === 0 ? "preflop" : "roundFlop");

/** One street of the hand: the betting replays (clock stopped, actions listed as they happen), then the keypad. */
function Street({ hand, k, draw, onAnswer }: { hand: PLHand; k: number; draw: boolean; onAnswer: (v: number) => void }) {
  const { t } = useI18n();
  const q = hand.stages[k];
  const [entry, setEntry] = useState("");
  const replay = useReplay(q.actions.length, false);
  return (
    <>
      <p className="eyebrow mb-1 text-center">{fill(t("plStage"), { street: streetLabel(t, k), n: k + 1 })}</p>
      <PLTable q={q} shown={replay.shown} reveal={false} draw={draw} />
      {replay.replaying ? (
        <>
          <ActionTicker q={q} shown={replay.shown} className="mt-1" />
          <SkipReplay replaying onSkip={replay.skip} />
        </>
      ) : (
        <NumPad
          value={entry}
          onChange={setEntry}
          label={t("plAmountLabel")}
          onSubmit={() => onAnswer(Number(entry))}
          top={
            <>
              <ActionTicker q={q} className="mb-1.5" />
              <Question q={q} />
            </>
          }
        />
      )}
    </>
  );
}

/** Between the streets: the POT! and the rest of the preflop round play out; the clock waits for the tap. */
function Closing({ hand, value, draw, onNext }: { hand: PLHand; value: number | null; draw: boolean; onNext: () => void }) {
  const { t } = useI18n();
  const pre = hand.stages[0];
  const scene = { ...pre, actions: [...pre.actions, ...hand.closing] };
  // Only the closing actions replay; the preflop betting before the POT! is already on the table.
  const replay = useReplay(hand.closing.length, false);
  const shown = pre.actions.length + replay.shown;
  usePauseWhile(true);
  return (
    <>
      <p className="eyebrow mb-1 text-center">{fill(t("plStage"), { street: streetLabel(t, 0), n: 1 })}</p>
      {/* The stack shown at the POT! is no longer what the seat has behind once it raised. */}
      <PLTable q={scene} shown={shown} reveal draw={draw} stack={false} />
      <ActionTicker q={scene} shown={shown} className="mt-1" />
      <div className="mx-auto mt-2 w-full max-w-md space-y-2">
        <Verdict q={pre} value={value} label={streetLabel(t, 0)} />
        <p className="text-center text-sm text-white/70">{fill(t("plClosed"), { pot: hand.stages[1].deadPot })}</p>
        <button type="button" className="btn-primary mx-auto flex min-h-12 w-full max-w-xs justify-center text-lg" onClick={onNext}>
          {t("plToFlop")} →
        </button>
      </div>
    </>
  );
}

function Play({ spec, q: hand, a, onChange }: { spec: VariantSpec; q: PLHand; a: PLAnswer; onChange: (a: PLAnswer) => void }) {
  const { t } = useI18n();
  const [onFlop, setOnFlop] = useState(false);
  const draw = spec.family === "draw";
  const stage = currentStage(a);
  const answer = (k: number) => (v: number) => onChange({ values: a.values.map((x, i) => (i === k ? v : x)) });
  if (stage === 0) return <Street key="pre" hand={hand} k={0} draw={draw} onAnswer={answer(0)} />;
  if (stage === 1 && !onFlop) return <Closing hand={hand} value={a.values[0]} draw={draw} onNext={() => setOnFlop(true)} />;
  if (stage === 1) return <Street key="flop" hand={hand} k={1} draw={draw} onAnswer={answer(1)} />;
  const flop = hand.stages[1];
  return (
    <>
      <PLTable q={flop} shown={flop.actions.length} reveal draw={draw} />
      <Question q={flop} />
      <div className="mt-2 space-y-2">
        {hand.stages.map((q, k) => (
          <Verdict key={k} q={q} value={a.values[k]} label={streetLabel(t, k)} />
        ))}
      </div>
    </>
  );
}

function Review({ spec, q: hand, a }: { spec: VariantSpec; q: PLHand; a: PLAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  const flop = hand.stages[1];
  return (
    <>
      <PLTable q={flop} shown={flop.actions.length} reveal draw={spec.family === "draw"} />
      <ActionTicker q={flop} className="mt-1" />
      <div className="mt-2 space-y-2">
        {hand.stages.map((q, k) => (
          <Verdict key={k} q={q} value={a.values[k]} label={streetLabel(t, k)} />
        ))}
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <div className="space-y-5">
          {hand.stages.map((q, k) => (
            <section key={k} aria-label={streetLabel(t, k)} className="space-y-2">
              <h3 className="text-base font-black text-felt-800">
                {streetLabel(t, k)} · {fill(t("plAsk"), { player: seatName(q, q.target) })}
              </h3>
              <PotLimitExplain q={q} />
            </section>
          ))}
        </div>
      </ExplainSheet>
    </>
  );
}

export const potLimitUI: DrillUI<PLHand, PLAnswer> = {
  description: "potLimitDrillDescription",
  pointRule: "plPointRule",
  begin: startPotLimit,
  isDone: (_q, a) => currentStage(a) >= a.values.length,
  points: potLimitPoints,
  possible: potLimitPossible,
  Play,
  Review,
};

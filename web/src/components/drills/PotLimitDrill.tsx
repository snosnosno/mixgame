"use client";

import { potLimitSlip } from "@/drills/amountSlip";
import { potLimitType } from "@/drills/questionTypes";
import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { VariantSpec } from "@/poker/variants/spec";
import { tableView } from "@/drills/noLimit/table";
import { potLimitPoints, startPotLimit, type PLAnswer, type PLQuestion } from "@/drills/potLimit/potLimit";
import { DockRoom } from "../Dock";
import { Beside } from "../quiz/Beside";
import { PadRoom } from "./PadRoom";
import { formatAmount, NumPad } from "../NumPad";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { SlipNote } from "./SlipNote";
import { Task } from "./Task";
import type { DrillUI } from "./types";
import { ActionLog, ActionTicker, fillAmounts as fill, SceneTable, seatName, useReplay } from "./SceneTable";

/** One action a second, as in the original app: the dealer follows the betting as it happens. */
const PL_REPLAY_MS = 1000;

function PLTable({ q, spec, shown, reveal, onReady }: { q: PLQuestion; spec: VariantSpec; shown: number; reveal: boolean; onReady?: () => void }) {
  const { t } = useI18n();
  return (
    <SceneTable
      q={q}
      spec={spec}
      shown={shown}
      reveal={reveal}
      targetText="POT!"
      // Chips behind matter only for the seat that says POT! (a short stack goes all-in for less).
      extra={(seat) => (
        <span className="tabular text-white/85">
          {t("plBehind")} {formatAmount(q.behind[seat])}
        </span>
      )}
      onReady={onReady}
    />
  );
}

function Question({ q, watching, done }: { q: PLQuestion; watching?: boolean; done?: boolean }) {
  const { t } = useI18n();
  if (watching) return <Task pad ask={t("watchBetting")} how={t("watchPotLimit")} />;
  return <Task pad ask={fill(t("plAsk"), { player: seatName(q, q.target) })} how={done ? undefined : t("howAmount")} />;
}

/** The count, step by step: call first, then raise by the pot (06-house-rules). */
export function PotLimitExplain({ q, a }: { q: PLQuestion; a: PLAnswer }) {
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
  // A short all-in along the way: its chips are in the pot; only a full raise moves the min raise or reopens the betting.
  for (const a of q.actions) {
    if (a.kind !== "allIn") continue;
    const vars = { player: seatName(q, a.seat), to: a.to! };
    lines.push(fill(t(a.effect === "call" ? "plWhyShortCall" : a.effect === "short" ? "plWhyShortRaise" : "plWhyFullAllIn"), vars));
  }
  lines.push(q.own > 0 ? fill(t("plWhyCallOwn"), { player, bet: q.currentBet, own: q.own, call }) : fill(t("plWhyCall"), { player, call }));
  lines.push(fill(t("plWhyAfter"), { after }));
  lines.push(fill(t("plWhyMax"), { bet: q.currentBet, after, max: q.potMax }));
  if (q.allIn) lines.push(fill(t("plWhyAllIn"), { player, total: q.answer }));
  return (
    <div className="space-y-3">
      <SlipNote slip={potLimitSlip(q, a.value)} value={a.value} />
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

function Verdict({ q, value }: { q: PLQuestion; value: number | null }) {
  const { t } = useI18n();
  const ok = potLimitPoints(q, { value }) === 1;
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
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

/** The round plays out one action a second (clock stopped), someone says POT!, then the keypad. */
function Play({ spec, q, a, onChange }: { spec: VariantSpec; q: PLQuestion; a: PLAnswer; onChange: (a: PLAnswer) => void }) {
  const { t } = useI18n();
  const [entry, setEntry] = useState("");
  const done = a.value !== null;
  const [ready, setReady] = useState(false);
  const replay = useReplay(q.actions.length, done, PL_REPLAY_MS, 0, ready);
  return (
    <>
      <Question q={q} watching={replay.replaying} done={done} />
      <Beside done={done} table={<PLTable q={q} spec={spec} shown={replay.shown} reveal={done} onReady={() => setReady(true)} />}>
        {/* Who bet what in which order: the chips show only where each seat stands now. */}
        {done ? <Verdict q={q} value={a.value} /> : replay.replaying ? <PadRoom onSkip={replay.skip} /> : <NumPad compact value={entry} onChange={setEntry} label={t("plAmountLabel")} onSubmit={() => onChange({ value: Number(entry) })} top={<ActionTicker q={q} className="mb-1.5 max-md:[@media(max-height:620px)_and_(orientation:portrait)]:hidden" />} />}
      </Beside>
      {done && <DockRoom />}
    </>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: PLQuestion; a: PLAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Question q={q} done />
      <div className="flex min-h-[min(48dvh,30rem)] flex-[1000] flex-col flat:min-h-44">
        <PLTable q={q} spec={spec} shown={q.actions.length} reveal />
      </div>
      <div className="mt-2 space-y-2">
        <Verdict q={q} value={a.value} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <PotLimitExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const potLimitUI: DrillUI<PLQuestion, PLAnswer> = {
  table3D: true,
  pointRule: "onePointEach",
  begin: startPotLimit,
  isDone: (_q, a) => a.value !== null,
  points: potLimitPoints,
  possible: () => 1,
  tag: potLimitType,
  Play,
  Review,
};

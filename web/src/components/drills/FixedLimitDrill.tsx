"use client";

import { fixedLimitType } from "@/drills/questionTypes";
import { fixedLimitSlip } from "@/drills/amountSlip";
import { SlipNote } from "./SlipNote";
import { useAutoExplain } from "@/lib/drillPause";
import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { seatPositions } from "@/drills/noLimit/table";
import { blindsOf, fixedLimitPoints, startFixedLimit, type FLAnswer, type FLQuestion, type FLStep } from "@/drills/fixedLimit/fixedLimit";
import { formatAmount, NumPad } from "../NumPad";
import { fixedLimitCards } from "@/dealing/quiz/drillCards";
import { DockRoom } from "../Dock";
import { Beside } from "../quiz/Beside";
import type { QuizSeat } from "../quiz/QuizTable";
import { PadRoom } from "./PadRoom";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { Task } from "./Task";
import type { DrillUI } from "./types";
import { Asked, drawRoundName, fillAmounts as fill, REPLAY_MS, TableOf, useReplay } from "./SceneTable";

type T = (key: MessageKey) => string;

const STUD_STREETS: MessageKey[] = ["street3", "street4", "street5", "street6", "street7"];
const BOARD_ROUNDS: MessageKey[] = ["preflop", "roundFlop", "roundTurn", "roundRiver"];

export function roundName(t: T, q: Pick<FLQuestion, "family" | "round">) {
  if (q.family === "stud") return t(STUD_STREETS[q.round]);
  if (q.family === "board") return t(BOARD_ROUNDS[q.round]);
  return q.round === 0 ? t("roundPreDraw") : drawRoundName(t, q.round);
}

/** Board and draw seats go by position (SB, BB … BTN); stud has no button, so seats are numbered. */
export const flSeatName = (t: T, q: Pick<FLQuestion, "family" | "players">, seat: number) =>
  q.family === "stud" ? fill(t("seatN"), { n: String(seat + 1) }) : seatPositions(q.players)[seat];

function stepText(t: T, s: FLStep) {
  switch (s.kind) {
    case "post":
      return fill(t("flPost"), { to: s.to });
    case "bringIn":
      return fill(t("flBringIn"), { to: s.to });
    case "complete":
      return fill(t("flComplete"), { to: s.to });
    case "bet":
      return fill(t("nlBet"), { to: s.to });
    case "raise":
      return fill(t("nlRaise"), { to: s.to });
    case "call":
      return t("nlCall");
    case "check":
      return t("nlCheck");
    case "fold":
      return t("nlFold");
  }
}

const toneOf = (s: FLStep) =>
  s.kind === "fold" ? "text-white/50" : s.kind === "call" || s.kind === "check" ? "text-win" : s.kind === "post" || s.kind === "bringIn" ? "text-white/80" : "text-lose";

const askKey: Record<FLQuestion["ask"], MessageKey> = { bet: "flAskBet", complete: "flAskComplete", raise: "flAskRaise" };

const ACTION: Record<Exclude<FLStep["kind"], "post">, MessageKey> = { bringIn: "actBringIn", complete: "actComplete", bet: "actBet", raise: "actRaise", call: "nlCall", check: "nlCheck", fold: "nlFold" };

/** The round on the table after the first `shown` actions; reveal shows which bet each one was. */
function FLTable({ q, shown, reveal, onReady }: { q: FLQuestion; shown: number; reveal: boolean; onReady?: () => void }) {
  const { t } = useI18n();
  const cards = useMemo(() => fixedLimitCards(q, shown), [q, shown]);
  const over = shown >= q.actions.length;
  const seats: QuizSeat[] = Array.from({ length: q.players }, (_, seat) => {
    const last = q.actions.slice(0, shown).findLast((a) => a.seat === seat);
    const asked = over && seat === q.target;
    return {
      name: flSeatName(t, q, seat),
      state: asked ? "picked" : "idle",
      target: asked,
      badge: asked && <Asked>?</Asked>,
      // The chips and the names of the seats say who posted the blinds.
      caption: last && last.kind !== "post" && (
        <>
          <span className={`block ${toneOf(last)}`}>{t(ACTION[last.kind])}</span>
          {reveal && last.level && <span className="block text-gold-300">{fill(t("flLevel"), { n: String(last.level) })}</span>}
        </>
      ),
    };
  });
  const note = (
    <>
      <span className="block">{roundName(t, q)}</span>
      {/* Only what the table posts: working out the big bet is the dealer's job. */}
      <span className="tabular block text-gold-200">{q.family === "stud" ? fill(t("flSmallBet"), { small: q.stakes.small }) : fill(t("flBlinds"), blindsOf(q.stakes))}</span>
      {q.stakes.bringIn && (
        <span className="tabular block text-[11px] text-gold-200">
          {fill(t("flBringIn"), { to: q.stakes.bringIn })} · {fill(t("flAnte"), { ante: q.stakes.ante ?? 0 })}
        </span>
      )}
    </>
  );
  return <TableOf cards={cards} seats={seats} note={note} onReady={onReady} />;
}

function Question({ q, done }: { q: FLQuestion; done: boolean }) {
  const { t } = useI18n();
  return <Task pad ask={fill(t("flAsk"), { player: flSeatName(t, q, q.target), ask: t(askKey[q.ask]) })} how={done ? undefined : t("howFixedLimit")} />;
}

const answerText = (t: T, v: number | "cap" | null) => (v === null ? "-" : v === "cap" ? t("flCapShort") : formatAmount(v));

/** Why: the unit for this round, the bets counted one by one, then the total or the cap. */
export function FixedLimitExplain({ q, a }: { q: FLQuestion; a: FLAnswer }) {
  const { t } = useI18n();
  const big = q.unit === q.stakes.big && q.stakes.big !== q.stakes.small;
  const rule: MessageKey = q.family === "board" ? "flRuleBoard" : q.family === "stud" ? "flRuleStud" : q.rounds <= 2 ? "flRuleSingleDraw" : "flRuleDraw";
  const levels = q.actions.filter((a) => a.level);
  let why: string;
  if (q.answer === "cap") why = fill(t("flWhyCap"), { cap: String(q.cap) });
  else if (q.ask === "complete") why = fill(t("flWhyComplete"), { bringIn: q.stakes.bringIn ?? 0, answer: q.answer });
  else if (q.ask === "bet") why = fill(t("flWhyBet"), { unit: q.unit });
  else why = fill(t("flWhyRaise"), { bet: q.currentBet, unit: q.unit, answer: q.answer, n: String(q.bets + 1) });
  return (
    <div className="space-y-3">
      <SlipNote slip={fixedLimitSlip(q, a.value)} value={a.value} />
      <p className="font-semibold">{fill(t(big ? "flUnitBig" : "flUnitSmall"), { round: roundName(t, q), unit: q.unit, small: q.stakes.small })}</p>
      <p className="text-sm">{t(rule)}</p>
      <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("flCountTitle")}>
        <h3 className="mb-1.5 font-bold text-felt-800">{t("flCountTitle")}</h3>
        {levels.length === 0 ? (
          <p className="text-sm text-felt-950/70">{t("flNoBetYet")}</p>
        ) : (
          <ol className="space-y-1 text-[15px]">
            {levels.map((a) => (
              <li key={`${a.seat}-${a.level}`} className="flex justify-between gap-3">
                <span>
                  <b className="mr-1.5 text-felt-800">{fill(t("flLevel"), { n: String(a.level) })}</b>
                  {flSeatName(t, q, a.seat)}
                </span>
                <span className="tabular font-semibold">{stepText(t, a)}</span>
              </li>
            ))}
          </ol>
        )}
        {q.family !== "stud" && q.round === 0 && <p className="mt-1.5 text-sm text-felt-950/70">{t("flCountBB")}</p>}
        {q.family === "stud" && q.round === 0 && <p className="mt-1.5 text-sm text-felt-950/70">{t("flCountBringIn")}</p>}
      </section>
      <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm font-semibold">{why}</p>
      <p className="text-sm text-felt-950/70">{t("flRuleSource")}</p>
    </div>
  );
}

function Verdict({ q, a }: { q: FLQuestion; a: FLAnswer }) {
  const { t } = useI18n();
  const ok = fixedLimitPoints(q, a) === 1;
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {t("answer")}: <b>{q.answer === "cap" ? t("flCap") : formatAmount(q.answer)}</b>
      {!ok && (
        <>
          {" "}
          · {t("myAnswer")}: {answerText(t, a.value)}
        </>
      )}
    </Feedback>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: FLQuestion; a: FLAnswer; onChange: (a: FLAnswer) => void }) {
  const { t } = useI18n();
  const [entry, setEntry] = useState("");
  const [ready, setReady] = useState(false);
  const done = a.value !== null;
  // The blinds are up before anyone acts, so the replay starts after them.
  const replay = useReplay(q.actions.length, done, REPLAY_MS, q.actions.filter((s) => s.kind === "post").length, ready);
  return (
    <>
      <Question q={q} done={done} />
      <Beside done={done} table={<FLTable q={q} shown={replay.shown} reveal={done} onReady={() => setReady(true)} />}>
        {done ? (
          <Verdict q={q} a={a} />
        ) : replay.replaying ? (
          <PadRoom onSkip={replay.skip} />
        ) : (
          // The cap rides in the pinned pad, beside the amount, so the pad is no taller for it.
          <NumPad
            value={entry}
            onChange={setEntry}
            label={t("flAmountLabel")}
            onSubmit={() => onChange({ value: Number(entry) })}
            compact
            beside={
              <button type="button" className="btn-ghost min-h-11 flex-1 px-2 text-[15px]" onClick={() => onChange({ value: "cap" })}>
                {t("flCap")}
              </button>
            }
          />
        )}
      </Beside>
      {done && <DockRoom />}
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: FLQuestion; a: FLAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Question q={q} done />
      <div className="flex min-h-[min(48dvh,30rem)] flex-[1000] flex-col flat:min-h-44">
        <FLTable q={q} shown={q.actions.length} reveal />
      </div>
      <div className="mt-2 space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <FixedLimitExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const fixedLimitUI: DrillUI<FLQuestion, FLAnswer> = {
  table3D: true,
  pointRule: "onePointEach",
  begin: startFixedLimit,
  isDone: (_q, a) => a.value !== null,
  points: fixedLimitPoints,
  possible: () => 1,
  tag: fixedLimitType,
  Play,
  Review,
};

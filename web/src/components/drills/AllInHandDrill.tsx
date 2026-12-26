"use client";

import { useEffect, useRef, useState } from "react";
import { useAutoExplain } from "@/lib/drillPause";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { advance, AH_POINTS, allInHandMarks, allInHandPoints, canChoosePot, choosePot, isSplit, potAt, startAllInHand, stepAnswered, stepRight, type AllInHandAnswer, type AllInHandMarks, type AllInHandQuestion, type AwardAnswer } from "@/drills/allInHand/allInHand";
import { formatAmount } from "../NumPad";
import { fillText, potName, seatLabel } from "../PotBreakdown";
import { Dock } from "../Dock";
import { ExplainSheet } from "../ExplainSheet";
import { IconChevron, IconInfo } from "../Icons";
import { PayoutExplain, PayoutPlay } from "./PayoutDrill";
import { ShowdownExplain, ShowdownMarks, ShowdownPlay, ShowdownTable, type PotSeats } from "./ShowdownDrill";
import { Compare, PotBuilder, SidePotExplain } from "./SidePotDrill";
import { Task } from "./Task";
import type { DrillUI } from "./types";

type PlayProps = { spec: VariantSpec; q: AllInHandQuestion; a: AllInHandAnswer; onChange: (a: AllInHandAnswer) => void };

/** Pots in the order they are listed: the last side pot first, the main pot at the end. The dealer may take any first. */
const awardOrder = (q: AllInHandQuestion) => q.payouts.map((_, k) => k).reverse();
const potSeats = (q: AllInHandQuestion, pot: number): PotSeats => ({
  eligible: q.bets.result.pots[pot].eligible,
  folded: q.bets.seats.flatMap((s, seat) => (s.role === "fold" ? [seat] : [])),
});

/** The table above the keypad, with the line of steps over it. */
const POTS_FIT = "max-sm:[&_section]:max-h-[max(min(27dvh,calc(100dvh-31rem)),calc(100dvh-39.5rem))]";

/** Where the hand is: build the pots, each pot (tap one to award it first), settle. */
function Steps({ q, a, onChange }: Omit<PlayProps, "spec">) {
  const { t } = useI18n();
  const list = useRef<HTMLOListElement>(null);
  const order = awardOrder(q);
  const names = [t("ahStepPots"), ...order.map((k) => potName(t, k)), t("ahStepSettle")];
  const at = a.stage === "pots" ? 0 : a.stage === "award" ? 1 + order.indexOf(potAt(a)) : names.length - 1;
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [at]);
  const awarding = a.stage === "award";
  const choose = canChoosePot(q, a);
  return (
    <ol ref={list} aria-label={t("ahSteps")} className="mb-2 flex shrink-0 gap-1 overflow-x-auto text-[11px] font-bold leading-none">
      {names.map((name, i) => {
        const pot = order[i - 1];
        const done = pot === undefined ? i < at : a.awards[pot].seen;
        const look = `flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 ${awarding ? "min-h-11" : "py-1.5"} ${i === at ? "bg-gold-400 text-felt-950" : done ? "bg-win/20 text-win" : "bg-white/10 text-white/70"}`;
        const label = (
          <>
            {done && <span aria-hidden>✓</span>}
            {name}
            {i === at && awarding && <span className="tabular">{formatAmount(q.payouts[potAt(a)].pot)}</span>}
          </>
        );
        return (
          <li key={i} aria-current={i === at ? "step" : undefined} className="flex flex-1">
            {awarding && pot !== undefined && !done ? (
              <button type="button" disabled={!choose} aria-pressed={i === at} className={`${look} ${choose && i !== at ? "ring-1 ring-inset ring-white/40" : ""}`} onClick={() => onChange(choosePot(q, a, pot))}>
                {label}
              </button>
            ) : (
              <span className={look}>{label}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** "사이드팟 1 8,000 → 3번", for a pot already awarded. */
function PotLine({ q, pot }: { q: AllInHandQuestion; pot: number }) {
  const { t } = useI18n();
  const { winners, pot: amount } = q.payouts[pot];
  return <>{fillText(t("ahWhole"), { pot: potName(t, pot), amount, player: winners.map((w) => seatLabel(t, w)).join(", ") })}</>;
}

/** One pot: its winners, then (when it is split) its chips. */
function Award({ spec, q, a, onChange, pot }: PlayProps & { pot: number }) {
  const { t } = useI18n();
  const award = a.awards[pot];
  const set = (next: Partial<AwardAnswer>) => onChange({ ...a, awards: a.awards.map((w, k) => (k === pot ? { ...w, ...next } : w)) });
  if (award.payout) return <PayoutPlay key={`cut${pot}`} q={q.payouts[pot]} a={award.payout} onChange={(payout) => set({ payout })} />;
  const answered = stepAnswered(q, a);
  const finished = awardOrder(q).filter((k) => a.awards[k].seen);
  return (
    <>
      {canChoosePot(q, a) && a.awards.filter((w) => !w.seen).length > 1 && <p className="mb-2 text-center text-xs text-white/70">{t("ahAnyOrder")}</p>}
      {!answered && finished.length > 0 && (
        <p className="tabular mb-2 text-center text-xs font-semibold text-white/70">
          {t("ahFinished")}: {finished.map((k, i) => <span key={k}>{i > 0 && " · "}<PotLine q={q} pot={k} /></span>)}
        </p>
      )}
      <ShowdownPlay key={`win${pot}`} spec={spec} q={q.showdowns[pot]} a={award.winners} onChange={(winners) => set({ winners })} only={potSeats(q, pot)} />
      {answered && (
        <p className="tabular mt-2 text-center text-base font-extrabold text-gold-200">
          {isSplit(q, pot) ? fillText(t("ahCutNext"), { pot: potName(t, pot), amount: q.payouts[pot].pot }) : <PotLine q={q} pot={pot} />}
        </p>
      )}
    </>
  );
}

const MARKS: [keyof AllInHandMarks, MessageKey][] = [
  ["amounts", "ahMarkAmounts"],
  ["eligible", "ahMarkEligible"],
  ["winners", "ahMarkWinners"],
  ["chips", "ahMarkChips"],
];

/** The end of the hand: the four points, and what every seat put in and takes back. */
function Settlement({ q, a }: { q: AllInHandQuestion; a: AllInHandAnswer }) {
  const { t } = useI18n();
  const marks = allInHandMarks(q, a);
  const { returned } = q.bets.result;
  const total = q.bets.result.total;
  /** Where a seat's chips came from: "메인팟 5,000", "반환 3,000". */
  const parts = (seat: number) =>
    [
      ...q.payouts.flatMap((p, k) => (p.split.amounts[seat] ? [`${potName(t, k)} ${formatAmount(p.split.amounts[seat])}`] : [])),
      ...(returned?.seat === seat ? [`${t("ahReturned")} ${formatAmount(returned.amount)}`] : []),
    ];
  return (
    <>
      <ul data-verdict className="mb-3 grid grid-cols-4 gap-1.5">
        {MARKS.map(([key, label]) => (
          <li key={key} className={`rounded-xl border px-1 py-2 text-center text-xs font-extrabold ${marks[key] ? "border-win/50 bg-win/10 text-win" : "border-lose/50 bg-lose/10 text-red-200"}`}>
            <span aria-hidden className="block text-lg leading-none">{marks[key] ? "✓" : "✗"}</span>
            {t(label)}
            <span className="sr-only">: {t(marks[key] ? "correctTitle" : "wrongTitle")}</span>
          </li>
        ))}
      </ul>
      <table className="panel tabular w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-xs text-white/70">
            <th scope="col" className="px-3 pb-1 pt-2.5 text-left">{t("ahSeat")}</th>
            <th scope="col" className="px-2 pb-1 pt-2.5 text-right">{t("ahPutIn")}</th>
            <th scope="col" className="px-3 pb-1 pt-2.5 text-right">{t("ahFinal")}</th>
          </tr>
        </thead>
        <tbody>
          {q.finals.map((amount, seat) => (
            <tr key={seat} className="[&>*]:border-t [&>*]:border-white/10">
              <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-extrabold">{seatLabel(t, seat)}</th>
              <td className="px-2 py-2 text-right text-white/75">{formatAmount(q.bets.seats[seat].amount)}</td>
              <td className="px-3 py-2 text-right">
                <b className={`text-base ${amount ? "text-gold-200" : "text-white/50"}`}>{formatAmount(amount)}</b>
                {parts(seat).map((p) => (
                  <span key={p} className="block text-xs text-white/70">{p}</span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-bold [&>*]:border-t [&>*]:border-white/25">
            <th scope="row" className="px-3 py-2 text-left">{t("ahTotal")}</th>
            <td className="px-2 py-2 text-right">{formatAmount(total)}</td>
            <td className="px-3 py-2 text-right">{formatAmount(total)}</td>
          </tr>
        </tfoot>
      </table>
    </>
  );
}

function Play({ spec, q, a, onChange }: PlayProps) {
  const { t } = useI18n();
  const pot = a.stage === "award" ? potAt(a) : -1;
  const answered = stepAnswered(q, a);
  const step = `${a.stage}${pot}${pot >= 0 && a.awards[pot].payout ? "cut" : ""}`;
  // A new step starts at the top of the page; its result comes up at the bottom, under the table.
  const shown = useRef(`${step}:false`);
  useEffect(() => {
    const now = `${step}:${answered}`;
    if (shown.current === now) return;
    shown.current = now;
    window.scrollTo(0, answered && a.stage !== "settle" ? document.documentElement.scrollHeight : 0);
  }, [step, answered, a.stage]);
  return (
    <>
      {/* The runner reads out finished questions only; each step's verdict is read out here. */}
      <p aria-live="polite" className="sr-only">
        {answered && a.stage !== "settle" && t(stepRight(q, a) ? "correctTitle" : "wrongTitle")}
      </p>
      <Steps q={q} a={a} onChange={onChange} />
      {a.stage === "pots" ? (
        <PotBuilder q={q.bets} a={a.pots} button={q.button} fit={POTS_FIT} onChange={(pots) => onChange({ ...a, pots })} />
      ) : pot >= 0 ? (
        <Award spec={spec} q={q} a={a} onChange={onChange} pot={pot} />
      ) : (
        <>
          <Task ask={t("ahSettleAsk")} />
          <Settlement q={q} a={a} />
        </>
      )}
      {answered && (
        <Dock>
          <button key={step} type="button" className="btn-primary min-h-12 w-full" onClick={() => onChange(advance(q, a))} autoFocus>
            {t(a.stage === "settle" ? "confirm" : "ahContinue")} <IconChevron className="h-4 w-4" />
          </button>
        </Dock>
      )}
    </>
  );
}

function Explain({ q }: { q: AllInHandQuestion }) {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-base font-extrabold">{t("ahStepPots")}</h3>
        <SidePotExplain q={q.bets} />
      </section>
      {awardOrder(q).map((k) => (
        <section key={k} className="space-y-3 border-t border-felt-950/10 pt-4">
          <h3 className="tabular text-base font-extrabold">
            <PotLine q={q} pot={k} />
          </h3>
          <ShowdownExplain q={q.showdowns[k]} payout={false} />
          {isSplit(q, k) && <PayoutExplain q={q.payouts[k]} />}
        </section>
      ))}
    </div>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: AllInHandQuestion; a: AllInHandAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Settlement q={q} a={a} />
      <button type="button" className="btn-gold mx-auto my-3 flex min-h-11" onClick={() => setOpen(true)}>
        <IconInfo className="h-4 w-4" /> {t("explanation")}
      </button>
      <Compare q={q.bets} a={a.pots} />
      {awardOrder(q).map((k) => {
        const { payout, winners } = a.awards[k];
        return (
          <section key={k} className="mt-4 space-y-2">
            <h3 className="tabular text-center font-extrabold text-gold-200">
              <PotLine q={q} pot={k} />
            </h3>
            <ShowdownTable spec={spec} q={q.showdowns[k]} a={winners} reveal only={potSeats(q, k)} />
            <ShowdownMarks q={q.showdowns[k]} a={winners} />
            {payout && (
              <p className="tabular text-center text-sm text-white/85">
                {t("ahMyCut")}: {q.payouts[k].winners.map((w, i) => `${seatLabel(t, w)} ${formatAmount(Number(payout.values[i]))}`).join(" · ")}
              </p>
            )}
          </section>
        );
      })}
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <Explain q={q} />
      </ExplainSheet>
    </>
  );
}

export const allInHandUI: DrillUI<AllInHandQuestion, AllInHandAnswer> = {
  pointRule: "allInHandPointRule",
  begin: startAllInHand,
  isDone: (_q, a) => a.stage === "done",
  points: allInHandPoints,
  possible: () => AH_POINTS,
  Play,
  Review,
};

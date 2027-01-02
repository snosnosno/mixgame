"use client";

import { bringInType } from "@/drills/questionTypes";
import { DockRoom } from "../Dock";
import { MyAnswer, MyTag } from "./SlipNote";
import { useAutoExplain } from "@/lib/drillPause";
import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { prettyCard } from "@/poker/core/cards";
import { describeShowing } from "@/poker/eval/describe";
import { compareShowing, showing } from "@/poker/stud";
import { bringInPoints, startBringIn, type BringInAnswer, type BringInQuestion } from "@/drills/bringIn/bringIn";
import { bringInSlip } from "@/drills/pickSlip";
import { bringInCards } from "@/dealing/quiz/drillCards";
import { Feedback, type TileState } from "../Table";
import { QuizTable } from "../quiz/QuizTable";
import { InPlace } from "../quiz/InPlace";
import { seatLabel } from "../PotBreakdown";
import { ExplainSheet } from "../ExplainSheet";
import { IconInfo } from "../Icons";
import { Task } from "./Task";
import { useNumberKeys } from "./useNumberKeys";
import type { DrillUI } from "./types";

const STREET_KEYS: Record<BringInQuestion["street"], MessageKey> = { 3: "street3", 4: "street4", 5: "street5", 6: "street6", 7: "street7" };

const fillText = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

function useName() {
  const { t } = useI18n();
  return (seat: number) => seatLabel(t, seat);
}

function tileState(q: BringInQuestion, a: BringInAnswer, seat: number): TileState {
  if (a.pick === null) return "idle";
  if (seat === a.pick) return seat === q.result.seat ? "correct" : "wrong";
  return seat === q.result.seat ? "answer" : "idle";
}

/** The street on the table: each hand with its face-up cards, folded seats without any. */
function Seats({ q, a, onPick, className }: { q: BringInQuestion; a: BringInAnswer; onPick?: (seat: number) => void; className: string }) {
  const { t } = useI18n();
  const cards = useMemo(() => bringInCards(q), [q]);
  const picked = useMemo(() => (a.pick === null ? [] : [a.pick]), [a.pick]);
  // Answered: the cards of the first to act stay lit.
  const lit = useMemo(() => (a.pick === null ? null : q.up[q.result.seat]), [q, a.pick]);
  const seats = q.up.map((up, seat) => ({ state: tileState(q, a, seat), off: !up, badge: !up && <span className="text-xs font-bold text-white/80">{t("biFolded")}</span> }));
  return <QuizTable cards={cards} seats={seats} lifted={picked} lit={lit} titles={[]} asking={!!onPick} onSeat={onPick} className={className} />;
}

function Ask({ q, done }: { q: BringInQuestion; done: boolean }) {
  const { t } = useI18n();
  return <Task note={t(STREET_KEYS[q.street])} ask={t(q.street === 3 ? "biAskBringIn" : "biAskFirst")} how={done ? undefined : t("howBringIn")} />;
}

function Verdict({ q, a }: { q: BringInQuestion; a: BringInAnswer }) {
  const { t, lang } = useI18n();
  const name = useName();
  const ok = bringInPoints(q, a) === 1;
  // 3rd street is decided by one card; later streets by the hand showing (the card only breaks a tie).
  const low = q.dir === "low";
  const up = q.up[q.result.seat]!;
  const why =
    q.street === 3 ? prettyCard(q.result.card) : `${describeShowing(showing(up, low), low, lang)}${q.result.tied.length > 1 ? ` · ${prettyCard(q.result.card)}` : ""}`;
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {t("answer")}: <b>{name(q.result.seat)}</b> ({why})
    </Feedback>
  );
}

/** Why that seat: the rule for the street, each live seat's face-up hand in order, and the suit tie-break. */
export function BringInExplain({ q, a }: { q: BringInQuestion; a: BringInAnswer }) {
  const { t, lang } = useI18n();
  const name = useName();
  const low = q.dir === "low";
  const bring = q.street === 3;
  const rule: MessageKey = bring ? (low ? "biRuleRazz3" : "biRuleStud3") : low ? "biRuleRazzUp" : "biRuleStudUp";
  const live = q.up.flatMap((c, seat) => (c ? [{ seat, c, s: showing(c, low) }] : []));
  // First to act at the top, then the rest in the same order (by hand, then the deciding card).
  const order = [...live].sort((x, y) => (x.seat === q.result.seat ? -1 : y.seat === q.result.seat ? 1 : bring ? 0 : compareShowing(y.s, x.s, q.dir)));
  const tied = q.result.tied.length > 1;
  const slip = bringInSlip(q, a.pick);
  const tieKey: MessageKey = bring ? (low ? "biTieRazz3" : "biTieStud3") : low ? "biTieRazz" : "biTieHigh";
  return (
    <div className="space-y-3">
      {slip && (
        <MyAnswer title={`${t("myAnswer")} · ${name(a.pick!)}`}>
          <p>{t(`biSlip_${slip}`)}</p>
        </MyAnswer>
      )}
      <p className="font-semibold">{t(rule)}</p>
      {q.street === 7 && <p className="text-sm">{t("biRule7")}</p>}
      <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("biShowingTitle")}>
        <h3 className="mb-1.5 font-bold text-felt-800">{t("biShowingTitle")}</h3>
        <ol className="space-y-1 text-[15px]">
          {order.map((x) => (
            <li key={x.seat} className={`flex justify-between gap-3 ${x.seat === q.result.seat ? "font-bold text-felt-800" : ""}`}>
              <span>
                {name(x.seat)} {x.seat === q.result.seat && "←"}
                {x.seat === a.pick && x.seat !== q.result.seat && <MyTag />}
              </span>
              <span className="tabular">
                {x.c.map(prettyCard).join(" ")}
                {!bring && <span className="ml-2 text-felt-950/60">{describeShowing(x.s, low, lang)}</span>}
              </span>
            </li>
          ))}
        </ol>
      </section>
      {tied && (
        <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm">
          {fillText(t(tieKey), { players: q.result.tied.map(name).join(", "), card: prettyCard(q.result.card) })}
        </p>
      )}
      <p className="text-sm text-felt-950/70">{t("suitOrderNote")}</p>
      <p className="text-sm text-felt-950/70">{t("biRuleSource")}</p>
    </div>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: BringInQuestion; a: BringInAnswer; onChange: (a: BringInAnswer) => void }) {
  const done = a.pick !== null;
  useNumberKeys();
  return (
    <>
      <InPlace done={done} ask={<Ask q={q} done={false} />} verdict={<Verdict q={q} a={a} />} />
      <Seats q={q} a={a} onPick={done ? undefined : (seat) => onChange({ pick: seat })} className="min-h-56 flex-[1000] flat:min-h-44" />
      <DockRoom aside />
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: BringInQuestion; a: BringInAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Ask q={q} done />
      <Seats q={q} a={a} className="min-h-[min(54dvh,32rem)] flex-[1000] flat:min-h-44" />
      <div className="mt-3 space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <BringInExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const bringInUI: DrillUI<BringInQuestion, BringInAnswer> = {
  table3D: true,
  pointRule: "onePointEach",
  begin: startBringIn,
  isDone: (_q, a) => a.pick !== null,
  points: bringInPoints,
  possible: () => 1,
  tag: bringInType,
  Play,
  Review,
};

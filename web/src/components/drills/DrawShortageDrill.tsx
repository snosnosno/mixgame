"use client";

import { drawShortageType } from "@/drills/questionTypes";
import { Dock, DockRoom } from "../Dock";
import { useAutoExplain } from "@/lib/drillPause";
import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { seatPositions } from "@/drills/noLimit/table";
import {
  DRAW_SHORTAGE_ACTIONS,
  drawShortagePoints,
  shortagePool,
  startDrawShortage,
  type DrawShortageAction,
  type DrawShortageAnswer,
  type DrawShortageQuestion,
} from "@/drills/drawShortage/drawShortage";
import { shortageSlip } from "@/drills/pickSlip";
import { drawShortageCards } from "@/dealing/quiz/drillCards";
import { QuizTable, type QuizSeat } from "../quiz/QuizTable";
import { InPlace } from "../quiz/InPlace";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { drawRoundName, fillAmounts as fill } from "./SceneTable";
import { MyAnswer } from "./SlipNote";
import { Task } from "./Task";
import { useNumberKeys } from "./useNumberKeys";
import type { DrillUI } from "./types";

const NOBODY: readonly number[] = [];
const ACTION_KEY: Record<DrawShortageAction, MessageKey> = { normal: "dsNormal", burns: "dsBurns", muck: "dsMuck" };

function ShortageChoices<A extends string>({ actions, labels, answer, pick, onPick }: { actions: readonly A[]; labels: Record<A, MessageKey>; answer: A; pick: A | null; onPick?: (x: A) => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-2 flat:grid-cols-1">
      {actions.map((x, i) => {
        const done = pick !== null;
        const tone = !done ? "border-transparent bg-white/[0.07] hover:border-gold-400/60" : x === answer ? "border-win bg-win/15" : x === pick ? "border-lose bg-lose/15" : "border-transparent opacity-60";
        return (
          <button key={x} type="button" disabled={!onPick} data-key={i + 1} onClick={() => onPick?.(x)} className={`min-h-14 rounded-xl last:odd:col-span-2 flat:col-span-1! flat:min-h-12 border-[1.5px] bg-felt-950/40 px-3 py-2 text-left text-[14px] font-semibold leading-snug transition ${tone}`}>
            {t(labels[x])}
          </button>
        );
      })}
    </div>
  );
}

/** The table with this draw's discards already thrown away; once answered, after the draw is dealt. */
function ShortageTable({ q, after, className }: { q: DrawShortageQuestion; after: boolean; className: string }) {
  const { t } = useI18n();
  const cards = useMemo(() => drawShortageCards(q, after), [q, after]);
  const { stub, burns, muck } = cards.round!;
  const names = seatPositions(q.seats.length);
  const seats: QuizSeat[] = q.seats.map((s, i) => {
    const n = s.draws[q.draw - 1] ?? 0;
    return { name: names[i], state: "idle", caption: s.folded ? <span className="text-white/70">{t("dsFolded")}</span> : <span className="text-gold-200">{n === 0 ? t("drawPat") : fill(t("dsDraws"), { n })}</span> };
  });
  const pile = (name: MessageKey, n: number) => (
    <>
      {t(name)} <span className="text-gold-200">{fill(t("csCount"), { n })}</span>
    </>
  );
  return (
    <section aria-label={t("csHand")} className={`flex flex-col ${className}`}>
      <QuizTable
        cards={cards}
        seats={seats}
        lifted={NOBODY}
        lit={null}
        titles={[]}
        note={drawRoundName(t, q.draw)}
        // The stub is counted by the player: its number comes with the answer.
        piles={{ stub: after ? pile("csStub", stub) : t("csStub"), burns: pile("csBurns", burns), muck: pile("csMuckPile", muck) }}
        asking={false}
        className="flex-1"
      />
    </section>
  );
}

/** What is needed, then each pile added in order until there is enough. */
export function DrawShortageExplain({ q, a }: { q: DrawShortageQuestion; a: DrawShortageAnswer }) {
  const { t } = useI18n();
  const asked = q.seats.filter((s) => !s.folded).map((s) => s.draws[q.draw - 1]).filter((n) => n > 0);
  const total = q.need + 1;
  const { stub, burns, muck } = q;
  const slip = shortageSlip(q, a.pick);
  // The pile the note counts: what was enough already, or what was picked.
  const from = slip && (slip.pool === stub ? "normal" : "burns");
  const lines = [
    fill(t("dsWhyNeed"), { sum: `(${asked.join(" + ")})`, total }),
    fill(t("dsWhyStub"), { stub }),
    ...(q.answer === "normal" ? [] : [fill(t("dsWhyBurns"), { stub, burns, pool: stub + burns })]),
    ...(q.answer === "muck" ? [fill(t("dsWhyMuck"), { stub, burns, muck, pool: stub + burns + muck })] : []),
  ];
  return (
    <div className="space-y-3">
      {slip && a.pick && (
        <MyAnswer title={`${t("myAnswer")} · ${t(ACTION_KEY[a.pick])}`}>
          <p>{fill(t(`dsSlip_${slip.kind}`), { from: t(`dsFrom_${from!}`), pool: slip.pool, total, need: q.need })}</p>
        </MyAnswer>
      )}
      <ol className="space-y-2">
        {lines.map((l, i) => (
          <li key={l} className="flex gap-2">
            <span className="tabular mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-felt-700/15 text-xs font-bold text-felt-800">{i + 1}</span>
            <span className="tabular">{l}</span>
          </li>
        ))}
      </ol>
      <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm font-semibold">{fill(t(q.answer === "normal" ? "dsWhyNormal" : "dsWhyScramble"), { pool: shortagePool(q), total })}</p>
      <p className="text-sm">{t("dsRule")}</p>
      <p className="text-sm text-felt-950/70">{t("dsRuleSource")}</p>
    </div>
  );
}

function Verdict({ q, a }: { q: DrawShortageQuestion; a: DrawShortageAnswer }) {
  const { t } = useI18n();
  const ok = drawShortagePoints(q, a) === 1;
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      <span className="block">{fill(t("dsSummary"), { stub: q.stub, need: q.need })}</span>
      <span className="block">{t(ACTION_KEY[q.answer])}</span>
      <span className="block">{fill(t("dsAfter"), { need: q.need, left: shortagePool(q) - 1 - q.need })}</span>
    </Feedback>
  );
}

function Ask({ q, done }: { q: DrawShortageQuestion; done: boolean }) {
  const { t } = useI18n();
  return <Task ask={fill(t("dsAsk"), { round: drawRoundName(t, q.draw) })} how={done ? undefined : t("dsLook")} />;
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: DrawShortageQuestion; a: DrawShortageAnswer; onChange: (a: DrawShortageAnswer) => void }) {
  const done = a.pick !== null;
  useNumberKeys();
  return (
    <>
      <InPlace done={done} ask={<Ask q={q} done={false} />} verdict={<Verdict q={q} a={a} />} />
      <ShortageTable q={q} after={done} className="min-h-60 flex-[1000] flat:min-h-40" />
      {done ? (
        <DockRoom aside />
      ) : (
        <Dock aside>
          <ShortageChoices actions={DRAW_SHORTAGE_ACTIONS} labels={ACTION_KEY} answer={q.answer} pick={a.pick} onPick={(pick) => onChange({ pick })} />
        </Dock>
      )}
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: DrawShortageQuestion; a: DrawShortageAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Ask q={q} done />
      <ShortageTable q={q} after={false} className="mb-3 min-h-[min(48dvh,30rem)] flex-[1000] flat:min-h-44" />
      <ShortageChoices actions={DRAW_SHORTAGE_ACTIONS} labels={ACTION_KEY} answer={q.answer} pick={a.pick} />
      <div className="mx-auto mt-3 w-full max-w-md space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <DrawShortageExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const drawShortageUI: DrillUI<DrawShortageQuestion, DrawShortageAnswer> = {
  table3D: true,
  pointRule: "onePointEach",
  begin: startDrawShortage,
  isDone: (_q, a) => a.pick !== null,
  points: drawShortagePoints,
  possible: () => 1,
  tag: drawShortageType,
  Play,
  Review,
};

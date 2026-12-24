"use client";

import { Dock } from "../Dock";
import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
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
import { buttonSeat } from "@/drills/showdownOrder/showdownOrder";
import { useSeatCardWidth } from "@/lib/useCardWidth";
import { BetTable, type BetTableSeat } from "../BetTable";
import { CardBack } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { drawRoundName, fillAmounts as fill } from "./SceneTable";
import { Task } from "./Task";
import type { DrillUI } from "./types";

const ACTION_KEY: Record<DrawShortageAction, MessageKey> = { normal: "dsNormal", burns: "dsBurns", muck: "dsMuck" };

/** A pile in the middle: name on top, the cards (spread in fives when they are to be counted), a count once known. */
function Pile({ name, count, spread, show, width, children }: { name: string; count: number; spread?: boolean; show: boolean; width: number; children?: React.ReactNode }) {
  const { t } = useI18n();
  const scale = width / 15;
  const step = (spread ? Math.max(3, Math.min(6, 110 / Math.max(1, count))) : 1.5) * scale;
  const shown = spread ? count : Math.min(count, 6);
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-white/75">{name}</span>
      <span className="flex items-end" style={{ height: width * 1.4 }} aria-hidden>
        {children ??
          Array.from({ length: shown }, (_, k) => (
            <CardBack key={k} width={width} style={{ marginLeft: k === 0 ? 0 : (spread && k % 5 === 0 ? step * 2.2 : step) - width, transform: spread ? undefined : `rotate(${(k % 3) * 9 - 9}deg)` }} />
          ))}
      </span>
      <span className={`tabular text-[10px] font-bold ${show ? "text-gold-200" : "text-transparent"}`}>{fill(t("csCount"), { n: count })}</span>
    </div>
  );
}

function ShortageChoices<A extends string>({ actions, labels, answer, pick, onPick }: { actions: readonly A[]; labels: Record<A, MessageKey>; answer: A; pick: A | null; onPick?: (x: A) => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-2 flat:max-w-none flat:grid-cols-3">
      {actions.map((x) => {
        const done = pick !== null;
        const tone = !done ? "border-white/15 hover:border-gold-400/60" : x === answer ? "border-win bg-win/15" : x === pick ? "border-lose bg-lose/15" : "border-white/10 opacity-60";
        return (
          <button key={x} type="button" disabled={!onPick} onClick={() => onPick?.(x)} className={`min-h-14 rounded-xl last:odd:col-span-2 flat:col-span-1! border-[1.5px] bg-felt-950/40 px-3 py-2 text-left text-[14px] font-semibold leading-snug transition ${tone}`}>
            {t(labels[x])}
          </button>
        );
      })}
    </div>
  );
}

/** The table with this draw's discards already thrown away; once answered, after the draw is dealt. */
function ShortageTable({ q, after }: { q: DrawShortageQuestion; after: boolean }) {
  const { t } = useI18n();
  const cardWidth = useSeatCardWidth(true);
  const names = seatPositions(q.seats.length);
  const seats: BetTableSeat[] = q.seats.map((s, i) => {
    const n = s.draws[q.draw - 1] ?? 0;
    const held = after ? q.hold : q.hold - n;
    return {
      position: names[i],
      bet: 0,
      folded: s.folded,
      cards: s.folded ? undefined : (
        <span className="mt-0.5 flex justify-center" style={{ height: cardWidth * 1.4 }} aria-hidden>
          {Array.from({ length: held }, (_, k) => (
            <CardBack key={k} width={cardWidth} className={k >= q.hold - n ? "animate-pop" : ""} style={{ marginLeft: k === 0 ? 0 : -cardWidth * 0.45 }} />
          ))}
        </span>
      ),
      status: s.folded ? <span className="text-white/80">{t("dsFolded")}</span> : <span className="mt-0.5 block text-gold-200">{n === 0 ? t("drawPat") : fill(t("dsDraws"), { n })}</span>,
    };
  });
  const width = Math.round(cardWidth * 0.8);
  const scrambled = after && q.answer !== "normal";
  return (
    <BetTable
      seats={seats}
      button={buttonSeat(q.seats.length)}
      large
      label={t("csHand")}
      dealerLabel={t("dealer")}
      center={
        <div className="flex flex-col items-center gap-1">
          <span className="text-[11px] font-extrabold tracking-[0.12em] text-white/85">{drawRoundName(t, q.draw)}</span>
          <div className="flex items-end gap-2.5">
            <Pile name={t("csStub")} count={after ? shortagePool(q) - 1 - q.need : q.stub} spread show={after} width={width} />
            <Pile name={t("csBurns")} count={scrambled ? 1 : after ? q.burns + 1 : q.burns} show width={width} />
            <Pile name={t("csMuckPile")} count={after && q.answer === "muck" ? 0 : q.muck} show width={width} />
          </div>
        </div>
      }
    />
  );
}

/** What is needed, then each pile added in order until there is enough. */
export function DrawShortageExplain({ q }: { q: DrawShortageQuestion }) {
  const { t } = useI18n();
  const asked = q.seats.filter((s) => !s.folded).map((s) => s.draws[q.draw - 1]).filter((n) => n > 0);
  const total = q.need + 1;
  const { stub, burns, muck } = q;
  const lines = [
    fill(t("dsWhyNeed"), { sum: `(${asked.join(" + ")})`, total }),
    fill(t("dsWhyStub"), { stub }),
    ...(q.answer === "normal" ? [] : [fill(t("dsWhyBurns"), { stub, burns, pool: stub + burns })]),
    ...(q.answer === "muck" ? [fill(t("dsWhyMuck"), { stub, burns, muck, pool: stub + burns + muck })] : []),
  ];
  return (
    <div className="space-y-3">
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
  return (
    <>
      <Ask q={q} done={a.pick !== null} />
      <ShortageTable q={q} after={done} />
      {done && (
        <div className="mx-auto mt-3 w-full max-w-md">
          <Verdict q={q} a={a} />
        </div>
      )}
      <Dock>
        <ShortageChoices actions={DRAW_SHORTAGE_ACTIONS} labels={ACTION_KEY} answer={q.answer} pick={a.pick} onPick={done ? undefined : (pick) => onChange({ pick })} />
      </Dock>
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: DrawShortageQuestion; a: DrawShortageAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Ask q={q} done />
      <ShortageTable q={q} after={false} />
      <ShortageChoices actions={DRAW_SHORTAGE_ACTIONS} labels={ACTION_KEY} answer={q.answer} pick={a.pick} />
      <div className="mx-auto mt-3 w-full max-w-md space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <DrawShortageExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const drawShortageUI: DrillUI<DrawShortageQuestion, DrawShortageAnswer> = {
  pointRule: "onePointEach",
  begin: startDrawShortage,
  isDone: (_q, a) => a.pick !== null,
  points: drawShortagePoints,
  possible: () => 1,
  Play,
  Review,
};

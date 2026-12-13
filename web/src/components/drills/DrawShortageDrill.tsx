"use client";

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
import { Pile, ShortageChoices } from "./CardShortageDrill";
import { drawRoundName, fillAmounts as fill } from "./SceneTable";
import type { DrillUI } from "./types";

const ACTION_KEY: Record<DrawShortageAction, MessageKey> = { normal: "dsNormal", burns: "dsBurns", muck: "dsMuck" };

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

function Ask({ q }: { q: DrawShortageQuestion }) {
  const { t } = useI18n();
  return (
    <div className="mb-3 text-center">
      <p className="text-[17px] font-bold text-gold-200">{fill(t("dsAsk"), { round: drawRoundName(t, q.draw) })}</p>
      <p className="text-sm text-white/70">{t("dsLook")}</p>
    </div>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: DrawShortageQuestion; a: DrawShortageAnswer; onChange: (a: DrawShortageAnswer) => void }) {
  const done = a.pick !== null;
  return (
    <>
      <ShortageTable q={q} after={done} />
      <Ask q={q} />
      <ShortageChoices actions={DRAW_SHORTAGE_ACTIONS} labels={ACTION_KEY} answer={q.answer} pick={a.pick} onPick={done ? undefined : (pick) => onChange({ pick })} />
      {done && (
        <div className="mx-auto mt-3 w-full max-w-md">
          <Verdict q={q} a={a} />
        </div>
      )}
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: DrawShortageQuestion; a: DrawShortageAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <ShortageTable q={q} after={false} />
      <Ask q={q} />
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
  description: "drawShortageDrillDescription",
  pointRule: "onePointEach",
  begin: startDrawShortage,
  isDone: (_q, a) => a.pick !== null,
  points: drawShortagePoints,
  possible: () => 1,
  Play,
  Review,
};

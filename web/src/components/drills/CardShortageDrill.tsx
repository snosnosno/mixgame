"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";
import { FULL_DECK } from "@/poker/core/cards";
import {
  DECK_SIZE,
  foldedOn,
  SHORTAGE_ACTIONS,
  seventhStreet,
  shortagePoints,
  startShortage,
  type ShortageAction,
  type ShortageAnswer,
  type ShortageQuestion,
} from "@/drills/cardShortage/cardShortage";
import { BetTable, type BetTableSeat } from "../BetTable";
import { CardBack, PlayingCard, SeatStudCards } from "../PlayingCard";
import { upCards } from "@/poker/stud";
import { useSeatCardWidth } from "@/lib/useCardWidth";
import { ExplainSheet } from "../ExplainSheet";
import { Feedback } from "../Table";
import { IconInfo } from "../Icons";
import type { DrillUI } from "./types";

const STREETS: MessageKey[] = ["street3", "street4", "street5", "street6", "street7"];
const ACTION_KEY: Record<ShortageAction, MessageKey> = { normal: "csNormal", scramble: "csScramble", muck: "csMuck", community: "csCommunity" };

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

/** The card turned for everyone: any card nobody holds (scenery; the drill is about the count). */
const communityCard = (q: ShortageQuestion) => {
  const held = new Set(q.seats.flatMap((s) => s.cards));
  return FULL_DECK.find((c) => !held.has(c))!;
};

/** A pile in the middle: name on top, the cards (spread in fives when they are to be counted), a count once known. */
export function Pile({ name, count, spread, show, width, children }: { name: string; count: number; spread?: boolean; show: boolean; width: number; children?: React.ReactNode }) {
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

/** The stud table before 7th street (or right after it, once answered). */
function ShortageTable({ q, after }: { q: ShortageQuestion; after: boolean }) {
  const { t } = useI18n();
  const cardWidth = useSeatCardWidth(true);
  const deal = seventhStreet(q);
  const seats: BetTableSeat[] = q.seats.map((s, i) => {
    const folded = s.foldedBefore !== null;
    return {
      position: fill(t("seatN"), { n: i + 1 }),
      bet: 0,
      folded,
      cards: folded ? undefined : <SeatStudCards up={upCards(s.cards)} down7={after && deal.eachGetsOne} fresh7 width={cardWidth} />,
      status: folded ? <span className="text-[10px] text-white/80">{fill(t("csFolded"), { street: t(STREETS[foldedOn(s)!]) })}</span> : undefined,
    };
  });
  const pileWidth = Math.round(cardWidth * 0.8);
  const stubNow = after ? deal.left : q.stub;
  const burnsNow = after ? (q.answer === "normal" ? q.burns + 1 : 1) : q.burns;
  return (
    <BetTable
      seats={seats}
      large
      label={t("csHand")}
      dealerLabel={t("dealer")}
      center={
        <div className="flex flex-col items-center gap-1">
          <span className="text-[11px] font-extrabold tracking-[0.12em] text-white/85">{t(after ? "street7" : "street6")}</span>
          {after && deal.community && (
            <span className="flex flex-col items-center">
              <span className="animate-pop">
                <PlayingCard code={communityCard(q)} width={Math.round(cardWidth * 1.3)} />
              </span>
              <span className="text-[9px] font-bold text-gold-200">{t("csCommunityCard")}</span>
            </span>
          )}
          <div className="flex items-end gap-2.5">
            <Pile name={t("csStub")} count={stubNow} spread show={after} width={pileWidth} />
            <Pile name={t("csBurns")} count={burnsNow} show width={pileWidth} />
            <Pile name={t("csMuckPile")} count={q.muck} show width={pileWidth} />
          </div>
        </div>
      }
    />
  );
}

export function ShortageChoices<A extends string>({ actions, labels, answer, pick, onPick }: { actions: readonly A[]; labels: Record<A, MessageKey>; answer: A; pick: A | null; onPick?: (x: A) => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-2">
      {actions.map((x) => {
        const done = pick !== null;
        const tone = !done ? "border-white/15 hover:border-gold-400/60" : x === answer ? "border-win bg-win/15" : x === pick ? "border-lose bg-lose/15" : "border-white/10 opacity-60";
        return (
          <button key={x} type="button" disabled={!onPick} onClick={() => onPick?.(x)} className={`min-h-14 rounded-xl last:odd:col-span-2 border-[1.5px] bg-felt-950/40 px-3 py-2 text-left text-[14px] font-semibold leading-snug transition ${tone}`}>
            {t(labels[x])}
          </button>
        );
      })}
    </div>
  );
}

/** The count, step by step: cards dealt, burns, the stub, what 7th street needs. */
export function CardShortageExplain({ q }: { q: ShortageQuestion }) {
  const { t } = useI18n();
  const [p3, p4, p5, p6, p7] = q.live;
  const need = p7 + 1;
  const lines = [
    fill(t("csWhyDealt"), { p3, three: 3 * p3, p4, p5, p6, later: p4 + p5 + p6, dealt: q.dealt }),
    fill(t("csWhyBurns"), { burns: q.burns }),
    fill(t("csWhyStub"), { deck: DECK_SIZE, dealt: q.dealt, burns: q.burns, stub: q.stub }),
    fill(t("csWhyNeed"), { p7, need }),
  ];
  const vars = { stub: q.stub, need, pool: q.stub + q.burns, scrambled: q.scrambled, p7 };
  const verdict = fill(t(q.answer === "normal" ? "csWhyNormal" : q.answer === "scramble" ? "csWhyScramble" : "csWhyCommunity"), vars);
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
      <p className="rounded-xl bg-gold-200/30 p-2.5 text-sm font-semibold">{verdict}</p>
      <p className="text-sm">{fill(t("csWhyMuck"), { muck: q.muck })}</p>
      <p className="text-sm text-felt-950/70">{t("csRuleSource")}</p>
    </div>
  );
}

function Verdict({ q, a }: { q: ShortageQuestion; a: ShortageAnswer }) {
  const { t } = useI18n();
  const ok = shortagePoints(q, a) === 1;
  const deal = seventhStreet(q);
  const p7 = q.live[4];
  const after = fill(t(q.answer === "normal" ? "csAfterNormal" : q.answer === "scramble" ? "csAfterScramble" : "csAfterCommunity"), { p7, left: deal.left, stub: q.stub, burns: q.burns });
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      <span className="block">{fill(t("csStubLeft"), { stub: q.stub, p7 })}</span>
      <span className="block">{after}</span>
      {a.pick === "muck" && <span className="block">{fill(t("csWhyMuck"), { muck: q.muck })}</span>}
    </Feedback>
  );
}

function Ask() {
  const { t } = useI18n();
  return (
    <div className="mb-3 text-center">
      <p className="text-[17px] font-bold text-gold-200">{t("csAsk")}</p>
      <p className="text-sm text-white/70">{t("csLook")}</p>
    </div>
  );
}

function Play({ q, a, onChange }: { spec: VariantSpec; q: ShortageQuestion; a: ShortageAnswer; onChange: (a: ShortageAnswer) => void }) {
  const done = a.pick !== null;
  return (
    <>
      <ShortageTable q={q} after={done} />
      <Ask />
      <ShortageChoices actions={SHORTAGE_ACTIONS} labels={ACTION_KEY} answer={q.answer} pick={a.pick} onPick={done ? undefined : (pick) => onChange({ pick })} />
      {done && (
        <div className="mx-auto mt-3 w-full max-w-md">
          <Verdict q={q} a={a} />
        </div>
      )}
    </>
  );
}

function Review({ q, a }: { spec: VariantSpec; q: ShortageQuestion; a: ShortageAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <ShortageTable q={q} after />
      <Ask />
      <ShortageChoices actions={SHORTAGE_ACTIONS} labels={ACTION_KEY} answer={q.answer} pick={a.pick} />
      <div className="mx-auto mt-3 w-full max-w-md space-y-2">
        <Verdict q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <CardShortageExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const cardShortageUI: DrillUI<ShortageQuestion, ShortageAnswer> = {
  description: "cardShortageDrillDescription",
  pointRule: "onePointEach",
  begin: startShortage,
  isDone: (_q, a) => a.pick !== null,
  points: shortagePoints,
  possible: () => 1,
  Play,
  Review,
};

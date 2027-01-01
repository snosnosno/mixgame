"use client";

import { Fragment, useEffect, useRef } from "react";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import type { VariantSpec } from "@/poker/variants/spec";
import { clock, mistakesIn, type StageReport } from "@/dealing/report";
import { halfName } from "@/dealing/cut";
import { highCards, highTitle, rulesOf } from "@/dealing/showdown";
import type { Win } from "@/dealing/winners";
import { cardsInOrder, handTitle } from "@/poker/eval/describe";
import { IconCheck, IconPlay } from "../Icons";
import { formatAmount } from "../NumPad";
import { PlayingCard } from "../PlayingCard";
import { RealSwitch } from "./RealSwitch";
import { ResultRewards, type Rewards } from "../Progress";
import { choreKey, mistakeKey, stageKey } from "./stepKey";

export interface Result {
  /** The game that was dealt. */
  spec: VariantSpec;
  stages: StageReport[];
  ms: number;
  /** Dealt as at a real table. */
  real: boolean;
  /** Who was pushed what, and with which hand. */
  wins: Win[];
  /** The dealer made a right move of their own: the hand goes into the records. */
  byHand: boolean;
}

/** A hand that won: which half, its name and its five cards. */
function WonWith({ tag, name, cards }: { tag: string; name: string; cards: readonly string[] }) {
  return (
    <>
      <span className="text-white/75">{tag ? `${tag} · ${name}` : name}</span>
      <span className="flex w-full gap-1">
        {cards.map((c) => (
          <PlayingCard key={c} code={c} width={38} />
        ))}
      </span>
    </>
  );
}

/** After the hand: what went wrong and why, stage by stage. */
export function HandResult({ result, rewards, busy, onNew, onSetup }: { result: Result; rewards: Rewards | null; busy: boolean; onNew: () => void; onSetup: () => void }) {
  const { t, lang } = useI18n();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const rules = rulesOf(result.spec);
  const mistakes = result.stages.reduce((n, s) => n + mistakesIn(s), 0);
  const pots = [...new Set(result.wins.map((w) => w.pot))];
  const facts = [
    [t("dealResultMistakes"), String(mistakes)],
    [t("dealResultHelped"), String(result.stages.filter((s) => s.helped || s.peeked).length)],
    [t("dealResultTime"), clock(result.ms)],
  ];
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col gap-4 p-5">
      <div className="text-center">
        <h2 ref={title} tabIndex={-1} className="text-2xl font-black tracking-tight outline-none">
          {t("dealResult")}
          {result.real && <span className="ml-2 inline-block rounded-full border border-gold-400/50 px-2.5 py-0.5 align-middle text-sm font-bold text-gold-300">{t("dealReal")}</span>}
        </h2>
        {!result.byHand && <p className="mt-1 break-keep text-sm text-white/75">{t("dealNotSaved")}</p>}
      </div>
      <dl className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-felt-950/40 px-3">
        {pots.map((pot) => (
          <div key={pot} className="grid grid-cols-[3.75rem_1fr] gap-2 py-2.5 text-sm">
            <dt className="font-bold">{fill(t(pot === 0 ? "dealPot" : "dealSide"), { n: pot })}</dt>
            {result.wins
              .filter((w) => w.pot === pot)
              .map((w) => (
                <dd key={`${w.seat}${w.half ?? ""}${w.board ?? ""}`} data-win={w.seat} data-half={w.half} data-board={w.board} className="col-start-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  <span className="font-bold">{fill(t("dealSeat"), { n: w.seat + 1 })}</span>
                  <span className="tabular font-bold text-gold-300">+{formatAmount(w.amount)}</span>
                  {!w.hand && !w.low && <span className="text-white/75">{t("dealAllFolded")}</span>}
                  {[w, ...(w.second ? [w.second] : [])].map((h, i) => {
                    const board = w.second ? i + 1 : w.board;
                    const on = board ? [t(board === 1 ? "dealTop" : "dealBottom")] : [];
                    return (
                      <Fragment key={i}>
                        {h.hand && <WonWith tag={[...on, ...(w.half || h.low ? [t(halfName(result.spec, "high"))] : [])].join(" · ")} name={highTitle(result.spec, h.hand, lang)} cards={highCards(result.spec, h.hand)} />}
                        {h.low && <WonWith tag={[...on, ...(rules.high ? [t(halfName(result.spec, "low"))] : [])].join(" · ")} name={handTitle(rules.low!, h.low, lang)} cards={cardsInOrder(rules.low!, h.low)} />}
                        {h.noLow && <span className="w-full text-white/75">{t("dealNoLow")}</span>}
                      </Fragment>
                    );
                  })}
                </dd>
              ))}
          </div>
        ))}
      </dl>
      <dl className="grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-felt-950/40 py-3 text-center">
        {facts.map(([name, value]) => (
          <div key={name} className="flex flex-col-reverse px-1">
            <dt className="break-keep text-xs text-white/70">{name}</dt>
            <dd className="tabular text-2xl font-extrabold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={onSetup}>
          {t("dealSetup")}
        </button>
        <button type="button" className="btn-primary flex-[1.4]" disabled={busy} onClick={onNew}>
          <IconPlay className="h-4 w-4" /> {t("dealAgain")}
        </button>
      </div>
      {rewards && <ResultRewards {...rewards} />}
      <ol className="divide-y divide-white/10">
        {result.stages.map((s) => (
          <li key={s.stage} className="grid grid-cols-[5.5rem_1fr] gap-3 py-2.5 text-sm">
            <span className="font-bold">{t(stageKey(s.stage))}</span>
            <ul className="space-y-1">
              {s.mistakes.map((m) => (
                <li key={m.why} className="break-keep text-red-200">
                  {fill(t(mistakeKey(m.why, result.spec)), { a: t(halfName(result.spec, "high")) })}
                  {m.count > 1 && <span className="tabular ml-1.5 whitespace-nowrap font-bold">{fill(t("dealTimes"), { n: m.count })}</span>}
                </li>
              ))}
              {s.left?.map((m) => (
                <li key={m.chore} className="break-keep text-[#fde68a]">
                  {t(choreKey(m.chore))}
                  {m.count > 1 && <span className="tabular ml-1.5 whitespace-nowrap font-bold">{fill(t("dealTimes"), { n: m.count })}</span>}
                </li>
              ))}
              {s.spread && (
                <li className="tabular break-keep text-white/75">
                  {fill(t("dealSpread"), { score: s.spread.score, seen: s.spread.seen, all: s.spread.of })}
                </li>
              )}
              {s.pitched && <li className="tabular break-keep text-white/75">{fill(t("dealPitched"), s.pitched)}</li>}
              {s.helped && <li className="text-white/75">{t("dealHelped")}</li>}
              {s.peeked && <li className="text-white/75">{t("dealPeeked")}</li>}
              {s.skipped && <li className="text-white/75">{t("dealSkipped")}</li>}
              {s.mistakes.length === 0 && !s.left && !s.helped && !s.peeked && !s.skipped && (
                <li className="flex items-center gap-1.5 text-gold-300">
                  <IconCheck className="h-4 w-4" /> {t("dealClean")}
                </li>
              )}
            </ul>
          </li>
        ))}
      </ol>
      <RealSwitch />
    </div>
  );
}

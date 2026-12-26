"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { clock, type StageReport } from "@/dealing/report";
import { IconCheck, IconPlay } from "../Icons";
import { ResultRewards, type Rewards } from "../Progress";

export interface Result {
  stages: StageReport[];
  ms: number;
  winners: string;
}

/** After the hand: what went wrong and why, stage by stage. */
export function HandResult({ result, rewards, busy, onNew, onSetup }: { result: Result; rewards: Rewards | null; busy: boolean; onNew: () => void; onSetup: () => void }) {
  const { t } = useI18n();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const mistakes = result.stages.flatMap((s) => s.mistakes).reduce((n, m) => n + m.count, 0);
  const facts = [
    [t("dealResultMistakes"), String(mistakes)],
    [t("dealResultHelped"), String(result.stages.filter((s) => s.helped).length)],
    [t("dealResultTime"), clock(result.ms)],
  ];
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col gap-4 p-5">
      <div className="text-center">
        <h2 ref={title} tabIndex={-1} className="text-2xl font-black tracking-tight outline-none">
          {t("dealResult")}
        </h2>
        <p className="mt-1 text-sm text-white/75">{fill(t("dealWinner"), { n: result.winners })}</p>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-felt-950/40 py-3 text-center">
        {facts.map(([name, value]) => (
          <div key={name} className="flex flex-col-reverse px-1">
            <dt className="break-keep text-xs text-white/70">{name}</dt>
            <dd className="tabular text-2xl font-extrabold">{value}</dd>
          </div>
        ))}
      </dl>
      {rewards && <ResultRewards {...rewards} />}
      <ol className="divide-y divide-white/10">
        {result.stages.map((s) => (
          <li key={s.stage} className="grid grid-cols-[5.5rem_1fr] gap-3 py-2.5 text-sm">
            <span className="font-bold">{t(`dealStage_${s.stage}`)}</span>
            <ul className="space-y-1">
              {s.mistakes.map((m) => (
                <li key={m.why} className="break-keep text-red-200">
                  {t(`dealMistake_${m.why}` as MessageKey)}
                  {m.count > 1 && <span className="tabular ml-1.5 whitespace-nowrap font-bold">{fill(t("dealTimes"), { n: m.count })}</span>}
                </li>
              ))}
              {s.spread && (
                <li className="tabular break-keep text-white/75">
                  {fill(t("dealSpread"), { score: s.spread.score, seen: s.spread.seen })}
                </li>
              )}
              {s.pitched && <li className="tabular break-keep text-white/75">{fill(t("dealPitched"), s.pitched)}</li>}
              {s.helped && <li className="text-white/75">{t("dealHelped")}</li>}
              {s.skipped && <li className="text-white/75">{t("dealSkipped")}</li>}
              {s.mistakes.length === 0 && !s.helped && !s.skipped && (
                <li className="flex items-center gap-1.5 text-gold-300">
                  <IconCheck className="h-4 w-4" /> {t("dealClean")}
                </li>
              )}
            </ul>
          </li>
        ))}
      </ol>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={onSetup}>
          {t("dealSetup")}
        </button>
        <button type="button" className="btn-primary flex-[1.4]" disabled={busy} onClick={onNew}>
          <IconPlay className="h-4 w-4" /> {t("dealAgain")}
        </button>
      </div>
    </div>
  );
}

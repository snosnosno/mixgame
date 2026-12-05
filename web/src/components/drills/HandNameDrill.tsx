"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useCardWidths } from "@/lib/useCardWidth";
import { describeHigh } from "@/poker/eval/describe";
import type { VariantSpec } from "@/poker/variants/spec";
import { chooseName, isDone, optionLabel, points, possiblePoints, startAttempt, type HandNameAttempt, type HandNameQuestion } from "@/drills/handName/handName";
import { Board } from "../Table";
import { CardRow, PlayingCard } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { IconInfo } from "../Icons";
import { ruleKey } from "@/lib/ruleText";
import type { DrillUI } from "./types";

function Cards({ spec, q, reveal }: { spec: VariantSpec; q: HandNameQuestion; reveal: boolean }) {
  const { t } = useI18n();
  const widths = useCardWidths(spec.holeCards);
  const best = reveal ? q.best.cards : undefined;
  return (
    <div className="space-y-2">
      <Board cards={q.board} width={widths.board} highlightCards={best} />
      <section aria-label={t("yourHoleCards")} className="flex flex-col items-center gap-2">
        <h2 className="eyebrow">{t("yourHoleCards")}</h2>
        <CardRow cards={q.hole} width={Math.min(widths.board, 64)} overlap={spec.holeCards > 2 ? 0.25 : 0} highlightCards={best} dimOthers={reveal} />
      </section>
    </div>
  );
}

function Options({ q, a, onChange }: { q: HandNameQuestion; a: HandNameAttempt; onChange?: (a: HandNameAttempt) => void }) {
  const { lang } = useI18n();
  const done = isDone(q, a);
  return (
    <div className="mx-auto grid w-full max-w-sm grid-cols-2 gap-2">
      {q.options.map((o, i) => {
        const tone = !done ? "" : i === q.answer ? "border-win bg-win/15 text-win" : i === a.choice ? "border-lose bg-lose/15 text-lose" : "opacity-50";
        return (
          <button
            key={i}
            type="button"
            disabled={done || !onChange}
            onClick={() => onChange?.(chooseName(q, a, i))}
            className={`min-h-14 rounded-2xl border-[1.5px] border-white/10 bg-felt-950/40 px-2 text-[15px] font-bold transition enabled:hover:border-gold-400/60 enabled:active:scale-[0.97] ${tone}`}
          >
            {optionLabel(o, lang)}
          </button>
        );
      })}
    </div>
  );
}

function Play({ spec, q, a, onChange }: { spec: VariantSpec; q: HandNameQuestion; a: HandNameAttempt; onChange: (a: HandNameAttempt) => void }) {
  const { t } = useI18n();
  const done = isDone(q, a);
  return (
    <div className="space-y-4">
      <Cards spec={spec} q={q} reveal={done} />
      <p className={`text-center font-bold ${done ? (a.status === "correct" ? "text-win" : "text-lose") : "text-gold-300"}`}>
        {done ? (a.status === "correct" ? t("correctTitle") : t("wrongTitle")) : t("handNameAsk")}
      </p>
      <Options q={q} a={a} onChange={onChange} />
      {spec.low && <p className="text-center text-xs text-white/55">{t("bestHandHighOnly")}</p>}
    </div>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: HandNameQuestion; a: HandNameAttempt }) {
  const { lang, t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-4">
      <Cards spec={spec} q={q} reveal />
      <Options q={q} a={a} />
      <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
        <IconInfo className="h-4 w-4" /> {t("explanation")}
      </button>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <p className="font-semibold">{describeHigh(q.best, lang)}</p>
        <div className="mt-2 flex gap-1">
          {q.best.cards.map((c) => (
            <PlayingCard key={c} code={c} width={40} />
          ))}
        </div>
        <p className="mt-3 text-sm text-felt-950/70">{t(spec.use === "omaha" ? "useOmaha" : "useAny")}</p>
        {spec.high === "shortDeck" && <p className="text-sm text-felt-950/70">{t(ruleKey("shortDeck", q.rules))}</p>}
      </ExplainSheet>
    </div>
  );
}

export const handNameUI: DrillUI<HandNameQuestion, HandNameAttempt> = {
  description: "handNameDrillDescription",
  pointRule: "pointPerQuestion",
  begin: startAttempt,
  isDone,
  points,
  possible: possiblePoints,
  Play,
  Review,
};

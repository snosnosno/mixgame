"use client";

import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import { getVariant } from "@/poker/variants/registry";
import { examResult, PASS_PERCENT, type ExamPlan } from "@/drills/exam/exam";
import { subtotals, weakestSegment } from "@/drills/daily/daily";
import { IconHistory, IconPlay } from "../Icons";
import { AdBanner } from "../credits/Credits";
import { marks, type Played } from "../daily/segments";

/** The exam's result: pass or not, and on a fail the weakest game. */
export function ExamOver({ plan, log, date, onReview, onRetake, onNew }: { plan: ExamPlan; log: Played[]; date: string; onReview: () => void; onRetake: () => void; onNew: () => void }) {
  const { lang, t } = useI18n();
  const m = marks(plan, log);
  const r = examResult(m);
  const weakest = weakestSegment(subtotals({ date, mix: "dealersChoice", segments: plan.segments }, m));
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center">
      <p className="eyebrow">
        {t("examTitle")} · {t("examNumber")} {plan.seed}
      </p>
      <p className={`rounded-full px-5 py-1 text-lg font-black ${r.passed ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950" : "border border-white/20 text-white/85"}`}>{t(r.passed ? "examPassed" : "examFailed")}</p>
      <div>
        <div className="tabular text-6xl font-black leading-none tracking-tight text-gold-300 drop-shadow">{r.percent}%</div>
        <div className="mt-1 text-sm text-white/70">
          {fill(t("examRight"), { n: r.questions, right: r.right })} · {fill(t("examPassLine"), { pass: PASS_PERCENT })}
        </div>
      </div>
      {!r.passed && weakest !== null && <p className="text-sm font-semibold text-lose">{fill(t("examFailHint"), { game: getVariant(plan.segments[weakest].variant).name[lang] })}</p>}
      <div className="flex w-full gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={onReview}>
          <IconHistory /> {t("review")}
        </button>
        <button type="button" className="btn-primary flex-1" onClick={onNew}>
          <IconPlay className="h-4 w-4" /> {t("examRetry")}
        </button>
      </div>
      {!r.passed && (
        <button type="button" className="text-sm font-bold text-white/60 underline underline-offset-4 hover:text-white" onClick={onRetake}>
          {t("examReplay")}
        </button>
      )}
      <AdBanner />
    </div>
  );
}

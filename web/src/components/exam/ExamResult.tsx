"use client";

import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import { examResult, PASS_PERCENT, type ExamPlan } from "@/drills/exam/exam";
import { IconHistory, IconPlay } from "../Icons";
import { AdBanner } from "../credits/Credits";
import { ByGame } from "../daily/ByGame";
import { marks, type Played } from "../daily/segments";

/** The exam's result: pass or not, and the questions right in each game (part of the points is not right). */
export function ExamOver({ plan, log, onReview, onRetake, onNew }: { plan: ExamPlan; log: Played[]; onReview: () => void; onRetake: () => void; onNew: () => void }) {
  const { t } = useI18n();
  const m = marks(plan, log);
  const r = examResult(m);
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
      <ByGame plan={plan} marks={m.map((x) => ({ segment: x.segment, score: x.score === x.possible ? 1 : 0, possible: 1 }))} />
      <AdBanner />
    </div>
  );
}

"use client";

import { useI18n } from "@/i18n/useI18n";

export function GameOverPanel({
  score,
  attempts,
  highScore,
  isNewHigh,
  onPlayAgain,
  onReview,
}: {
  score: number;
  attempts: number;
  highScore: number;
  isNewHigh: boolean;
  onPlayAgain: () => void;
  onReview?: () => void;
}) {
  const { t } = useI18n();
  const accuracy = attempts > 0 ? Math.round((score / attempts) * 100) : 0;
  return (
    <div className="panel mx-auto mt-6 flex w-full max-w-sm animate-pop flex-col items-center gap-3 p-6 text-center">
      <h2 className="text-2xl font-extrabold">{t("gameOver")}</h2>
      {isNewHigh && <p className="text-lg font-bold text-gold-400">{t("newHighScore")}</p>}
      <dl className="grid w-full grid-cols-3 gap-2 py-2">
        <div>
          <dt className="text-sm text-white/70">{t("finalScore")}</dt>
          <dd className="text-3xl font-extrabold text-gold-400">{score}</dd>
        </div>
        <div>
          <dt className="text-sm text-white/70">{t("accuracy")}</dt>
          <dd className="text-3xl font-extrabold">{accuracy}%</dd>
        </div>
        <div>
          <dt className="text-sm text-white/70">{t("highScore")}</dt>
          <dd className="text-3xl font-extrabold">{highScore}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap justify-center gap-2">
        {onReview && attempts > 0 && (
          <button type="button" className="btn-ghost" onClick={onReview}>
            {t("review")}
          </button>
        )}
        <button type="button" className="btn-primary" onClick={onPlayAgain}>
          {t("playAgain")}
        </button>
      </div>
    </div>
  );
}

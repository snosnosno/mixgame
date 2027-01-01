"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useActiveAvatar } from "@/stores/credits";
import { Avatar } from "./Avatar";
import { IconHistory, IconPlay } from "./Icons";

export function GameOverPanel({
  score,
  attempts,
  highScore,
  isNewHigh,
  untimed,
  onPlayAgain,
  busy = false,
  onReview,
  onSetup,
  children,
}: {
  score: number;
  attempts: number;
  highScore: number;
  isNewHigh: boolean;
  /** A round without the clock: how many questions were right, in place of the best score. */
  untimed?: { right: number; questions: number };
  onPlayAgain: () => void;
  /** The next round is being started (paid for): "play again" waits. */
  busy?: boolean;
  onReview?: () => void;
  /** Other players or blinds, where there is a choice. */
  onSetup?: () => void;
  /** More under the buttons (e.g. the weakness summary, S9). */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const accuracy = attempts > 0 ? Math.round((score / attempts) * 100) : 0;
  const avatar = useActiveAvatar();
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center">
      {avatar && <Avatar id={avatar} className="-mb-2 h-20 w-20" />}
      <p className="eyebrow">{t(untimed ? "untimedOver" : "gameOver")}</p>
      <div>
        <div className="tabular text-6xl font-black leading-none tracking-tight text-gold-300 drop-shadow">{score}</div>
        <div className="mt-1 text-sm text-white/60">{t("finalScore")}</div>
      </div>
      {isNewHigh && (
        <p className="rounded-full border border-gold-400/50 bg-gold-400/15 px-4 py-1 text-sm font-bold text-gold-200">{t("newHighScore")}</p>
      )}
      <dl className="grid w-full grid-cols-2 divide-x divide-white/10 rounded-2xl border border-white/10 bg-felt-950/40 py-3">
        <div>
          <dt className="eyebrow">{t("accuracy")}</dt>
          <dd className="tabular mt-1 text-2xl font-extrabold">{accuracy}%</dd>
        </div>
        <div>
          <dt className="eyebrow">{t(untimed ? "untimedRight" : "highScore")}</dt>
          <dd className="tabular mt-1 text-2xl font-extrabold">{untimed ? `${untimed.right}/${untimed.questions}` : highScore}</dd>
        </div>
      </dl>
      <div className="flex w-full gap-2">
        {onReview && attempts > 0 && (
          <button type="button" className="btn-ghost flex-1" onClick={onReview}>
            <IconHistory /> {t("review")}
          </button>
        )}
        <button type="button" className="btn-primary flex-1" disabled={busy} onClick={onPlayAgain}>
          <IconPlay className="h-4 w-4" /> {t("playAgain")}
        </button>
      </div>
      {onSetup && (
        <button type="button" className="-my-2 min-h-11 px-3 text-sm font-bold text-white/75 underline underline-offset-4 hover:text-white" disabled={busy} onClick={onSetup}>
          {t("drillSetup")}
        </button>
      )}
      {children}
    </div>
  );
}

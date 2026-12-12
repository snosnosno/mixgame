"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { GAMES_PER_AD, resetGames } from "@/ads/gate";
import { showRewardedAd } from "@/ads/rewarded";
import { IconPlay } from "./Icons";

/**
 * Comes up before the next game once GAMES_PER_AD games are done. The player starts the ad
 * (Google's rewarded ad policy) or goes back. Only closing the ad early keeps the gate shut: when
 * there is no ad to show, the next game starts anyway.
 */
export function AdGate({ onDone, onLater }: { onDone: () => void; onLater: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const watch = async () => {
    setBusy(true);
    setClosed(false);
    const outcome = await showRewardedAd();
    if (outcome !== "closed") resetGames();
    if (!here.current) return;
    if (outcome !== "closed") return onDone();
    setBusy(false);
    setClosed(true);
  };

  return (
    <section aria-labelledby="ad-gate-title" className="panel mx-auto mt-6 flex w-full max-w-sm animate-pop flex-col items-center gap-4 px-6 pb-6 pt-7 text-center">
      <h2 id="ad-gate-title" className="text-xl font-black tracking-tight">
        {t("adGateTitle")}
      </h2>
      <p className="text-sm leading-relaxed text-white/75">{t("adGateBody").replace("{n}", String(GAMES_PER_AD))}</p>
      <div className="flex w-full flex-col gap-2">
        <button type="button" className="btn-primary" disabled={busy} onClick={watch} autoFocus>
          <IconPlay className="h-4 w-4" /> {t("adGateWatch")}
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={onLater}>
          {t("adGateLater")}
        </button>
      </div>
      <p role="status" className="min-h-5 text-sm font-bold text-gold-200">
        {busy ? t("adLoading") : closed ? t("adGateClosed") : ""}
      </p>
    </section>
  );
}

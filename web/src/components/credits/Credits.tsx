"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { AD_CAP, AD_GAP_MS, COSTS, EARN, PACKS, packFor, PRODUCTS, type PackId } from "@/credits/catalog";
import { canBuy } from "@/credits/client";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { REWARDED_ENABLED, showRewardedAd, type RewardedOutcome } from "@/ads/rewarded";
import { useToday } from "@/lib/useToday";
import { useCredits, useCreditState, useTrialLeft } from "@/stores/credits";
import { COMMON_DRILLS, GROUPS } from "@/lib/groups";
import { getVariant } from "@/poker/variants/registry";

export const packName = (pack: PackId, lang: "ko" | "en") => GROUPS.find((g) => g.id === pack)?.name[lang] ?? pack;

export const won = (n: number, lang: "ko" | "en") => (lang === "ko" ? `${n.toLocaleString("ko-KR")}원` : `₩${n.toLocaleString("en-US")}`);

/** Opens the payment window for a product; the result is an error message, or "" while leaving for it. */
export function useBuy() {
  const { t } = useI18n();
  const buy = useCredits((s) => s.buy);
  const errorText = useCreditError();
  return async (p: (typeof PRODUCTS)[number]) => {
    const r = await buy(p.id, `${t("appTitle")} ${t("creditsN").replace("{n}", String(p.credits))}`);
    return r.ok ? "" : errorText(r.error);
  };
}

/** What a buyer must know before paying: how refunds work, with the full terms one tap away. */
export function BuyNotice() {
  const { t } = useI18n();
  return (
    <p className="px-1 text-left text-xs leading-relaxed text-white/70">
      {t("buyNotice")}{" "}
      <Link href="/terms/" className="font-bold text-gold-300 underline underline-offset-4">
        {t("storeTerms")}
      </Link>
    </p>
  );
}

/** Message for a failed credit action. */
export function useCreditError() {
  const { t } = useI18n();
  return (code: string) => {
    const key = `creditError_${code}` as MessageKey;
    return t(["insufficient", "already", "offline", "unauthorized", "cap", "tooSoon"].includes(code) ? key : "creditError_generic");
  };
}

/** Header chip: balance, links to the store. */
export function CreditChip() {
  const { t } = useI18n();
  const { total } = useCreditState();
  if (!CREDITS_ENABLED) return null;
  return (
    <Link
      href="/store/"
      aria-label={`${t("storeTitle")}: ${t("creditsN").replace("{n}", String(total))}`}
      className="inline-flex h-11 items-center gap-1 rounded-full border border-gold-400/35 bg-gold-400/10 px-3 text-sm font-extrabold text-gold-200 transition hover:bg-gold-400/20 active:scale-95"
    >
      <span aria-hidden>🪙</span>
      <span className="tabular">{total}</span>
    </Link>
  );
}

/**
 * Shown instead of a locked game's start screen: open the pack for good, for today, or (showdowns)
 * play one free game. Short of credits: buy them or watch an ad right here.
 */
export function LockGate({ variant, trialDrill, today, onTrial }: { variant: string; trialDrill: boolean; today: string | null; onTrial: () => void }) {
  const { lang, t } = useI18n();
  const pack = packFor(variant)!;
  const state = useCreditState();
  const spend = useCredits((s) => s.spend);
  const trialLeft = useTrialLeft(variant, today);
  const errorText = useCreditError();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const act = async (sink: "unlock" | "day") => {
    setBusy(true);
    setMessage("");
    const r = await spend(sink, pack);
    setBusy(false);
    if (!r.ok) setMessage(errorText(r.error));
  };
  const need = Math.max(0, COSTS.unlock - state.total);
  const product = PRODUCTS.find((p) => p.credits >= need);
  const buy = useBuy();
  return (
    <div className="panel mx-auto mt-6 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center" role="region" aria-label={t("lockBadge")}>
      <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-400/15 text-3xl ring-1 ring-gold-400/40">
        🔒
      </span>
      <h2 className="text-xl font-black tracking-tight">{t("lockTitle").replace("{pack}", packName(pack, lang))}</h2>
      <p className="text-sm leading-snug text-white/75">{t("lockBody")}</p>
      <p className="flex flex-wrap items-center justify-center gap-1 text-xs text-white/60">
        <span className="eyebrow mr-1">{t("lockIncludes")}</span>
        {PACKS[pack].map((v) => (
          <span key={v} className="rounded-md bg-white/10 px-1.5 py-0.5 font-bold text-white/85">
            {getVariant(v).short}
          </span>
        ))}
        {COMMON_DRILLS.filter((c) => packFor(c.variant) === pack).map((c) => (
          <span key={c.drill} className="rounded-md bg-white/10 px-1.5 py-0.5 font-bold text-white/85">
            {t(`drill_${c.drill}` as MessageKey)}
          </span>
        ))}
      </p>
      <p className="tabular text-sm">
        <span className="eyebrow mr-2">{t("storeBalance")}</span>
        <b className="text-gold-300">🪙 {state.total}</b>
      </p>
      <div className="flex w-full flex-col gap-2">
        <button type="button" className="btn-primary" disabled={busy || state.total < COSTS.unlock} onClick={() => act("unlock")}>
          {t("packUnlock").replace("{n}", String(COSTS.unlock))}
        </button>
        <button type="button" className="btn-ghost" disabled={busy || state.total < COSTS.day} onClick={() => act("day")}>
          {t("packDay").replace("{n}", String(COSTS.day))}
        </button>
        {trialDrill && (
          <button type="button" className="btn-ghost" disabled={!trialLeft} onClick={onTrial}>
            {trialLeft ? t("lockTrial") : t("lockTrialUsed")}
          </button>
        )}
      </div>
      {need > 0 && <p className="text-xs text-white/60">{t("lockNeed").replace("{n}", String(need))}</p>}
      {need > 0 && canBuy() && product && (
        <div className="flex w-full flex-col gap-1.5">
          <button
            type="button"
            className="btn-ghost w-full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMessage(await buy(product));
              setBusy(false);
            }}
          >
            {t("buyFor").replace("{n}", String(product.credits)).replace("{price}", won(product.price, lang))}
          </button>
          <BuyNotice />
        </div>
      )}
      {need > 0 && <RewardedAdButton />}
      {message && (
        <p role="alert" className="text-sm font-bold text-red-200">
          {message}
        </p>
      )}
      <Link href="/store/" className="text-sm font-bold text-gold-300 underline-offset-4 hover:underline">
        {t("lockGoStore")} →
      </Link>
    </div>
  );
}

/** "+N credits" after a game. */
export function CreditsGained({ n }: { n: number }) {
  const { t } = useI18n();
  if (n <= 0) return null;
  return (
    <p className="tabular animate-pop rounded-full border border-gold-400/40 bg-gold-400/10 px-4 py-1 text-sm font-extrabold text-gold-200">
      🪙 {t("creditsGained").replace("{n}", String(n))}
    </p>
  );
}

/** Kakao AdFit unit id (DAN-…); no id → no ads. */
const ADFIT_UNIT = process.env.NEXT_PUBLIC_ADFIT_UNIT ?? "";
export const ADS_ENABLED = ADFIT_UNIT !== "";

/**
 * One 320×50 banner (Kakao AdFit). Only on the home and results screens, never during a practice;
 * hidden for players who removed ads, and when no ad unit is configured.
 */
export function AdBanner() {
  const { t } = useI18n();
  const { noAds } = useCreditState();
  const ref = useRef<HTMLDivElement>(null);
  const show = ADS_ENABLED && !noAds;
  useEffect(() => {
    const box = ref.current;
    if (!show || !box) return;
    const ins = document.createElement("ins");
    ins.className = "kakao_ad_area";
    ins.style.display = "none";
    ins.setAttribute("data-ad-unit", ADFIT_UNIT);
    ins.setAttribute("data-ad-width", "320");
    ins.setAttribute("data-ad-height", "50");
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://t1.daumcdn.net/kas/static/ba.min.js";
    box.append(ins, script);
    return () => box.replaceChildren();
  }, [show]);
  if (!show) return null;
  return (
    <aside aria-label={t("adLabel")} className="mx-auto flex w-full max-w-[320px] flex-col items-center gap-0.5">
      <span className="self-start text-[10px] font-bold uppercase tracking-wider text-white/40">{t("adLabel")}</span>
      <div ref={ref} className="min-h-[50px] w-[320px]" />
    </aside>
  );
}

const AD_MESSAGE: Record<Exclude<RewardedOutcome, "granted">, MessageKey> = {
  closed: "adClosed",
  unfilled: "adUnfilled",
  unsupported: "adUnsupported",
  failed: "adFailed",
};

/**
 * "Watch an ad for credits" (Google Ad Manager rewarded ad). Only where the player chooses it: the
 * store, the lock screen and the results, never during a practice. Stays available after "no ads"
 * (that hides banners only). `quiet`: gone once today's ads are used up (results).
 */
export function RewardedAdButton({ quiet = false }: { quiet?: boolean }) {
  const { t } = useI18n();
  const today = useToday();
  const entries = useCredits((s) => s.entries);
  const ready = useCredits((s) => s.ready);
  const earn = useCredits((s) => s.earn);
  const errorText = useCreditError();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!REWARDED_ENABLED || !CREDITS_ENABLED) return null;
  const used = today ? entries.filter((e) => e.reason === "ad" && e.ref.startsWith(`${today}#`)).length : 0;
  const left = AD_CAP - used;
  if (quiet && left <= 0 && !message) return null;
  const watch = async () => {
    // Don't make the player sit through an ad the ledger would refuse.
    const last = Math.max(0, ...entries.filter((e) => e.reason === "ad").map((e) => Date.parse(e.at) || 0));
    if (Date.now() - last < AD_GAP_MS) return setMessage(t("creditError_tooSoon"));
    setBusy(true);
    setMessage(t("adLoading"));
    const outcome = await showRewardedAd();
    if (outcome === "granted") {
      const r = await earn("ad");
      setMessage(r.ok ? t("adGranted").replace("{n}", String(EARN.ad)) : errorText(r.error));
    } else setMessage(t(AD_MESSAGE[outcome]));
    setBusy(false);
  };
  return (
    <div className="flex w-full flex-col items-center gap-1.5">
      <button type="button" className="btn-ghost w-full" disabled={busy || !ready || !today || left <= 0} onClick={watch}>
        <span aria-hidden>📺</span> {left > 0 ? t("adWatch").replace("{n}", String(EARN.ad)) : t("adDone")}
        <span className="tabular ml-1 text-xs font-bold text-white/60">{t("adLeft").replace("{used}", String(used)).replace("{cap}", String(AD_CAP))}</span>
      </button>
      {message && (
        <p role="status" className="text-xs font-bold text-gold-200">
          {message}
        </p>
      )}
    </div>
  );
}

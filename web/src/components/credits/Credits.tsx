"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import type { MessageKey } from "@/i18n/messages";
import { AD_CAP, AD_GAP_MS, COSTS, EARN, FREE_PLAYS, type Product, type RoundSink } from "@/credits/catalog";
import type { Buyer } from "@/credits/client";
import type { WindowMethod } from "@/credits/payMethods";
import { CREDITS_ENABLED, SKINS_ENABLED } from "@/credits/enabled";
import { REWARDED_ENABLED, showRewardedAd, type RewardedOutcome } from "@/ads/rewarded";
import { useAccess, useAdFree, useCreditToday, useCredits, useCreditState, useFreePlaysLeft, useSignupBonus } from "@/stores/credits";

export const won = (n: number, lang: "ko" | "en") => (lang === "ko" ? `${n.toLocaleString("ko-KR")}원` : `₩${n.toLocaleString("en-US")}`);

/** What a product is called in the store, on the pay sheet and in the payment window. */
export function useProductName() {
  const { t } = useI18n();
  return (p: Product) => (p.kind === "pass" ? t("passTitle") : p.kind === "skin" ? `${t(`skin_${p.item}`)} ${t("skinPass").replace("{n}", String(p.days))}` : t("creditsN").replace("{n}", String(p.credits)));
}

/** Opens the payment window for a product; the result is an error message, or "" while leaving for it. */
export function useBuy() {
  const { t } = useI18n();
  const buy = useCredits((s) => s.buy);
  const nameOf = useProductName();
  const errorText = useCreditError();
  return async (p: Product, buyer: Buyer, method: WindowMethod, onOpen: () => void) => {
    const r = await buy(p.id, `${t("appTitle")} ${nameOf(p)}`, buyer, method, onOpen);
    return r.ok ? "" : r.error === "canceled" ? t("payCanceled") : r.detail ? `${t("payFailed")}: ${r.detail.slice(0, 200)}` : errorText(r.error);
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
    return t(["insufficient", "already", "offline", "unauthorized", "cap", "tooSoon", "loginRequired", "agreeRequired", "badLogin", "refundPending", "tooManyWaiting"].includes(code) ? key : "creditError_generic");
  };
}

const RETURN_KEY = "dm-return";
/** Remembers the practice a player left to buy, for this tab. */
export function rememberPractice() {
  try {
    sessionStorage.setItem(RETURN_KEY, window.location.pathname);
  } catch {
    // Storage blocked: the result page offers the home page instead.
  }
}
/** Where to go on practising after buying: the practice left, or home. */
export function practiceToResume(): string {
  try {
    const path = sessionStorage.getItem(RETURN_KEY) ?? "";
    return /^\/(games|exam|dealing)\/[\w/-]*$/.test(path) ? path : "/";
  } catch {
    return "/";
  }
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

/** What the next round costs, next to the start button: pass, free rounds left, credits, or nothing left. */
export function PlayCost({ today, sink = "play" }: { today: string | null; sink?: RoundSink }) {
  const { lang, t } = useI18n();
  const access = useAccess(today, sink);
  const freeLeft = useFreePlaysLeft(today);
  const { total, passUntil } = useCreditState();
  if (access === "pass" && passUntil) {
    const date = new Date(passUntil).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { month: "long", day: "numeric" });
    return <p className="tabular text-sm font-bold text-gold-200">{t("playPass").replace("{date}", date)}</p>;
  }
  if (access === "freePlay") return <p className="tabular text-sm font-bold text-gold-200">{t("playFree").replace("{n}", String(freeLeft))}</p>;
  // Too few credits for this kind of round still shows its price.
  if (access === "credit" || (access === "locked" && total > 0)) return <p className="tabular text-sm font-bold text-gold-200">{t(COSTS[sink] === 1 ? "playCredit" : "playCredits").replace("{cost}", String(COSTS[sink])).replace("{n}", String(total))}</p>;
  if (access === "locked") return <p className="text-sm font-bold text-white/70">{t("lockOutTitle")}</p>;
  return null;
}

/**
 * Shown instead of the start screen when today's free rounds are used and no credit or pass is
 * left: watch an ad (the start screen comes back with the credits) or go buy credits or a pass.
 */
export function LockGate() {
  const { t } = useI18n();
  const bonus = useSignupBonus();
  useEffect(() => track("paywall"), []);
  return (
    <div className="panel mx-auto mt-6 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center" role="region" aria-label={t("lockBadge")}>
      <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-400/15 text-3xl ring-1 ring-gold-400/40">
        🔒
      </span>
      <h2 className="text-xl font-black tracking-tight">{t("lockOutTitle")}</h2>
      <p className="text-balance break-keep text-sm leading-snug text-white/75">{bonus ? t("lockOutBodyBonus").replace("{n}", String(EARN.welcome)) : t(REWARDED_ENABLED ? "lockOutBody" : "lockOutBodyNoAd").replace("{n}", String(EARN.ad))}</p>
      <RewardedAdButton />
      <div className="flex w-full flex-col gap-2">
        {bonus && (
          <Link href="/store/#signup" className="btn-primary" onClick={rememberPractice}>
            <span aria-hidden>🎁</span> {t("signupBonus").replace("{n}", String(EARN.welcome))}
          </Link>
        )}
        <Link href={SKINS_ENABLED ? "/store/#skins" : "/store/#credits"} className={bonus ? "btn-ghost" : "btn-primary"} onClick={rememberPractice}>
          {t(SKINS_ENABLED ? "lockBuySkins" : "lockBuyCredits")}
        </Link>
        <Link href="/store/#pass" className="btn-ghost" onClick={rememberPractice}>
          {t("lockBuyPass")}
        </Link>
        <Link href="/daily/" className="btn-ghost">
          <span aria-hidden>📅</span> {t("lockDailyFree")}
        </Link>
      </div>
    </div>
  );
}

/** Before the first round, without a login: what is free, and what signing up adds. */
export function SignupCard() {
  const { t } = useI18n();
  return (
    <section role="note" aria-label={t("signupTitle")} className="-mb-2 flex animate-fade-up items-start gap-3 rounded-2xl border border-gold-400/35 bg-gold-400/10 px-3 py-3">
      <span aria-hidden className="text-2xl leading-none">
        🎁
      </span>
      <div className="flex flex-col gap-1 break-keep">
        <p className="text-sm font-extrabold leading-snug text-gold-100">{t("signupFree").replace("{free}", String(FREE_PLAYS))}</p>
        <Link href="/store/#signup" className="inline-flex min-h-11 items-center text-sm font-bold text-gold-300 underline underline-offset-4">
          {t("signupBonus").replace("{n}", String(EARN.welcome))}
        </Link>
      </div>
    </section>
  );
}

/**
 * First visit, before the first round: what the welcome credits are and what stays free. Goes away
 * on its own once a round is played.
 */
export function WelcomeCard() {
  const { t } = useI18n();
  return (
    <section role="note" aria-label={t("earn_welcome")} className="-mb-2 flex animate-fade-up items-start gap-3 rounded-2xl border border-gold-400/35 bg-gold-400/10 px-3 py-3">
      <span aria-hidden className="text-2xl leading-none">
        🎁
      </span>
      <div className="flex flex-col gap-1 break-keep">
        <p className="text-sm font-extrabold leading-snug text-gold-100">{t("welcomeTitle").replace("{n}", String(EARN.welcome))}</p>
        <p className="text-xs leading-snug text-white/80">{t("welcomeBody").replace("{free}", String(FREE_PLAYS))}</p>
      </div>
    </section>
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
 * hidden for players who removed ads or hold a pass, and when no ad unit is configured.
 */
export function AdBanner() {
  const { t } = useI18n();
  const adFree = useAdFree();
  const ref = useRef<HTMLDivElement>(null);
  const show = ADS_ENABLED && !adFree;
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
 * "Watch an ad for three credits" (Google Ad Manager rewarded ad). Only where the player chooses it: the
 * store, the lock screen and the results, never during a practice. Hidden while rounds cost nothing
 * anyway: a pass runs or today's free rounds are not used up. `quiet`: gone once
 * today's ads are used up (results).
 */
export function RewardedAdButton({ quiet = false }: { quiet?: boolean }) {
  const { t } = useI18n();
  const today = useCreditToday();
  const entries = useCredits((s) => s.entries);
  const ready = useCredits((s) => s.ready);
  const earn = useCredits((s) => s.earn);
  const access = useAccess(today);
  const errorText = useCreditError();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!REWARDED_ENABLED || !CREDITS_ENABLED || access === "pass" || access === "freePlay") return null;
  const used = today ? entries.filter((e) => e.reason === "ad" && e.ref.startsWith(`${today}#`)).length : 0;
  const left = AD_CAP - used;
  if (quiet && left <= 0 && !message) return null;
  const watch = async () => {
    // Don't make the player sit through an ad the ledger would refuse.
    const last = Math.max(0, ...entries.filter((e) => e.reason === "ad").map((e) => Date.parse(e.at) || 0));
    if (Date.now() - last < AD_GAP_MS) return setMessage(t("creditError_tooSoon"));
    setBusy(true);
    setMessage(t("adLoading"));
    track("ad-watch");
    const outcome = await showRewardedAd();
    track("ad-result", outcome);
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

/** The start screen while the credit server answers. It fades in late, so a quick answer shows no flash. */
export function StartWait() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[50dvh] items-center justify-center" aria-busy="true">
      <p className="animate-[fade-up_0.35s_ease-out_0.4s_backwards] text-sm text-white/75">{t("startWait")}</p>
    </div>
  );
}

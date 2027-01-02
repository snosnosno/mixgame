"use client";

import { useEffect, useRef, useState } from "react";
import type { Product } from "@/credits/catalog";
import { canBuy } from "@/credits/client";
import { inPlayApp, leftoverPurchases, payWithPlay, playPrices, type PlayPrices } from "@/credits/play";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { useCredits, wear } from "@/stores/credits";
import { useCreditError, won } from "./Credits";

/** What the store sells here and how: Google Play in the Android app, the web payments everywhere else. */
export function useShop() {
  const { lang } = useI18n();
  const [inApp, setInApp] = useState(false);
  const [prices, setPrices] = useState<PlayPrices>(new Map());
  useEffect(() => {
    if (!inPlayApp()) return;
    let here = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
    setInApp(true);
    void playPrices().then((p) => here && setPrices(p));
    return () => {
      here = false;
    };
  }, []);
  const price = (p: Product) => {
    const at = prices.get(p.id);
    if (!at || at.currency === "KRW") return won(at ? Number(at.value) : p.price, lang);
    return new Intl.NumberFormat(lang === "ko" ? "ko-KR" : "en-US", { style: "currency", currency: at.currency }).format(Number(at.value));
  };
  return { inApp, price, open: inApp ? prices.size > 0 : canBuy(), sells: (p: Product) => (inApp ? prices.has(p.id) : canBuy()) };
}

export type PlayMessage = { ok: boolean; text: string } | null;

/** Buying with Google Play, and handing out what an earlier visit left behind. */
export function usePlayPurchase(inApp: boolean) {
  const { t } = useI18n();
  const ready = useCredits((s) => s.ready);
  const member = useCredits((s) => s.member !== null);
  const claim = useCredits((s) => s.claimPlay);
  const errorText = useCreditError();
  const [message, setMessage] = useState<PlayMessage>(null);
  const [busy, setBusy] = useState(false);

  const done = (credits: number) => setMessage({ ok: true, text: credits > 0 ? t("payDone").replace("{n}", String(credits)) : t("payDoneItem") });

  const asked = useRef(false);
  useEffect(() => {
    // Once a visit: done is a new function each render, so without the guard this would loop.
    if (!inApp || !ready || !member || asked.current) return;
    asked.current = true;
    void (async () => {
      for (const token of await leftoverPurchases()) {
        const r = await claim(token);
        if (r.ok) done(r.credits ?? 0);
      }
    })();
  });

  const buy = async (p: Product) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    track("buy-click", p.id);
    try {
      const paid = await payWithPlay(p);
      if (!paid) {
        track("buy-cancel");
        setMessage({ ok: false, text: t("payCanceled") });
        return;
      }
      const r = await claim(paid.purchaseToken);
      await paid.done(r.ok);
      track(r.ok ? "buy-done" : "buy-fail", r.ok ? ((r.credits ?? 0) > 0 ? "credits" : "item") : "");
      if (r.ok) {
        if (p.kind === "skin") wear(p.skins);
        done(r.credits ?? 0);
      } else {
        // The money may have moved, so this is not a failure yet: the next visit to the store asks again.
        const open = ["waiting", "pending", "offline", "tooSoon", "server", "providerOff"].includes(r.error);
        setMessage({ ok: false, text: open ? `${t("payWaiting")}. ${t("payWaitingBody")}` : errorText(r.error) });
      }
    } catch {
      track("buy-fail");
      setMessage({ ok: false, text: t("payFailed") });
    } finally {
      setBusy(false);
    }
  };
  return { buy, busy, message };
}

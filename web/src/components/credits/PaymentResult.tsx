"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { isCancelMessage } from "@/credits/client";
import { track } from "@/lib/analytics";
import { useCredits, wear } from "@/stores/credits";
import { productById, type PRODUCTS } from "@/credits/catalog";
import { PageShell } from "../Shell";
import { practiceToResume, useCreditError, useProductName } from "./Credits";

type View = { state: "working" } | { state: "done"; credits: number; product: (typeof PRODUCTS)[number] | null } | { state: "failed"; message: string } | { state: "canceled" } | { state: "waiting" } | { state: "elsewhere" };

/**
 * Where the player comes back to from the payment window: the server looks the payment up, and this
 * shows the credits. PortOne adds ?code=…&message=… when nothing was paid.
 */
export function PaymentResult() {
  const { t } = useI18n();
  const ready = useCredits((s) => s.ready);
  const confirm = useCredits((s) => s.confirm);
  const errorText = useCreditError();
  const nameOf = useProductName();
  const [view, setView] = useState<View>({ state: "working" });
  const [resume, setResume] = useState("/");
  const sent = useRef(false);

  useEffect(() => {
    // Once: errorText is a new function each render, so without the guard this would loop.
    if (sent.current) return;
    const q = new URLSearchParams(window.location.search);
    if (q.has("code")) {
      sent.current = true;
      const message = q.get("pgMessage") || q.get("message") || "";
      const canceled = isCancelMessage(message);
      track(canceled ? "buy-cancel" : "buy-fail");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the redirect's query
      setView(canceled ? { state: "canceled" } : { state: "failed", message: message.slice(0, 200) });
      return;
    }
    if (!ready) return;
    sent.current = true;
    setResume(practiceToResume());
    const orderId = q.get("paymentId") ?? "";
    if (!orderId) {
      setView({ state: "failed", message: "" });
      return;
    }
    void confirm(orderId).then((r) => {
      // No clear answer: the address keeps the order, so that opening this page again asks again.
      if (!r.ok && ["waiting", "offline", "tooSoon", "server"].includes(r.error)) {
        setView({ state: "waiting" });
        return;
      }
      track(r.ok ? "buy-done" : "buy-fail", r.ok ? ((r.credits ?? 0) > 0 ? "credits" : "item") : "");
      const product = productById(r.ok ? r.productId : null);
      if (product?.kind === "skin") wear(product.skins);
      setView(r.ok ? { state: "done", credits: r.credits ?? 0, product } : r.error === "elsewhere" ? { state: "elsewhere" } : { state: "failed", message: errorText(r.error) });
      // Drop the order from the address bar so a shared or bookmarked link carries nothing.
      window.history.replaceState(null, "", window.location.pathname);
    });
  }, [ready, confirm, errorText]);

  return (
    <PageShell title={t("payTitle")} backHref="/store/">
      <div className="panel mx-auto mt-8 flex w-full max-w-sm flex-col items-center gap-4 px-6 py-8 text-center" aria-live="polite">
        <span aria-hidden className="text-5xl">
          {view.state === "working" || view.state === "waiting" || view.state === "elsewhere" ? "⏳" : view.state === "done" ? (view.product?.kind === "skin" ? "🎨" : "🪙") : view.state === "canceled" ? "↩️" : "⚠️"}
        </span>
        <p className="text-xl font-black">
          {view.state === "working" && t("payConfirming")}
          {view.state === "done" && view.product?.kind === "skin" && (
            <span className="block">{t("payDoneSkin").replace("{name}", nameOf(view.product))}</span>
          )}
          {view.state === "done" && (view.credits > 0 ? t("payDone").replace("{n}", String(view.credits)) : t("payDoneItem"))}
          {view.state === "failed" && t("payFailed")}
          {view.state === "canceled" && t("payCanceled")}
          {view.state === "waiting" && t("payWaiting")}
          {view.state === "elsewhere" && t("payElsewhere")}
        </p>
        {view.state === "waiting" && <p className="break-keep text-sm text-white/75">{t("payWaitingBody")}</p>}
        {/* A card app may come back in another browser, which does not know this order. */}
        {view.state === "elsewhere" && <p className="break-keep text-sm text-white/75">{t("payElsewhereBody")}</p>}
        {view.state === "failed" && view.message && <p className="text-sm text-white/70">{view.message}</p>}
        {view.state === "waiting" && (
          <button type="button" className="btn-primary w-full" onClick={() => window.location.reload()}>
            {t("payCheckAgain")}
          </button>
        )}
        {view.state === "done" && (
          <Link href={resume} className="btn-primary w-full">
            {t("payResume")}
          </Link>
        )}
        {view.state !== "working" && (
          <Link href="/store/" className={`${view.state === "done" || view.state === "waiting" ? "btn-ghost" : "btn-primary"} w-full`}>
            {view.state === "done" || view.state === "waiting" || view.state === "elsewhere" ? t("payBack") : t("payRetry")}
          </Link>
        )}
      </div>
    </PageShell>
  );
}

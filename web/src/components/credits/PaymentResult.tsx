"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { useCredits } from "@/stores/credits";
import { PageShell } from "../Shell";
import { practiceToResume, useCreditError } from "./Credits";

type View = { state: "working" } | { state: "done"; credits: number } | { state: "failed"; message: string } | { state: "canceled" } | { state: "waiting" } | { state: "elsewhere" };

/**
 * Where the payment provider sends the player back. success: confirm the payment on the server (it checks
 * the amount against the order) and show the credits; fail: show why, offer the store again.
 * PayApp (?provider=payapp): its notice to the server pays the order, so this page only waits for it.
 */
export function PaymentResult({ outcome }: { outcome: "success" | "fail" }) {
  const { t } = useI18n();
  const ready = useCredits((s) => s.ready);
  const confirm = useCredits((s) => s.confirm);
  const awaitPaid = useCredits((s) => s.awaitPaid);
  const errorText = useCreditError();
  const [view, setView] = useState<View>({ state: "working" });
  const [resume, setResume] = useState("/");
  const sent = useRef(false);

  useEffect(() => {
    // Once: errorText is a new function each render, so without the guard this would loop.
    if (sent.current) return;
    const q = new URLSearchParams(window.location.search);
    if (outcome === "fail") {
      sent.current = true;
      const canceled = q.get("code") === "PAY_PROCESS_CANCELED";
      track(canceled ? "buy-cancel" : "buy-fail");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the redirect's query
      setView(canceled ? { state: "canceled" } : { state: "failed", message: (q.get("message") ?? "").slice(0, 200) });
      return;
    }
    if (!ready) return;
    sent.current = true;
    setResume(practiceToResume());
    const orderId = q.get("orderId") ?? "";
    if (q.get("provider") === "payapp") {
      if (!orderId) {
        setView({ state: "failed", message: "" });
        return;
      }
      void awaitPaid(orderId).then((r) => {
        // Not here yet is not a failure: the player has paid, and paying again would charge twice.
        const waiting = !r.ok && (r.error === "waiting" || r.error === "offline" || r.error === "tooSoon");
        if (!waiting) track(r.ok ? "buy-done" : "buy-fail", r.ok ? ((r.credits ?? 0) > 0 ? "credits" : "item") : "");
        setView(r.ok ? { state: "done", credits: r.credits ?? 0 } : waiting ? { state: "waiting" } : r.error === "badOrder" ? { state: "elsewhere" } : { state: "failed", message: errorText(r.error) });
      });
      return;
    }
    const paymentKey = q.get("paymentKey") ?? "";
    const amount = Number(q.get("amount"));
    if (!paymentKey || !orderId || !Number.isFinite(amount)) {
      setView({ state: "failed", message: "" });
      return;
    }
    void confirm({ paymentKey, orderId, amount }).then((r) => {
      // No clear answer: the address keeps the payment key, so that opening this page again asks again.
      if (!r.ok && ["waiting", "offline", "tooSoon", "server"].includes(r.error)) {
        setView({ state: "waiting" });
        return;
      }
      track(r.ok ? "buy-done" : "buy-fail", r.ok ? ((r.credits ?? 0) > 0 ? "credits" : "item") : "");
      setView(r.ok ? { state: "done", credits: r.credits ?? 0 } : r.error === "elsewhere" ? { state: "elsewhere" } : { state: "failed", message: errorText(r.error) });
      // Drop the payment key from the address bar so a shared or bookmarked link carries nothing.
      window.history.replaceState(null, "", window.location.pathname);
    });
  }, [outcome, ready, confirm, awaitPaid, errorText]);

  return (
    <PageShell title={t("payTitle")} backHref="/store/">
      <div className="panel mx-auto mt-8 flex w-full max-w-sm flex-col items-center gap-4 px-6 py-8 text-center" aria-live="polite">
        <span aria-hidden className="text-5xl">
          {view.state === "working" || view.state === "waiting" || view.state === "elsewhere" ? "⏳" : view.state === "done" ? "🪙" : view.state === "canceled" ? "↩️" : "⚠️"}
        </span>
        <p className="text-xl font-black">
          {view.state === "working" && t("payConfirming")}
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

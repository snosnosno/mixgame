"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { replay } from "@/credits/ledger";
import { track } from "@/lib/analytics";
import { useCredits } from "@/stores/credits";
import { PageShell } from "../Shell";
import { useCreditError } from "./Credits";

type View = { state: "working" } | { state: "done"; credits: number } | { state: "failed"; message: string } | { state: "canceled" };

/**
 * Where Toss Payments sends the player back. success: confirm the payment on the server (it checks
 * the amount against the order) and show the credits; fail: show why, offer the store again.
 */
export function PaymentResult({ outcome }: { outcome: "success" | "fail" }) {
  const { t } = useI18n();
  const ready = useCredits((s) => s.ready);
  const confirm = useCredits((s) => s.confirm);
  const errorText = useCreditError();
  const [view, setView] = useState<View>({ state: "working" });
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
    const paymentKey = q.get("paymentKey") ?? "";
    const orderId = q.get("orderId") ?? "";
    const amount = Number(q.get("amount"));
    if (!paymentKey || !orderId || !Number.isFinite(amount)) {
      setView({ state: "failed", message: "" });
      return;
    }
    void confirm({ paymentKey, orderId, amount }).then((r) => {
      // The server refuses a second no-ads order with "already" before Toss takes the money.
      track(r.ok ? "buy-done" : "buy-fail", r.ok ? ((r.credits ?? 0) > 0 ? "credits" : "item") : "");
      const noAdsTwice = !r.ok && r.error === "already" && replay(useCredits.getState().entries).noAds;
      setView(r.ok ? { state: "done", credits: r.credits ?? 0 } : { state: "failed", message: noAdsTwice ? t("payAlreadyNoAds") : errorText(r.error) });
      // Drop the payment key from the address bar so a shared or bookmarked link carries nothing.
      window.history.replaceState(null, "", window.location.pathname);
    });
  }, [outcome, ready, confirm, errorText, t]);

  return (
    <PageShell title={t("payTitle")} backHref="/store/">
      <div className="panel mx-auto mt-8 flex w-full max-w-sm flex-col items-center gap-4 px-6 py-8 text-center" aria-live="polite">
        <span aria-hidden className="text-5xl">
          {view.state === "working" ? "⏳" : view.state === "done" ? "🪙" : view.state === "canceled" ? "↩️" : "⚠️"}
        </span>
        <p className="text-xl font-black">
          {view.state === "working" && t("payConfirming")}
          {view.state === "done" && (view.credits > 0 ? t("payDone").replace("{n}", String(view.credits)) : t("payDoneItem"))}
          {view.state === "failed" && t("payFailed")}
          {view.state === "canceled" && t("payCanceled")}
        </p>
        {view.state === "failed" && view.message && <p className="text-sm text-white/70">{view.message}</p>}
        {view.state !== "working" && (
          <Link href="/store/" className="btn-primary w-full">
            {view.state === "done" ? t("payBack") : t("payRetry")}
          </Link>
        )}
      </div>
    </PageShell>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { PRODUCTS } from "@/credits/catalog";
import { PAYAPP } from "@/credits/enabled";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { ExplainSheet } from "../ExplainSheet";
import { useBuy, won } from "./Credits";

type Product = (typeof PRODUCTS)[number];
const PHONE_KEY = "mixgame-phone";
const isMobile = (v: string) => /^01[016789]\d{7,8}$/.test(v.replace(/[\s-]/g, ""));

/** The number typed last time on this device, so that the next purchase is one tap. */
function savedPhone(): string {
  try {
    const v = localStorage.getItem(PHONE_KEY) ?? "";
    return isMobile(v) ? v : "";
  } catch {
    return "";
  }
}

/**
 * The one step between picking a product and paying: the price and the terms, and for PayApp the mobile
 * number it requires. `onWindowClosed`: the payment window closed again without a payment; "" or why.
 */
export function PaySheet({ product, onClose, onWindowClosed }: { product: Product | null; onClose: () => void; onWindowClosed: (message: string) => void }) {
  const { lang, t } = useI18n();
  const buy = useBuy();
  const box = useRef<HTMLInputElement>(null);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // Kept while the sheet closes, so its text does not vanish first.
  const [shown, setShown] = useState<Product | null>(null);
  if (product && product !== shown) setShown(product);

  useEffect(() => {
    if (!product) return;
    const saved = savedPhone();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads this device's storage when the sheet opens
    setPhone((now) => now || saved);
    setMessage("");
    if (PAYAPP && !saved) box.current?.focus();
  }, [product]);

  const pay = async () => {
    if (!shown || busy) return;
    if (PAYAPP && !isMobile(phone)) {
      setMessage(t("creditError_badPhone"));
      box.current?.focus();
      return;
    }
    setBusy(true);
    setMessage("");
    track("buy-click", shown.id);
    // Toss draws its window inside this page on a PC, and an open dialog would cover it.
    let left = false;
    const failed = await buy(shown, PAYAPP ? phone : "", () => {
      left = true;
      flushSync(onClose); // really closed before the window opens
    });
    if (PAYAPP && !failed) {
      try {
        localStorage.setItem(PHONE_KEY, phone.trim());
      } catch {
        // Storage blocked: the number is asked for again next time.
      }
    }
    if (left) onWindowClosed(failed);
    else setMessage(failed);
    setBusy(false);
  };

  const item = !shown ? "" : shown.kind === "pass" ? t("passTitle") : t("creditsN").replace("{n}", String(shown.credits));
  return (
    <ExplainSheet open={product !== null} title={item} onClose={onClose}>
      <form
        noValidate
        className="flex flex-col gap-3 break-keep"
        onSubmit={(e) => {
          e.preventDefault();
          void pay();
        }}
      >
        {PAYAPP && (
          <label className="flex flex-col gap-1 text-sm font-bold">
            {t("buyPhone")}
            <input
              ref={box}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              maxLength={20}
              placeholder="010-0000-0000"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setMessage("");
              }}
              aria-invalid={message !== ""}
              aria-describedby="pay-hint pay-error"
              className="tabular h-12 rounded-lg border border-felt-950/30 bg-white px-3 text-base font-normal"
            />
          </label>
        )}
        <p id="pay-error" role="alert" className="text-sm font-bold text-red-800 empty:hidden">
          {message}
        </p>
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? t("payOpening") : t("payNow").replace("{price}", shown ? won(shown.price, lang) : "")}
        </button>
        <p id="pay-hint" className="text-xs leading-snug text-felt-950/75">
          {PAYAPP && t("buyPhoneHint")} {t("payAgree")}{" "}
          <Link href="/terms/" className="font-bold underline underline-offset-4">
            {t("storeTerms")}
          </Link>
        </p>
      </form>
    </ExplainSheet>
  );
}

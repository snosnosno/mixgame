"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { PRODUCTS } from "@/credits/catalog";
import type { Buyer } from "@/credits/client";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { ExplainSheet } from "../ExplainSheet";
import { useBuy, won } from "./Credits";

type Product = (typeof PRODUCTS)[number];
const BUYER_KEY = "mixgame-buyer";
const isMobile = (v: string) => /^01[016789]\d{7,8}$/.test(v.replace(/[\s-]/g, ""));
/** KICC takes a name of up to 10 Korean letters (20 bytes in EUC-KR). */
const isName = (v: string) => v.trim() !== "" && new TextEncoder().encode(v.trim()).length <= 30;

/** What was typed last time on this device, so that the next purchase is one tap. */
function savedBuyer(): Buyer | null {
  try {
    const v = JSON.parse(localStorage.getItem(BUYER_KEY) ?? "null") as Partial<Buyer> | null;
    return v && typeof v.name === "string" && typeof v.phone === "string" && isName(v.name) && isMobile(v.phone) ? { name: v.name, phone: v.phone } : null;
  } catch {
    return null;
  }
}

/**
 * The one step between picking a product and paying: the price and the terms, and the name
 * and mobile number the card side gets. `onWindowClosed`: the payment window closed again without a payment; "" or why.
 */
export function PaySheet({ product, onClose, onWindowClosed }: { product: Product | null; onClose: () => void; onWindowClosed: (message: string) => void }) {
  const { lang, t } = useI18n();
  const buy = useBuy();
  const nameBox = useRef<HTMLInputElement>(null);
  const phoneBox = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // Kept while the sheet closes, so its text does not vanish first.
  const [shown, setShown] = useState<Product | null>(null);
  if (product && product !== shown) setShown(product);

  useEffect(() => {
    if (!product) return;
    const saved = savedBuyer();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads this device's storage when the sheet opens
    setName((now) => now || (saved?.name ?? ""));
    setPhone((now) => now || (saved?.phone ?? ""));
    setMessage("");
    if (!saved) nameBox.current?.focus();
  }, [product]);

  const pay = async () => {
    if (!shown || busy) return;
    if (!isName(name)) {
      setMessage(t("buyBadName"));
      nameBox.current?.focus();
      return;
    }
    if (!isMobile(phone)) {
      setMessage(t("buyBadPhone"));
      phoneBox.current?.focus();
      return;
    }
    setBusy(true);
    setMessage("");
    track("buy-click", shown.id);
    try {
      localStorage.setItem(BUYER_KEY, JSON.stringify({ name: name.trim(), phone: phone.trim() }));
    } catch {
      // Storage blocked: asked for again next time.
    }
    // On a PC the payment window is drawn inside this page, and an open dialog would cover it.
    let left = false;
    const failed = await buy(shown, { name, phone }, () => {
      left = true;
      flushSync(onClose); // really closed before the window opens
    });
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
        <label className="flex flex-col gap-1 text-sm font-bold">
          {t("buyName")}
          <input
            ref={nameBox}
            type="text"
            autoComplete="name"
            maxLength={30}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setMessage("");
            }}
            aria-describedby="pay-hint pay-error"
            className="tabular h-12 rounded-lg border border-felt-950/30 bg-white px-3 text-base font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          {t("buyPhone")}
          <input
            ref={phoneBox}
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
            aria-describedby="pay-hint pay-error"
            className="tabular h-12 rounded-lg border border-felt-950/30 bg-white px-3 text-base font-normal"
          />
        </label>
        <p id="pay-error" role="alert" className="text-sm font-bold text-red-800 empty:hidden">
          {message}
        </p>
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? t("payOpening") : t("payNow").replace("{price}", shown ? won(shown.price, lang) : "")}
        </button>
        <p id="pay-hint" className="text-xs leading-snug text-felt-950/75">
          {t("buyBuyerHint")} {t("payAgree")}{" "}
          <Link href="/terms/" className="font-bold underline underline-offset-4">
            {t("storeTerms")}
          </Link>
        </p>
      </form>
    </ExplainSheet>
  );
}

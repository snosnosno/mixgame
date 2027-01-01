"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CREDIT_WON, type Product } from "@/credits/catalog";
import { loadPortOne, METHODS, type Buyer, type Transfer } from "@/credits/client";
import { WAYS } from "@/credits/enabled";
import type { PayMethod } from "@/credits/payMethods";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { ExplainSheet } from "../ExplainSheet";
import { useCredits } from "@/stores/credits";
import { useBuy, useCreditError, useProductName, won } from "./Credits";
import { TransferDetails } from "./Transfer";

const BUYER_KEY = "mixgame-buyer";
const METHOD_KEYS = { card: "payCard", kakaopay: "payKakao", naverpay: "payNaver", tosspay: "payToss", samsungpay: "paySamsung", transfer: "payTransfer" } as const;
const isMobile = (v: string) => /^01[016789]\d{7,8}$/.test(v.replace(/[\s-]/g, ""));
/** KICC takes a name of up to 10 Korean letters (20 bytes in EUC-KR). */
const isName = (v: string) => v.trim() !== "" && new TextEncoder().encode(v.trim()).length <= 30;

/** What was typed last time on this device, so that the next purchase is one tap. A bank transfer keeps a name without a number. */
function savedBuyer(): (Buyer & { method?: unknown }) | null {
  try {
    const v = JSON.parse(localStorage.getItem(BUYER_KEY) ?? "null") as (Partial<Buyer> & { method?: unknown }) | null;
    return v && typeof v.name === "string" && typeof v.phone === "string" && isName(v.name) && (v.phone === "" || isMobile(v.phone)) ? { name: v.name, phone: v.phone, method: v.method } : null;
  } catch {
    return null;
  }
}

/**
 * The one step between picking a product and paying: the price and the terms, and the name
 * and mobile number the card side gets. A bank transfer ends here, with where to send the money;
 * `onOrdered` tells the store to list it. `onWindowClosed`: the payment window closed again without a payment; "" or why.
 */
export function PaySheet({ product, onClose, onWindowClosed, onOrdered }: { product: Product | null; onClose: () => void; onWindowClosed: (message: string) => void; onOrdered: () => void }) {
  const { lang, t } = useI18n();
  const buy = useBuy();
  const nameOf = useProductName();
  const order = useCredits((s) => s.transfer);
  const errorText = useCreditError();
  const nameBox = useRef<HTMLInputElement>(null);
  const phoneBox = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState<PayMethod>(METHODS[0]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ordered, setOrdered] = useState<Transfer | null>(null);
  // Kept while the sheet closes, so its text does not vanish first.
  const [shown, setShown] = useState<Product | null>(null);
  if (product && product !== shown) setShown(product);

  useEffect(() => {
    if (!product) return;
    if (WAYS.length > 0) void loadPortOne().catch(() => {}); // asked for again, with its error shown, when paying
    const saved = savedBuyer();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads this device's storage when the sheet opens
    setName((now) => now || (saved?.name ?? ""));
    setPhone((now) => now || (saved?.phone ?? ""));
    setMethod((now) => METHODS.find((m) => m === saved?.method) ?? now);
    setMessage("");
    setOrdered(null);
    if (!saved) nameBox.current?.focus();
  }, [product]);

  const pay = async () => {
    if (!shown || busy) return;
    if (!isName(name)) {
      setMessage(t("buyBadName"));
      nameBox.current?.focus();
      return;
    }
    if (method !== "transfer" && !isMobile(phone)) {
      setMessage(t("buyBadPhone"));
      phoneBox.current?.focus();
      return;
    }
    setBusy(true);
    setMessage("");
    track("buy-click", shown.id);
    try {
      localStorage.setItem(BUYER_KEY, JSON.stringify({ name: name.trim(), phone: phone.trim(), method }));
    } catch {
      // Storage blocked: asked for again next time.
    }
    if (method === "transfer") {
      const r = await order(shown.id, name.trim());
      if (r.ok) {
        track("transfer-order", shown.id);
        setOrdered(r.transfer);
        onOrdered();
      } else setMessage(errorText(r.error));
      setBusy(false);
      return;
    }
    // On a PC the payment window is drawn inside this page, and an open dialog would cover it.
    let left = false;
    const failed = await buy(shown, { name, phone }, method, () => {
      left = true;
      flushSync(onClose); // really closed before the window opens
    });
    if (left) onWindowClosed(failed);
    else setMessage(failed);
    setBusy(false);
  };

  const item = !shown ? "" : nameOf(shown);
  return (
    <ExplainSheet open={product !== null} title={item} onClose={onClose}>
      {ordered ? (
        <TransferDetails transfer={ordered} />
      ) : (
      <form
        noValidate
        className="flex flex-col gap-3 break-keep"
        onSubmit={(e) => {
          e.preventDefault();
          void pay();
        }}
      >
        {shown?.kind === "skin" && (
          <p className="text-sm leading-snug">
            <b className="tabular">{t("skinPlus").replace("{n}", String(shown.credits))}</b> · {t("skinRuns").replace("{n}", String(shown.days))} {t("refundSkin").replace("{won}", won(CREDIT_WON, lang))}
          </p>
        )}
        {/* One way to pay: nothing to pick. */}
        {METHODS.length > 1 && (
          <fieldset>
            <legend className="mb-1 text-sm font-bold">{t("payMethod")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <label
                  key={m}
                  className="flex h-12 cursor-pointer items-center gap-2 rounded-lg border border-felt-950/30 bg-white px-3 text-base has-checked:border-felt-800 has-checked:font-bold has-checked:ring-1 has-checked:ring-felt-800 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-gold-500"
                >
                  <input type="radio" name="pay-method" value={m} checked={method === m} onChange={() => {
                      setMethod(m);
                      setMessage("");
                    }} className="size-4 accent-felt-800" />
                  {t(METHOD_KEYS[m])}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="flex flex-col gap-1 text-sm font-bold">
          {t(method === "transfer" ? "transferName" : "buyName")}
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
        {method !== "transfer" && <label className="flex flex-col gap-1 text-sm font-bold">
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
        </label>}
        <p id="pay-error" role="alert" className="text-sm font-bold text-red-800 empty:hidden">
          {message}
        </p>
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? t(method === "transfer" ? "transferOrdering" : "payOpening") : t(method === "transfer" ? "transferNow" : "payNow").replace("{price}", shown ? won(shown.price, lang) : "")}
        </button>
        <p id="pay-hint" className="text-xs leading-snug text-felt-950/75">
          {t(method === "transfer" ? "transferHint" : "buyBuyerHint")} {t(method === "transfer" ? "transferAgree" : "payAgree")}{" "}
          <Link href="/terms/" className="font-bold underline underline-offset-4">
            {t("storeTerms")}
          </Link>
        </p>
        <p className="text-xs leading-snug text-felt-950/75">{t("payMinor")}</p>
      </form>
      )}
    </ExplainSheet>
  );
}

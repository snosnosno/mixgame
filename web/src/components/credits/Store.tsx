"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { AD_CAP, EARN, PRODUCTS, productById, type Product } from "@/credits/catalog";
import { api, canBuy, remoteMode, TEST_PAYMENTS, type PaidOrder } from "@/credits/client";
import { track } from "@/lib/analytics";
import { BUSINESS } from "@/lib/business";
import { useAccess, useCreditToday, useCredits, useCreditState, useSignupBonus } from "@/stores/credits";
import { BusinessFooter } from "../BusinessInfo";
import { PageShell } from "../Shell";
import { Themes } from "./Themes";
import { Skins } from "./Skins";
import { SKINS_ENABLED } from "@/credits/enabled";
import { BuyNotice, RewardedAdButton, useCreditError, useProductName, won } from "./Credits";
import { REWARDED_ENABLED } from "@/ads/rewarded";
import { Account } from "./Account";
import { PaySheet } from "./PaySheet";
import { usePlayPurchase, useShop } from "./useShop";
import { inPlayApp } from "@/credits/play";

/** Credit packs leave the store once the skins, which come with credits, are on sale. */
const PACKS_ON_SALE = !SKINS_ENABLED;

const byKind = (kind: Product["kind"]) => PRODUCTS.filter((p) => p.kind === kind);
const PICK_KEY = "dm-pick";
const PICK_MS = 3_600_000;
/** Remembers what a logged-out player wanted to buy, on the device: a confirmation mail may open a new tab. */
function rememberPick(id: string) {
  try {
    localStorage.setItem(PICK_KEY, JSON.stringify({ id, at: Date.now() }));
  } catch {
    // Storage blocked: the player picks again after logging in.
  }
}
/** The product to go on with, once, for an hour. */
function takePick(): unknown {
  try {
    const saved = JSON.parse(localStorage.getItem(PICK_KEY) ?? "null") as { id?: unknown; at?: unknown } | null;
    localStorage.removeItem(PICK_KEY);
    return saved && typeof saved.at === "number" && Date.now() - saved.at < PICK_MS ? saved.id : null;
  } catch {
    return null;
  }
}

/** One store section (a link target: /store/#credits, #pass), its refund rule under it. */
function Section({ id, title, refund, children }: { id: string; title: string; refund: MessageKey; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <section id={id} className="panel flex scroll-mt-4 flex-col gap-3 p-4" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-lg font-extrabold">
        {title}
      </h2>
      {children}
      <p className="mt-auto text-[13px] leading-snug text-white/70">{t(refund)}</p>
    </section>
  );
}

/** A one-off product (the pass): what it does, its price, and a buy button or its status. */
function ItemSection({
  id,
  product,
  price,
  sold,
  title,
  body,
  refund,
  status,
  action,
  onBuy,
}: {
  id: string;
  product: Product;
  price: string;
  /** Whether it can be bought right now. */
  sold: boolean;
  title: string;
  body: string;
  refund: MessageKey;
  /** Shown in place of the button (bought already), or above the row when there is one (pass running). */
  status: string | null;
  /** Button text; null: no button. */
  action: string | null;
  onBuy: (p: Product) => void;
}) {
  return (
    <Section id={id} title={title} refund={refund}>
      <p className="text-sm leading-snug text-white/80">{body}</p>
      {status && action && <p className="text-sm font-bold text-win">{status}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="tabular text-2xl font-black text-gold-200">{price}</span>
        {status && !action && <span className="text-sm font-bold text-win">{status}</span>}
        {action && (
          <button type="button" className="btn-primary h-11 px-4 py-0 text-sm" aria-label={`${title} ${action}`} disabled={!sold} onClick={() => onBuy(product)}>
            {action}
          </button>
        )}
      </div>
    </Section>
  );
}

/** The player's payments with their order numbers, and how to ask for a refund. */
function Orders() {
  const { lang, t } = useI18n();
  const nameOf = useProductName();
  const accountId = useCredits((s) => s.accountId);
  const currentToken = useCredits((s) => s.currentToken);
  const [orders, setOrders] = useState<PaidOrder[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!remoteMode() || !accountId) return;
    let here = true;
    currentToken()
      .then((token) => (token ? api.orders(token) : []))
      .then(
      (o) => here && (setOrders(o), setFailed(false)),
      () => here && setFailed(true),
    );
    return () => {
      here = false;
    };
  }, [accountId, currentToken]);
  if (!remoteMode() || (!failed && !orders?.length)) return null;
  const orderItem = (o: PaidOrder) => {
    const product = productById(o.productId);
    return product ? nameOf(product) : t("creditsN").replace("{n}", String(o.credits));
  };
  const mail = (o: PaidOrder) =>
    `mailto:${BUSINESS.email}?subject=${encodeURIComponent(`${t("refundMailTitle")} ${o.orderId}`)}&body=${encodeURIComponent(`${t("orderNo")}: ${o.orderId}\n${t("storeAccount")}: ${accountId ?? ""}\n`)}`;
  return (
    <section className="panel p-4" aria-labelledby="orders-title">
      <h2 id="orders-title" className="mb-2 text-lg font-extrabold">
        {t("storeOrders")}
      </h2>
      {failed && <p className="text-sm text-white/75">{t("ordersFailed")}</p>}
      <ul className="divide-y divide-white/10">
        {orders?.map((o) => (
          <li key={o.orderId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm">
            <span className="flex min-w-0 flex-col">
              <span className="tabular font-bold">
                {orderItem(o)} · {won(o.amount, lang)}
              </span>
              <span className="tabular text-xs text-white/65">
                {new Date(o.paidAt).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US")} · {t("orderNo")} <code className="break-all font-mono">{o.orderId}</code>
              </span>
            </span>
            {o.refunded > 0 ? (
              <span className="tabular font-bold text-white/75">{t("orderRefunded").replace("{price}", won(o.refunded, lang))}</span>
            ) : (
              BUSINESS.email && (
                <a href={mail(o)} className="inline-flex min-h-11 items-center font-bold text-gold-300 underline underline-offset-4">
                  {t("refundAsk")}
                </a>
              )
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Recovery() {
  const { t } = useI18n();
  const token = useCredits((s) => s.token);
  const accountId = useCredits((s) => s.accountId);
  const restore = useCredits((s) => s.restore);
  const member = useCredits((s) => s.member);
  const errorText = useCreditError();
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  if (!remoteMode()) return <p className="px-1 text-xs text-white/55">{t("storeLocalNote")}</p>;
  // A member logs in on other devices instead: the old code no longer works after sign-up.
  if (member) return null;
  return (
    <section className="panel flex flex-col gap-2 p-4" aria-labelledby="recovery-title">
      <h2 id="recovery-title" className="text-lg font-extrabold">
        {t("storeRecovery")}
      </h2>
      {accountId && (
        <p className="text-sm">
          <span className="eyebrow mr-2">{t("storeAccount")}</span>
          <code className="font-mono text-xs">{accountId}</code>
        </p>
      )}
      <p className="text-xs leading-snug text-white/65">{t("storeRecoveryHint")}</p>
      {shown && token ? (
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-black/40 px-2 py-2 font-mono text-xs">{token}</code>
          <button
            type="button"
            className="btn-ghost h-11 px-3 py-0 text-sm"
            onClick={() => void navigator.clipboard?.writeText(token).then(() => setCopied(true))}
          >
            {copied ? t("storeRecoveryCopied") : t("storeRecoveryCopy")}
          </button>
        </div>
      ) : (
        <button type="button" className="btn-ghost h-11 py-0 text-sm" onClick={() => setShown(true)} disabled={!token}>
          {t("storeRecoveryShow")}
        </button>
      )}
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await restore(code);
          setMessage(r.ok ? t("storeRestoreDone") : errorText(r.error));
        }}
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-label={t("storeRestore")}
          placeholder={t("storeRestore")}
          className="h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-3 text-base"
          maxLength={200}
        />
        <button type="submit" className="btn-ghost h-11 px-3 py-0 text-sm" disabled={code.trim().length < 20}>
          {t("confirm")}
        </button>
      </form>
      {message && <p className="text-sm font-bold text-gold-200">{message}</p>}
    </section>
  );
}

/** /store/ while credits are off: nothing links here, but old links and bookmarks may. */
export function StoreClosed() {
  const { t } = useI18n();
  return (
    <PageShell title={t("storeTitle")}>
      <p className="panel p-4 text-sm leading-relaxed text-white/85">{t("storeClosed")}</p>
    </PageShell>
  );
}

/** Ledger entries worth listing: rounds paid by free rounds or a pass move no credits. */
const SILENT = ["freePlay", "passPlay"];
/** Lines of the history before "more". */
const HISTORY_FIRST = 5;

/** S13: the store — balance, skins or credit packs, the 30-day pass, ways to earn, history and recovery. */
export function Store() {
  const { lang, t } = useI18n();
  const state = useCreditState();
  const entries = useCredits((s) => s.entries);
  const online = useCredits((s) => s.online);
  const today = useCreditToday();
  const bonus = useSignupBonus();
  const passOn = useAccess(today) === "pass";
  const member = useCredits((s) => s.member);
  const shop = useShop();
  const play = usePlayPurchase(shop.inApp);
  const [allHistory, setAllHistory] = useState(false);
  const [loginNotice, setLoginNotice] = useState("");
  const [picked, setPicked] = useState<Product | null>(null);
  /** What went wrong in a payment window that has closed again (on a PC). */
  const [message, setMessage] = useState("");
  useEffect(() => track("store-view"), []);
  // Logged in after picking a product (also back from the confirmation mail): go on to pay for it.
  useEffect(() => {
    // In the Android app Google's sheet opens only from a tap, so the player picks again.
    if (inPlayApp() || !canBuy() || !member) return;
    const p = productById(takePick());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads this device's storage once the login is there
    if (p && (PACKS_ON_SALE || p.kind !== "credits")) setPicked(p);
  }, [member]);
  const onBuy = (p: Product) => {
    setMessage("");
    if (!member) {
      track("buy-login", p.id);
      rememberPick(p.id);
      setLoginNotice(t("account_thenPay"));
      document.getElementById("account")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (shop.inApp) void play.buy(p);
    else setPicked(p);
  };
  const date = (iso: string) => new Date(iso).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { year: "numeric", month: "long", day: "numeric" });
  const [pass] = byKind("pass");
  const earnList: { label: string; n: string }[] = [
    // A pass hides the rewarded ad button (RewardedAdButton), so its row goes too.
    ...(REWARDED_ENABLED && !passOn ? [{ label: t("earn_ad").replace("{cap}", String(AD_CAP)), n: `+${EARN.ad}` }] : []),
    ...(bonus ? [{ label: t("earn_signup"), n: `+${EARN.welcome}` }] : []),
    { label: t("earn_daily"), n: `+${EARN.daily}` },
  ];
  const history = entries.filter((e) => !SILENT.includes(e.reason));

  return (
    <PageShell title={t("storeTitle")}>
      <div className="flex flex-col gap-4">
        <section className="panel flex flex-col gap-4 p-4" aria-label={t("storeBalance")}>
          <div className="flex items-center gap-4">
          <span aria-hidden className="text-4xl">
            🪙
          </span>
          <span className="flex flex-1 flex-col">
            <span className="eyebrow">{t("storeBalance")}</span>
            <span className="tabular text-3xl font-black text-gold-300">{state.total}</span>
          </span>
          <dl className="tabular grid grid-cols-2 gap-x-3 text-right text-xs text-white/65">
            <dt>{t("creditsFree")}</dt>
            <dd className="font-bold text-white/90">{state.free}</dd>
            <dt>{t("creditsPaid")}</dt>
            <dd className="font-bold text-white/90">{state.paid}</dd>
          </dl>
          </div>
          <div className="flex flex-col gap-2 border-t border-white/10 pt-3 text-[13px] leading-relaxed text-white/75">
            <p>{t("storeIntro")}</p>
            <p>{t("storeNoCash")}</p>
          </div>
        </section>
        {!online && <p className="rounded-xl bg-lose/15 px-3 py-2 text-sm text-red-100">{t("storeOffline")}</p>}
        {!shop.inApp && shop.open && TEST_PAYMENTS && (
          <p role="note" className="rounded-xl border border-gold-400/35 bg-gold-400/10 px-3 py-2 text-sm leading-snug">
            {t("storeTestPayments")}
          </p>
        )}
        {message && (
          <p role="alert" className="rounded-xl bg-lose/15 px-3 py-2 text-sm font-bold text-red-100">
            {message}
          </p>
        )}
        {play.message && (
          <p role={play.message.ok ? "status" : "alert"} className={`rounded-xl px-3 py-2 text-sm font-bold ${play.message.ok ? "bg-win/15 text-win" : "bg-lose/15 text-red-100"}`}>
            {play.message.text}
          </p>
        )}
        {!shop.open && (
          <p role="note" className="rounded-xl border border-gold-400/35 bg-gold-400/10 px-3 py-2.5 text-sm leading-snug">
            {t("storeBuyUnavailable")}
          </p>
        )}

        {SKINS_ENABLED && <Skins shop={shop} onBuy={onBuy} />}

        <div className={`grid gap-4 ${PACKS_ON_SALE ? "md:grid-cols-2" : ""}`}>
        {PACKS_ON_SALE && <Section id="credits" title={t("storeBuy")} refund="refundCredits">
          <ul className="grid grid-cols-2 gap-2">
            {byKind("credits").map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={!shop.sells(p)}
                  aria-label={t("buyFor").replace("{price}", shop.price(p)).replace("{n}", String(p.credits))}
                  onClick={() => onBuy(p)}
                  className="group flex h-full w-full flex-col items-center gap-1 rounded-2xl border border-gold-400/30 bg-gold-400/[0.07] p-2 pt-3 transition enabled:hover:border-gold-300 enabled:active:scale-[0.98]"
                >
                  <span className="tabular text-2xl font-black text-gold-200">🪙 {p.credits}</span>
                  <span className="tabular text-xs text-white/70">{t("storePerPlay").replace("{price}", won(Math.round(p.price / p.credits), lang))}</span>
                  {/* The price stays easy to read while nothing can be bought yet. */}
                  <span className="tabular mt-1.5 flex h-11 w-full items-center justify-center rounded-xl bg-white/10 text-base font-extrabold text-white group-enabled:bg-gold-400 group-enabled:text-felt-950">{shop.price(p)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>}

        <ItemSection
          id="pass"
          product={pass}
          price={shop.price(pass)}
          sold={shop.sells(pass)}
          title={t("passTitle")}
          body={t("passBody")}
          refund="refundPass"
          status={passOn && state.passUntil ? t("passUntil").replace("{date}", date(state.passUntil)) : null}
          action={passOn ? t("passExtend") : t("buyAt").replace("{price}", shop.price(pass))}
          onBuy={onBuy}
        />

        </div>

        <BuyNotice />
        {/* The web pay sheet says this before paying; Google's sheet does not. */}
        {shop.inApp && <p className="-mt-2 px-1 text-xs leading-relaxed text-white/70">{t("payAgree")} {t("payMinor")}</p>}

        <Account notice={loginNotice} />

        <Themes />

        <div className="grid items-start gap-4 md:grid-cols-2">
        <section className="panel p-4" aria-labelledby="earn-title">
          <h2 id="earn-title" className="mb-2 text-lg font-extrabold">
            {t("storeEarn")}
          </h2>
          <ul className="space-y-1.5 text-sm">
            {earnList.map((x) => (
              <li key={x.label} className="flex justify-between gap-3">
                <span className="text-white/80">{x.label}</span>
                <b className="tabular shrink-0 text-gold-300">{x.n}</b>
              </li>
            ))}
          </ul>
          {REWARDED_ENABLED && (
            <div className="mt-3">
              <RewardedAdButton />
            </div>
          )}
        </section>

        <section className="panel p-4" aria-labelledby="history-title">
          <h2 id="history-title" className="mb-2 text-lg font-extrabold">
            {t("storeHistory")}
          </h2>
          {history.length === 0 ? (
            <p className="text-sm text-white/60">{t("storeHistoryEmpty")}</p>
          ) : (
            <ol className="space-y-1 text-sm">
              {[...history]
                .reverse()
                .slice(0, allHistory ? 20 : HISTORY_FIRST)
                .map((e, i) => (
                  <li key={`${e.reason}|${e.ref}|${e.kind}|${i}`} className="flex justify-between gap-3 py-0.5">
                    <span className="text-white/80">
                      {t(`reason_${e.reason}` as MessageKey) || e.reason}
                      <span className="tabular ml-2 text-xs text-white/60">{e.at.slice(0, 10)}</span>
                    </span>
                    {/* A pass purchase moves no credits: no number. */}
                    {e.delta !== 0 && (
                      <b className={`tabular shrink-0 ${e.delta > 0 ? "text-win" : "text-white/70"}`}>
                        {e.delta > 0 ? "+" : ""}
                        {e.delta}
                      </b>
                    )}
                  </li>
                ))}
            </ol>
          )}
          {!allHistory && history.length > HISTORY_FIRST && (
            <button type="button" className="mt-1 min-h-11 text-sm font-bold text-gold-300 underline underline-offset-4" onClick={() => setAllHistory(true)}>
              {t("storeHistoryMore")}
            </button>
          )}
        </section>
        </div>

        <Orders />

        <Recovery />

        <BusinessFooter />
      </div>
      <PaySheet product={picked} onClose={() => setPicked(null)} onWindowClosed={setMessage} />
    </PageShell>
  );
}

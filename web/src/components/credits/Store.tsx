"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { AD_CAP, allPacksCost, COSTS, DRILL_CAP, EARN, PACK_IDS, PACKS, PRODUCTS, type PackId } from "@/credits/catalog";
import { accessFor } from "@/credits/ledger";
import { api, canBuy, remoteMode, type PaidOrder } from "@/credits/client";
import { BUSINESS } from "@/lib/business";
import { useCredits, useCreditState } from "@/stores/credits";
import { useToday } from "@/lib/useToday";
import { getVariant } from "@/poker/variants/registry";
import { PageShell } from "../Shell";
import { ADS_ENABLED, BuyNotice, packName, RewardedAdButton, useBuy, useCreditError, won } from "./Credits";
import { REWARDED_ENABLED } from "@/ads/rewarded";

function PackRow({ pack, today, onMessage }: { pack: PackId; today: string | null; onMessage: (m: string) => void }) {
  const { lang, t } = useI18n();
  const state = useCreditState();
  const spend = useCredits((s) => s.spend);
  const errorText = useCreditError();
  const [busy, setBusy] = useState(false);
  const access = accessFor(state, pack, today);
  const act = async (sink: "unlock" | "day") => {
    setBusy(true);
    const r = await spend(sink, pack);
    setBusy(false);
    onMessage(r.ok ? "" : errorText(r.error));
  };
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-3 sm:flex-row sm:items-center">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-extrabold">
          {access === "unlocked" ? "✅" : access === "dayPass" ? "🎟️" : "🔒"} {packName(pack, lang)}
        </span>
        <span className="flex flex-wrap gap-1 pt-1">
          {PACKS[pack].map((v) => (
            <span key={v} className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-white/80">
              {getVariant(v).short}
            </span>
          ))}
        </span>
      </span>
      {access === "unlocked" ? (
        <span className="text-sm font-bold text-win">{t("packOpen")}</span>
      ) : (
        <span className="flex gap-2">
          {access === "dayPass" ? (
            <span className="flex items-center px-2 text-xs font-bold text-gold-200">{t("packDayActive")}</span>
          ) : (
            <button type="button" className="btn-ghost h-10 px-3 py-0 text-sm" disabled={busy || state.total < COSTS.day} onClick={() => act("day")}>
              {t("packDay").replace("{n}", String(COSTS.day))}
            </button>
          )}
          <button type="button" className="btn-primary h-10 px-3 py-0 text-sm" disabled={busy || state.total < COSTS.unlock} onClick={() => act("unlock")}>
            🪙 {COSTS.unlock}
            <span className="sr-only"> {t("packUnlock").replace("{n}", String(COSTS.unlock))}</span>
          </button>
        </span>
      )}
    </li>
  );
}

/** Every closed pack at once, for one pack less. Shown while it saves something (three packs up). */
function AllPacks({ onMessage }: { onMessage: (m: string) => void }) {
  const { t } = useI18n();
  const state = useCreditState();
  const spend = useCredits((s) => s.spend);
  const errorText = useCreditError();
  const [busy, setBusy] = useState(false);
  const closed = PACK_IDS.length - state.unlocked.length;
  const cost = allPacksCost(closed);
  if (cost === null) return null;
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-gold-400/45 bg-gold-400/10 px-3 py-3 sm:flex-row sm:items-center">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-extrabold">{t(closed === PACK_IDS.length ? "allPacks" : "allPacksRest")}</span>
        <span className="text-xs text-white/75">{t("allPacksHint").replace("{n}", String(closed)).replace("{full}", String(closed * COSTS.unlock))}</span>
      </span>
      <button
        type="button"
        className="btn-primary h-10 px-3 py-0 text-sm"
        disabled={busy || state.total < cost}
        onClick={async () => {
          setBusy(true);
          const r = await spend("all");
          setBusy(false);
          onMessage(r.ok ? "" : errorText(r.error));
        }}
      >
        {t("packUnlock").replace("{n}", String(cost))}
      </button>
    </li>
  );
}

/** The player's payments with their order numbers, and how to ask for a refund. */
function Orders() {
  const { lang, t } = useI18n();
  const token = useCredits((s) => s.token);
  const accountId = useCredits((s) => s.accountId);
  const [orders, setOrders] = useState<PaidOrder[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!remoteMode() || !token) return;
    let here = true;
    api.orders(token).then(
      (o) => here && (setOrders(o), setFailed(false)),
      () => here && setFailed(true),
    );
    return () => {
      here = false;
    };
  }, [token]);
  if (!remoteMode() || (!failed && !orders?.length)) return null;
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
                {t("creditsN").replace("{n}", String(o.credits))} · {won(o.amount, lang)}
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
  const errorText = useCreditError();
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  if (!remoteMode()) return <p className="px-1 text-xs text-white/55">{t("storeLocalNote")}</p>;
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
            className="btn-ghost h-10 px-3 py-0 text-sm"
            onClick={() => void navigator.clipboard?.writeText(token).then(() => setCopied(true))}
          >
            {copied ? t("storeRecoveryCopied") : t("storeRecoveryCopy")}
          </button>
        </div>
      ) : (
        <button type="button" className="btn-ghost h-10 py-0 text-sm" onClick={() => setShown(true)} disabled={!token}>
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
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-3 text-sm"
          maxLength={200}
        />
        <button type="submit" className="btn-ghost h-10 px-3 py-0 text-sm" disabled={code.trim().length < 20}>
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

/** S13: the credit store — balance, packs, buying credits, ways to earn, history and recovery. */
export function Store() {
  const { lang, t } = useI18n();
  const state = useCreditState();
  const entries = useCredits((s) => s.entries);
  const online = useCredits((s) => s.online);
  const buy = useBuy();
  const spend = useCredits((s) => s.spend);
  const errorText = useCreditError();
  const today = useToday();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = PRODUCTS[0].price / PRODUCTS[0].credits;
  const earnList: { label: string; n: string }[] = [
    ...(REWARDED_ENABLED ? [{ label: t("earn_ad").replace("{cap}", String(AD_CAP)), n: `+${EARN.ad}` }] : []),
    { label: t("earn_drill").replace("{cap}", String(DRILL_CAP)), n: `+${EARN.drill}` },
    { label: t("earn_daily"), n: `+${EARN.daily}` },
    { label: t("earn_daily7"), n: `+${EARN.daily7}` },
    { label: t("earn_badge"), n: `+${EARN.badge}` },
    { label: t("earn_rank"), n: `+${EARN.rank}` },
  ];

  return (
    <PageShell title={t("storeTitle")}>
      <div className="flex flex-col gap-5">
        <p className="px-1 text-sm leading-snug text-white/75">{t("storeIntro")}</p>

        <section className="panel flex items-center gap-4 px-4 py-4" aria-label={t("storeBalance")}>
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
        </section>
        {!online && <p className="rounded-xl bg-lose/15 px-3 py-2 text-sm text-red-100">{t("storeOffline")}</p>}
        {message && (
          <p role="alert" className="rounded-xl bg-lose/15 px-3 py-2 text-sm font-bold text-red-100">
            {message}
          </p>
        )}

        <section aria-labelledby="packs-title">
          <h2 id="packs-title" className="eyebrow mb-2 px-1">
            {t("storePacks")}
          </h2>
          <ul className="flex flex-col gap-2">
            <AllPacks onMessage={setMessage} />
            {PACK_IDS.map((p) => (
              <PackRow key={p} pack={p} today={today} onMessage={setMessage} />
            ))}
          </ul>
        </section>

        <section aria-labelledby="buy-title">
          <h2 id="buy-title" className="eyebrow mb-2 px-1">
            {t("storeBuy")}
          </h2>
          {!canBuy() && <p className="mb-2 px-1 text-xs text-white/60">{t("storeBuyUnavailable")}</p>}
          <ul className="grid grid-cols-3 gap-2">
            {PRODUCTS.map((p) => {
              const bonus = Math.round((base * p.credits) / p.price * 100 - 100);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={!canBuy() || busy}
                    onClick={async () => {
                      setBusy(true);
                      setMessage("");
                      setMessage(await buy(p));
                      setBusy(false);
                    }}
                    className="flex h-full w-full flex-col items-center gap-1 rounded-2xl border border-gold-400/30 bg-gradient-to-b from-gold-400/15 to-transparent px-2 py-3 transition hover:border-gold-300 active:scale-[0.98] disabled:opacity-50"
                  >
                    <span className="tabular text-xl font-black text-gold-200">🪙 {p.credits}</span>
                    <span className="tabular text-sm font-bold">{won(p.price, lang)}</span>
                    {bonus > 0 && <span className="rounded-full bg-win/20 px-2 text-[11px] font-bold text-win">{t("storeBonus").replace("{n}", String(bonus))}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-2">
            <BuyNotice />
          </div>
        </section>

        {ADS_ENABLED && (
          <section className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-3">
            <span className="font-extrabold">{t("noAdsTitle")}</span>
            {state.noAds ? (
              <span className="text-sm font-bold text-win">{t("noAdsOn")}</span>
            ) : (
              <button
                type="button"
                className="btn-ghost h-10 px-3 py-0 text-sm"
                disabled={busy || state.total < COSTS.noAds}
                onClick={async () => {
                  const r = await spend("noAds");
                  setMessage(r.ok ? "" : errorText(r.error));
                }}
              >
                {t("noAdsBuy").replace("{n}", String(COSTS.noAds))}
              </button>
            )}
          </section>
        )}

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
          {entries.length === 0 ? (
            <p className="text-sm text-white/60">{t("storeHistoryEmpty")}</p>
          ) : (
            <ol className="space-y-1 text-sm">
              {[...entries]
                .reverse()
                .slice(0, 20)
                .map((e, i) => (
                  <li key={`${e.reason}|${e.ref}|${e.kind}|${i}`} className="flex justify-between gap-3">
                    <span className="text-white/80">
                      {t(`reason_${e.reason}` as MessageKey) || e.reason}
                      <span className="tabular ml-2 text-xs text-white/45">{e.at.slice(0, 10)}</span>
                    </span>
                    <b className={`tabular shrink-0 ${e.delta > 0 ? "text-win" : "text-white/70"}`}>
                      {e.delta > 0 ? "+" : ""}
                      {e.delta}
                    </b>
                  </li>
                ))}
            </ol>
          )}
        </section>

        <Orders />

        <Recovery />

        <Link href="/terms/" className="self-center text-sm font-bold text-white/60 underline underline-offset-4 hover:text-white">
          {t("storeTerms")}
        </Link>
      </div>
    </PageShell>
  );
}

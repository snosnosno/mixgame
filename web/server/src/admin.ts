import { refundFor, replay } from "../../src/credits/ledger";
import { paymentsSql } from "./backup";
import { bearer, body, error, json, sameText, str } from "./http";
import { confirmTransfer, refundedWon, refundOrder, refundSent, syncOrder, type PaymentContext } from "./payments";
import { readVisits, VisitsError } from "./visits";
import { heldBy } from "./withdraw";

/** A short or missing token would be guessable: the operator API stays shut. */
const allowed = (req: Request, token: string | undefined) => !!token && token.length >= 16 && sameText(bearer(req), token);

/** The first of the last `days` days in Korea, today included. */
function firstDay(today: string, wanted: unknown) {
  const days = Math.min(92, Math.max(1, Math.trunc(Number(wanted)) || 30));
  return new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}

/** Operator API behind ADMIN_TOKEN: statistics, visits, accounts, refunds, grants. The page is adminPage.ts. */
export async function admin(req: Request, token: string | undefined, path: string, today: string, c: PaymentContext, visits: { token?: string; ownHosts: string[] }): Promise<Response> {
  if (!allowed(req, token)) return error("unauthorized", 401);
  if (req.method !== "POST") return error("notFound", 404);
  const { store, at } = c;
  const b = await body(req);

  if (path === "/v1/admin/stats") {
    const [stats, unspentPaid, orders, alerts, waiting] = await Promise.all([store.stats(firstDay(today, b.days)), store.unspentPaid(), store.recentOrders(20), store.alerts(), store.waitingTransfers(at)]);
    return json({ days: stats, unspentPaid, orders, alerts, waiting });
  }

  if (path === "/v1/admin/clear-alert") {
    await store.clearAlert(str(b.kind, 20));
    return json({ ok: true });
  }

  // The same file as the daily backup, to keep a copy outside Cloudflare.
  if (path === "/v1/admin/export") return json({ name: `dealer-master-payments-${today}.sql`, sql: await paymentsSql(store, at) });

  // Apart from the statistics: when GoatCounter is slow or down, sales and refunds still work.
  if (path === "/v1/admin/visits") {
    if (!visits.token) return error("visitsOff", 503);
    try {
      return json(await readVisits(c.fetcher, visits.token, new Date(`${firstDay(today, b.days)}T00:00:00+09:00`).toISOString(), at, visits.ownHosts));
    } catch (e) {
      if (e instanceof VisitsError) return error(e.message, 502);
      throw e;
    }
  }

  if (path === "/v1/admin/account") {
    // An account number, a member's email, or an order number to find whose it is.
    const q = str(b.q, 254).trim();
    const id = q.includes("@") ? await store.accountOfEmail(q) : ((await store.order(q))?.accountId ?? q);
    const account = id ? await store.account(id) : null;
    if (!account) return error("notFound", 404);
    const [entries, orders, refunds, member] = await Promise.all([store.entries(account.id), store.ordersOf(account.id), store.refundsOf(account.id), store.member(account.id)]);
    return json({
      account,
      member,
      state: replay(entries),
      entries: entries.slice(-100).reverse(),
      orders: orders.map((o) => {
        const own = refunds.filter((r) => r.orderId === o.orderId);
        return { ...o, refundable: o.status === "paid" ? refundFor(entries, o, refundedWon(own), at) : { credits: 0, amount: 0 }, refunds: own };
      }),
    });
  }

  if (path === "/v1/admin/refund") {
    const order = await store.order(str(b.orderId, 64));
    if (!order) return error("badOrder", 404);
    const r = await refundOrder(c, order, str(b.reason, 200).trim() || "고객 요청 환불");
    return r.ok ? json({ credits: r.credits, amount: r.amount, send: r.send }) : json({ error: r.error, code: r.code, message: r.message }, r.status);
  }

  // Bank transfers: the operator looks at the bank account, and says what came in and what went back.
  if (path === "/v1/admin/confirm-transfer") {
    const order = await store.order(str(b.orderId, 64));
    const result = order ? await confirmTransfer(c, order) : "badOrder";
    return result === "ok" ? json({ ok: true }) : error(result, 409);
  }
  if (path === "/v1/admin/refund-sent") {
    const order = await store.order(str(b.orderId, 64));
    return order && (await refundSent(c, order)) ? json({ ok: true }) : error("badOrder", 404);
  }

  if (path === "/v1/admin/sync") {
    const orderId = str(b.orderId, 64);
    const order = await store.order(orderId);
    if (!order) return error("badOrder", 404);
    if (order.provider !== "portone" || !c.portone) return error("providerOff", 503);
    const result = await syncOrder(c, orderId);
    return result === "unanswered" ? error("portoneUnavailable", 502) : json({ result });
  }

  if (path === "/v1/admin/grant") {
    const ref = str(b.ref, 60).trim();
    const credits = Number(b.credits);
    const account = await store.account(str(b.accountId, 40));
    if (!account || account.deleted || !ref || !Number.isInteger(credits) || credits <= 0 || credits > 1000) return error("badGrant");
    const added = await store.addEntries(account.id, [{ reason: "admin", ref, kind: "free", delta: credits, at }]);
    return json({ added: added.length > 0 });
  }

  if (path === "/v1/admin/delete-account") {
    const account = await store.account(str(b.accountId, 40));
    if (!account || account.deleted) return error("notFound", 404);
    // What was bought must be refunded (or used) first: deleting would make it vanish.
    const held = await heldBy(store, account.id, at);
    if (held) return error(held === "hasPurchase" ? "hasPurchase" : "hasPaidCredits", 409);
    await store.deleteAccount(account.id);
    return json({ ok: true });
  }

  return error("notFound", 404);
}

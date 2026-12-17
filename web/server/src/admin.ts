import { productById } from "../../src/credits/catalog";
import { refundFor, replay } from "../../src/credits/ledger";
import { bearer, body, error, json, str } from "./http";
import { refundedWon, refundOrder, syncOrder, type PaymentContext } from "./payments";

/** Compares without stopping at the first difference. */
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** A short or missing token would be guessable: the operator API stays shut. */
const allowed = (req: Request, token: string | undefined) => !!token && token.length >= 16 && sameText(bearer(req), token);

/** Operator API behind ADMIN_TOKEN: statistics, accounts, refunds, grants. The page is adminPage.ts. */
export async function admin(req: Request, token: string | undefined, path: string, today: string, c: PaymentContext): Promise<Response> {
  if (!allowed(req, token)) return error("unauthorized", 401);
  if (req.method !== "POST") return error("notFound", 404);
  const { store, at } = c;
  const b = await body(req);

  if (path === "/v1/admin/stats") {
    const days = Math.min(92, Math.max(1, Math.trunc(Number(b.days)) || 30));
    const from = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const [stats, unspentPaid, orders] = await Promise.all([store.stats(from), store.unspentPaid(), store.recentOrders(20)]);
    return json({ days: stats, unspentPaid, orders });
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
    return r.ok ? json({ credits: r.credits, amount: r.amount }) : json({ error: r.error, code: r.code, message: r.message }, r.status);
  }

  if (path === "/v1/admin/sync") {
    const orderId = str(b.orderId, 64);
    if (!(await store.order(orderId))) return error("badOrder", 404);
    return (await syncOrder(c, orderId)) ? json({ ok: true }) : error("tossUnavailable", 502);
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
    // Bought credits must be refunded (or used) first: deleting would make them vanish. A pending
    // refund holds credits that may still come back.
    const [refunds, entries, orders] = await Promise.all([store.refundsOf(account.id), store.entries(account.id), store.ordersOf(account.id)]);
    const pending = refunds.some((r) => r.status === "pending");
    if (pending || replay(entries).paid > 0) return error("hasPaidCredits", 409);
    // A running pass, or a no-ads still refundable, would vanish too.
    const { passUntil } = replay(entries);
    const noAdsRefundable = orders.some(
      (o) => o.status === "paid" && productById(o.productId)?.kind === "noAds" && refundFor(entries, o, refundedWon(refunds.filter((r) => r.orderId === o.orderId)), at).amount > 0,
    );
    if ((passUntil && Date.parse(passUntil) > Date.parse(at)) || noAdsRefundable) return error("hasPurchase", 409);
    await store.deleteAccount(account.id);
    return json({ ok: true });
  }

  return error("notFound", 404);
}

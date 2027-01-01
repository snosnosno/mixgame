import { productById } from "../../src/credits/catalog";
import { refundFor, replay } from "../../src/credits/ledger";
import { raise } from "./alerts";
import type { Order, Refund, Store } from "./store";
import { cancelPayment, outcomeUnknown, paymentOf } from "./portone";

export interface PaymentContext {
  store: Store;
  /** PortOne's V2 API secret. null: not set up, nothing is sold or refunded. */
  portone: string | null;
  /** Payments through a PortOne test channel count. Never on the live server: they cost nothing. */
  allowTest: boolean;
  at: string;
  fetcher: typeof fetch;
}

export const refundedWon = (refunds: readonly Refund[]) => refunds.reduce((s, r) => s + r.amount, 0);
/** One past the highest number in use: a dropped refund may leave a gap. */
const nextRef = (orderId: string, refunds: readonly Refund[]) => `${orderId}:${1 + Math.max(-1, ...refunds.map((r) => Number(r.ref.slice(orderId.length + 1))))}`;

/** Records money that went back without us, with the credits it bought. False: another event took the number. */
async function takeBack(c: PaymentContext, order: Order, amount: number): Promise<boolean> {
  // The operator may cancel more than is unspent; the balance still never goes below zero.
  const paid = replay(await c.store.entries(order.accountId)).paid;
  const credits = Math.max(0, Math.min(Math.ceil((order.credits * amount) / order.amount), paid));
  const ref = nextRef(order.orderId, await c.store.refunds(order.orderId));
  return c.store.addRefund(order, { ref, orderId: order.orderId, credits, amount, reason: "포트원에서 취소", status: "done", at: c.at });
}

/**
 * What a lookup found. "ok": the order matches PortOne now. "pending": not decided yet. "unpaid": the
 * payment failed or never happened. "mismatch": paid, but not what we asked for (another amount, or a
 * test payment). "unanswered": no usable answer, ask again.
 */
export type Sync = "ok" | "pending" | "unpaid" | "mismatch" | "unanswered";

/**
 * Brings an order in line with PortOne: adds the credits of a payment and takes them back for money
 * canceled there. Everything is read from PortOne, so whoever triggers it (the player's browser, the
 * webhook) needs no trust.
 */
export async function syncOrder(c: PaymentContext, orderId: string): Promise<Sync> {
  const order = await c.store.order(orderId);
  if (!order || order.provider !== "portone" || !c.portone) return "unanswered";
  const r = await paymentOf(c.portone, orderId, c.fetcher);
  if (!r.ok) {
    if (r.status === 404 && r.error.code === "PAYMENT_NOT_FOUND") return "unpaid";
    // A refused key stops every payment, so it counts at once; a lost answer only when it keeps happening.
    const keyRefused = r.status === 401 || r.status === 403;
    await raise(c.store, keyRefused ? "payment" : "portone", `${orderId}: lookup ${r.status} ${r.error.code}`, c.at);
    return "unanswered";
  }
  const { id, status, transactionId, currency } = r.body;
  const amount = r.body.amount as { total?: unknown; cancelled?: unknown } | undefined;
  const channel = r.body.channel as { type?: unknown } | undefined;
  if (id !== orderId) return "unanswered";
  if (status === "FAILED") return "unpaid";
  if (!["PAID", "PARTIAL_CANCELLED", "CANCELLED"].includes(String(status))) return "pending";
  // The browser fills in the amount and the channel, so both can be edited there.
  if (amount?.total !== order.amount || currency !== "KRW" || !(channel?.type === "LIVE" || (channel?.type === "TEST" && c.allowTest))) {
    // Test payments are refused by design (the review site makes them): no money moved.
    if (channel?.type !== "TEST") await raise(c.store, "payment", `${orderId}: paid ${String(amount?.total)} ${String(currency)}, ordered ${order.amount} KRW`, c.at);
    return "mismatch";
  }
  const canceled = amount.cancelled;
  if (typeof canceled !== "number" || typeof transactionId !== "string") return "unanswered";
  if (order.status === "created") {
    await c.store.markPaid(order, transactionId, c.at);
    // Withdrew with the payment window still open: the money came in for an account nobody can use.
    if ((await c.store.account(order.accountId))?.deleted) await raise(c.store, "payment", `${orderId}: paid after the account was deleted, refund it`, c.at);
  }

  const extra = canceled - refundedWon(await c.store.refunds(orderId));
  // Another event took the number: report failure, so that PortOne sends this one again.
  if (extra > 0 && !(await takeBack(c, order, extra))) return "unanswered";
  // PortOne has canceled at least what we hold: anything pending went through.
  if (canceled > 0 && extra >= 0) await c.store.settleRefunds(orderId, canceled >= order.amount);
  return "ok";
}

/** `send`: a bank transfer, so the operator still has to send the money (refundSent). */
export type RefundResult = { ok: true; credits: number; amount: number; send?: true } | { ok: false; status: number; error: string; code?: string; message?: string };

/**
 * Refunds what is left of an order. The credits are held first, so they cannot be spent while PortOne
 * cancels. Without a clear answer the refund stays pending: asking again sends the same request, which
 * PortOne takes only once (cancelPayment), so money never goes back twice.
 */
export async function refundOrder(c: PaymentContext, order: Order, reason: string): Promise<RefundResult> {
  if (order.status !== "paid") return { ok: false, status: 404, error: "badOrder" };
  // Orders paid through PayApp before (ADR-0011) are refunded at PayApp by hand.
  const byHand = order.provider === "transfer";
  if (!byHand && (order.provider !== "portone" || !c.portone)) return { ok: false, status: 503, error: "providerOff" };
  const refunds = await c.store.refunds(order.orderId);
  let refund = refunds.find((r) => r.status === "pending");
  if (!refund) {
    const { credits, amount } = refundFor(await c.store.entries(order.accountId), order, refundedWon(refunds), c.at);
    // Passes hold no credits: their refund ends them instead (store.addRefund).
    if (amount === 0 || (productById(order.productId)?.kind === "credits" && credits === 0)) return { ok: false, status: 409, error: "nothingToRefund" };
    refund = { ref: nextRef(order.orderId, refunds), orderId: order.orderId, credits, amount, reason, status: "pending", at: c.at };
    if (!(await c.store.addRefund(order, refund))) return { ok: false, status: 409, error: "busy" };
    // A spend at the same moment may have used the credits just held.
    if (replay(await c.store.entries(order.accountId)).paid < 0) {
      await c.store.dropRefund(order, refund);
      return { ok: false, status: 409, error: "busy" };
    }
  }
  const { ref, credits, amount, at } = refund;
  // Nobody can send this money but the operator: the credits stay held until they say it went out.
  if (byHand || !c.portone) return { ok: true, credits, amount, send: true };
  const left = order.amount - refundedWon(refunds.filter((x) => x.ref !== ref));
  const r = await cancelPayment(c.portone, { orderId: order.orderId, reason: refund.reason, amount, currentCancellableAmount: left }, c.fetcher);
  const outcome = r.ok ? (r.body.cancellation as { status?: unknown } | undefined)?.status : null;
  if (outcome === "SUCCEEDED") {
    await c.store.settleRefunds(order.orderId, true);
    return { ok: true, credits, amount };
  }
  const told = { ok: false, status: 502, ...(r.ok ? { code: String(outcome) } : r.error) } as const;
  // A refusal says nothing about an earlier try whose answer was lost: give the credits back only
  // after PortOne itself shows that no money went out.
  const refused = r.ok ? outcome === "FAILED" : !outcomeUnknown(r);
  if (!refused || (await syncOrder(c, order.orderId)) !== "ok") return { ...told, error: "refundPending" };
  const now = (await c.store.refunds(order.orderId)).find((x) => x.ref === ref && x.at === at);
  if (now?.status === "done") return { ok: true, credits, amount };
  await c.store.dropRefund(order, refund);
  await syncOrder(c, order.orderId); // a different amount may have been canceled there
  return { ...told, error: "cancelFailed" };
}

/** The operator has sent a bank transfer's refund: nothing is left to do on the order. */
export async function refundSent(c: PaymentContext, order: Order): Promise<boolean> {
  const pending = (await c.store.refunds(order.orderId)).some((r) => r.status === "pending");
  if (order.provider !== "transfer" || !pending) return false;
  await c.store.settleRefunds(order.orderId, true);
  return true;
}

/** The operator saw the money of a bank transfer come in: gives what was bought, once. */
export async function confirmTransfer(c: PaymentContext, order: Order): Promise<"ok" | "badOrder" | "accountDeleted"> {
  if (order.provider !== "transfer" || order.status === "refunded") return "badOrder";
  if (order.status === "paid") return "ok";
  if ((await c.store.account(order.accountId))?.deleted !== false) return "accountDeleted";
  await c.store.markPaid(order, "transfer", c.at);
  return "ok";
}

import { productById } from "../../src/credits/catalog";
import { refundFor, replay } from "../../src/credits/ledger";
import type { Order, Refund, Store } from "./store";
import type { PayAppKeys } from "./payapp";
import { cancelHeld } from "./payappOrders";
import { cancelPayment, outcomeUnknown, paymentOfOrder } from "./toss";

export interface PaymentContext {
  store: Store;
  /** null: Toss Payments is not set up. */
  tossKey: string | null;
  /** null: PayApp is not set up. */
  payapp: PayAppKeys | null;
  at: string;
  fetcher: typeof fetch;
}

export const refundedWon = (refunds: readonly Refund[]) => refunds.reduce((s, r) => s + r.amount, 0);
/** One past the highest number in use: a dropped refund may leave a gap. */
const nextRef = (orderId: string, refunds: readonly Refund[]) => `${orderId}:${1 + Math.max(-1, ...refunds.map((r) => Number(r.ref.slice(orderId.length + 1))))}`;

/** Records money the provider gave back without us, with the credits it bought. False: another event took the number. */
export async function takeBack(c: PaymentContext, order: Order, amount: number, reason: string, eventNo: string | null = null): Promise<boolean> {
  // The operator may cancel more than is unspent; the balance still never goes below zero.
  const paid = replay(await c.store.entries(order.accountId)).paid;
  const credits = Math.max(0, Math.min(Math.ceil((order.credits * amount) / order.amount), paid));
  const ref = nextRef(order.orderId, await c.store.refunds(order.orderId));
  return c.store.addRefund(order, { ref, orderId: order.orderId, credits, amount, reason, status: "done", at: c.at, eventNo });
}

/**
 * Brings an order in line with Toss: adds the credits of an approved payment we never recorded
 * (the confirm's answer was lost) and takes credits back for money canceled at Toss directly.
 * Everything is read from Toss, so the webhook that triggers it needs no trust. False: Toss did not
 * give a usable answer.
 */
export async function syncOrder(c: PaymentContext, orderId: string): Promise<boolean> {
  const order = await c.store.order(orderId);
  if (!order || order.provider !== "toss" || !c.tossKey) return false;
  const r = await paymentOfOrder(c.tossKey, orderId, c.fetcher);
  if (!r.ok) return false;
  const { status, paymentKey, totalAmount, balanceAmount } = r.body;
  if (r.body.orderId !== orderId || totalAmount !== order.amount || typeof balanceAmount !== "number" || typeof paymentKey !== "string") return false;
  if (!["DONE", "PARTIAL_CANCELED", "CANCELED"].includes(String(status))) return true;
  if (order.status === "created") await c.store.markPaid(order, paymentKey, c.at);

  const canceled = order.amount - balanceAmount;
  const refunds = await c.store.refunds(orderId);
  const extra = canceled - refundedWon(refunds);
  if (extra > 0) {
    // Another event took the number: report failure, so that Toss sends this one again.
    if (!(await takeBack(c, order, extra, "토스에서 취소"))) return false;
  }
  // Toss has canceled at least what we hold: anything pending went through.
  if (canceled > 0 && extra >= 0) await c.store.settleRefunds(orderId, balanceAmount === 0);
  return true;
}

export type RefundResult = { ok: true; credits: number; amount: number } | { ok: false; status: number; error: string; code?: string; message?: string };

/**
 * Refunds what is left of an order. The credits are held first, so they cannot be spent while Toss
 * cancels. When Toss gives no clear answer the refund stays pending: asking again sends the same
 * request (same idempotency key), so money never goes back twice.
 */
export async function refundOrder(c: PaymentContext, order: Order, reason: string): Promise<RefundResult> {
  if (order.status !== "paid" || !order.paymentKey) return { ok: false, status: 404, error: "badOrder" };
  if (order.provider === "toss" && !c.tossKey) return { ok: false, status: 503, error: "providerOff" };
  const refunds = await c.store.refunds(order.orderId);
  let refund = refunds.find((r) => r.status === "pending");
  const again = !!refund;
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
  if (order.provider === "payapp") return cancelHeld(c, order, refund, again);
  const { ref, credits, amount, at } = refund;
  const r = await cancelPayment(
    c.tossKey!,
    {
      paymentKey: order.paymentKey,
      cancelReason: refund.reason,
      cancelAmount: amount,
      refundableAmount: order.amount - refundedWon(refunds.filter((x) => x.ref !== ref)),
      // The time tells a new try after a refusal from a repeat of the same request.
      idempotencyKey: `refund-${ref}-${Date.parse(at)}`,
    },
    c.fetcher,
  );
  if (r.ok) {
    await c.store.settleRefunds(order.orderId, true);
    return { ok: true, credits, amount };
  }
  const told = { ok: false, status: 502, ...r.error } as const;
  // A refusal says nothing about an earlier try whose answer was lost: give the credits back only
  // after Toss itself shows that no money went out.
  if (outcomeUnknown(r) || !(await syncOrder(c, order.orderId))) return { ...told, error: "refundPending" };
  const now = (await c.store.refunds(order.orderId)).find((x) => x.ref === ref && x.at === at);
  if (now?.status === "done") return { ok: true, credits, amount };
  await c.store.dropRefund(order, refund);
  await syncOrder(c, order.orderId); // a different amount may have been canceled at Toss
  return { ...told, error: "cancelFailed" };
}

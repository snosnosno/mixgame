import { productById } from "../../src/credits/catalog";
import { refundFor, replay } from "../../src/credits/ledger";
import type { Order, Refund, Store } from "./store";
import type { PayAppKeys } from "./payapp";
import { cancelHeld } from "./payappOrders";

export interface PaymentContext {
  store: Store;
  /** null: PayApp is not set up. */
  payapp: PayAppKeys | null;
  at: string;
  fetcher: typeof fetch;
}

export const refundedWon = (refunds: readonly Refund[]) => refunds.reduce((s, r) => s + r.amount, 0);
/** One past the highest number in use: a dropped refund may leave a gap. */
const nextRef = (orderId: string, refunds: readonly Refund[]) => `${orderId}:${1 + Math.max(-1, ...refunds.map((r) => Number(r.ref.slice(orderId.length + 1))))}`;

/** Records money PayApp gave back without us, with the credits it bought. False: another event took the number. */
export async function takeBack(c: PaymentContext, order: Order, amount: number, reason: string, eventNo: string | null = null): Promise<boolean> {
  // The operator may cancel more than is unspent; the balance still never goes below zero.
  const paid = replay(await c.store.entries(order.accountId)).paid;
  const credits = Math.max(0, Math.min(Math.ceil((order.credits * amount) / order.amount), paid));
  const ref = nextRef(order.orderId, await c.store.refunds(order.orderId));
  return c.store.addRefund(order, { ref, orderId: order.orderId, credits, amount, reason, status: "done", at: c.at, eventNo });
}

export type RefundResult = { ok: true; credits: number; amount: number } | { ok: false; status: number; error: string; code?: string; message?: string };

/**
 * Refunds what is left of an order. The credits are held first, so they cannot be spent while PayApp
 * cancels. When PayApp gives no clear answer the refund stays pending (cancelHeld).
 */
export async function refundOrder(c: PaymentContext, order: Order, reason: string): Promise<RefundResult> {
  if (order.status !== "paid" || !order.paymentKey || order.provider !== "payapp") return { ok: false, status: 404, error: "badOrder" };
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
  return cancelHeld(c, order, refund, again);
}

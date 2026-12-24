import type { PaymentContext, RefundResult } from "./payments";
import { takeBack } from "./payments";
import { cancelPayApp, genuineNotice } from "./payapp";
import type { Order, Refund } from "./store";

/** What to answer PayApp: "ok" stops the notice, "retry" has it sent again (10 times, 5 minutes apart). */
export type NoticeResult = "ok" | "retry" | "forged";

/**
 * Applies a PayApp notice (결제통보). The order, PayApp's request number and the amount must all be
 * the ones we asked for. Notices repeat and may arrive out of order: everything here is safe twice.
 */
export async function applyNotice(c: PaymentContext, n: URLSearchParams): Promise<NoticeResult> {
  if (!c.payapp || !(await genuineNotice(c.payapp, n))) return "forged";
  const state = n.get("pay_state") ?? "";
  if (!["4", "9", "64", "70", "71"].includes(state)) return "ok"; // requested, abandoned, waiting: nothing paid
  const order = await c.store.order(n.get("var1") ?? "");
  // Another payment of the same PayApp account (the common notice URL tells about all of them).
  if (!order || order.provider !== "payapp") return "ok";
  const partial = state === "70" || state === "71";
  const mulNo = n.get("mul_no") ?? "";
  const original = partial ? n.get("orig_mul_no") || mulNo : mulNo;
  const price = Math.abs(Number(n.get("price")));
  const priceOk = Number.isInteger(price) && (partial ? price > 0 && price <= order.amount : price === order.amount);
  if (!order.requestNo || original !== order.requestNo || !priceOk) {
    console.error("payapp notice does not match its order", order.orderId, state);
    return "retry";
  }
  // A cancel may overtake the notice of its payment: record the payment first, so the late one changes nothing.
  if (order.status === "created") await c.store.markPaid(order, order.requestNo, c.at);
  if (state === "4") return "ok";
  return partial ? partCanceled(c, order, price, mulNo === order.requestNo ? `${mulNo}@${n.get("canceldate") ?? ""}` : mulNo) : allCanceled(c, order);
}

async function allCanceled(c: PaymentContext, order: Order): Promise<NoticeResult> {
  const back = (await c.store.refunds(order.orderId)).reduce((s, r) => s + r.amount, 0);
  if (back < order.amount && !(await takeBack(c, order, order.amount - back, "페이앱에서 취소"))) return "retry";
  await c.store.settleRefunds(order.orderId, true);
  return "ok";
}

async function partCanceled(c: PaymentContext, order: Order, amount: number, eventNo: string): Promise<NoticeResult> {
  const refunds = await c.store.refunds(order.orderId);
  if (refunds.some((r) => r.eventNo === eventNo)) return "ok";
  // The notice of a refund we asked for: ours always closes the order.
  const own = refunds.find((r) => r.eventNo === null && r.amount === amount);
  if (own) {
    await c.store.nameRefund(own.ref, eventNo);
    await c.store.settleRefunds(order.orderId, true);
    return "ok";
  }
  if (!(await takeBack(c, order, amount, "페이앱에서 부분 취소", eventNo))) return "retry";
  if (refunds.reduce((s, r) => s + r.amount, amount) >= order.amount) await c.store.settleRefunds(order.orderId, true);
  return "ok";
}

/**
 * Sends a refund whose credits are already held to PayApp. `again`: an earlier try got no clear
 * answer. A full cancel can be repeated (PayApp cancels a payment once); a partial one could pay
 * back twice, so the operator checks PayApp and settles it by hand (resolveRefund).
 */
export async function cancelHeld(c: PaymentContext, order: Order, refund: Refund, again: boolean): Promise<RefundResult> {
  if (!c.payapp) return { ok: false, status: 503, error: "providerOff" };
  const partial = refund.amount !== order.amount;
  if (again && partial) return { ok: false, status: 409, error: "refundCheck" };
  const r = await cancelPayApp(c.payapp, { requestNo: order.paymentKey!, amount: refund.amount, partial, reason: refund.reason, at: c.at }, c.fetcher);
  if (r.ok) {
    await c.store.settleRefunds(order.orderId, true);
    return { ok: true, credits: refund.credits, amount: refund.amount };
  }
  // Refusing a repeat may only mean that the first try went through.
  if (r.unknown || again) return { ok: false, status: 502, error: "refundCheck", code: r.code, message: r.message };
  await c.store.dropRefund(order, refund);
  return { ok: false, status: 502, error: "cancelFailed", code: r.code, message: r.message };
}

/** The operator looked at PayApp: the pending refund went through (`canceled`) or it did not. */
export async function resolveRefund(c: PaymentContext, order: Order, canceled: boolean): Promise<boolean> {
  const pending = (await c.store.refunds(order.orderId)).find((r) => r.status === "pending");
  if (order.provider !== "payapp" || !pending) return false;
  if (canceled) await c.store.settleRefunds(order.orderId, true);
  else await c.store.dropRefund(order, pending);
  return true;
}

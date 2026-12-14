/**
 * Toss Payments server calls (docs.tosspayments.com: payment confirm, cancel and lookup). The secret
 * key stays on the server; Basic auth is base64("<secretKey>:").
 */
const API = "https://api.tosspayments.com/v1";

export interface TossError {
  code: string;
  message: string;
}

export type TossResult = { ok: true; body: Record<string, unknown> } | { ok: false; status: number; error: TossError };

/** Never throws: a lost connection is status 0, "the outcome is unknown". */
async function call(secretKey: string, path: string, fetcher: typeof fetch, post?: { body: unknown; idempotencyKey: string }): Promise<TossResult> {
  try {
    const res = await fetcher(`${API}${path}`, {
      method: post ? "POST" : "GET",
      headers: {
        Authorization: `Basic ${btoa(`${secretKey}:`)}`,
        ...(post ? { "Content-Type": "application/json", "Idempotency-Key": post.idempotencyKey } : {}),
      },
      body: post ? JSON.stringify(post.body) : undefined,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return { ok: true, body: json };
    return { ok: false, status: res.status, error: { code: String(json.code ?? "UNKNOWN"), message: String(json.message ?? "") } };
  } catch {
    return { ok: false, status: 0, error: { code: "NETWORK", message: "" } };
  }
}

/** Whether a failed call may still have gone through (no answer, a Toss fault, or still running). */
export const outcomeUnknown = (r: TossResult) => !r.ok && (r.status === 0 || r.status >= 500 || r.error.code === "IDEMPOTENT_REQUEST_PROCESSING");

/** Finalises a payment the player approved in the payment window. `amount` is the order's own amount. */
export const confirmPayment = (secretKey: string, p: { paymentKey: string; orderId: string; amount: number }, fetcher: typeof fetch = fetch) =>
  call(secretKey, "/payments/confirm", fetcher, { body: p, idempotencyKey: `confirm-${p.orderId}` });

/** Cancels (refunds) part or all of a payment. Toss refuses it when `refundableAmount` is not what is left. */
export const cancelPayment = (
  secretKey: string,
  { paymentKey, idempotencyKey, ...body }: { paymentKey: string; cancelReason: string; cancelAmount: number; refundableAmount: number; idempotencyKey: string },
  fetcher: typeof fetch = fetch,
) => call(secretKey, `/payments/${encodeURIComponent(paymentKey)}/cancel`, fetcher, { body, idempotencyKey });

/** The payment as Toss has it now. */
export const paymentOfOrder = (secretKey: string, orderId: string, fetcher: typeof fetch = fetch) => call(secretKey, `/payments/orders/${encodeURIComponent(orderId)}`, fetcher);

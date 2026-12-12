/**
 * Toss Payments server calls (docs.tosspayments.com: payment confirm and cancel). The secret key
 * stays on the server; Basic auth is base64("<secretKey>:").
 */
const API = "https://api.tosspayments.com/v1";

export interface TossError {
  code: string;
  message: string;
}

export type TossResult = { ok: true; body: Record<string, unknown> } | { ok: false; status: number; error: TossError };

async function call(secretKey: string, path: string, body: unknown, idempotencyKey: string, fetcher: typeof fetch): Promise<TossResult> {
  const res = await fetcher(`${API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${secretKey}:`)}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return { ok: true, body: json };
  return { ok: false, status: res.status, error: { code: String(json.code ?? "UNKNOWN"), message: String(json.message ?? "") } };
}

/** Finalises a payment the player approved in the payment window. `amount` is the order's own amount. */
export const confirmPayment = (secretKey: string, p: { paymentKey: string; orderId: string; amount: number }, fetcher: typeof fetch = fetch) =>
  call(secretKey, "/payments/confirm", p, `confirm-${p.orderId}`, fetcher);

/** Cancels (refunds) all or part of a payment. */
export const cancelPayment = (secretKey: string, p: { paymentKey: string; cancelReason: string; cancelAmount: number; idempotencyKey: string }, fetcher: typeof fetch = fetch) =>
  call(secretKey, `/payments/${encodeURIComponent(p.paymentKey)}/cancel`, { cancelReason: p.cancelReason, cancelAmount: p.cancelAmount }, p.idempotencyKey, fetcher);

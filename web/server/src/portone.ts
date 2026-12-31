/**
 * PortOne V2 server calls (developers.portone.io, api.portone.io): payment lookup and cancel. The
 * payment window approves the payment by itself; what it says is checked by looking the payment up.
 */
const API = "https://api.portone.io";

export type PortOneResult = { ok: true; body: Record<string, unknown> } | { ok: false; status: number; error: { code: string; message: string } };

/** Never throws: a lost connection is status 0, "the outcome is unknown". */
async function call(secret: string, path: string, fetcher: typeof fetch, post?: unknown): Promise<PortOneResult> {
  try {
    const res = await fetcher(`${API}${path}`, {
      method: post ? "POST" : "GET",
      headers: { Authorization: `PortOne ${secret}`, ...(post ? { "Content-Type": "application/json" } : {}) },
      body: post ? JSON.stringify(post) : undefined,
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok) return json ? { ok: true, body: json } : { ok: false, status: 0, error: { code: "NO_BODY", message: "" } };
    return { ok: false, status: res.status, error: { code: String(json?.type ?? "UNKNOWN"), message: String(json?.pgMessage ?? json?.message ?? "") } };
  } catch {
    return { ok: false, status: 0, error: { code: "NETWORK", message: "" } };
  }
}

/** Whether a failed call may still have gone through: no answer, or a fault at PortOne or the card side. */
export const outcomeUnknown = (r: PortOneResult) => !r.ok && (r.status === 0 || r.status >= 500);

/** The payment as PortOne has it now. Our order number is its payment ID. */
export const paymentOf = (secret: string, orderId: string, fetcher: typeof fetch = fetch) => call(secret, `/payments/${encodeURIComponent(orderId)}`, fetcher);

/**
 * Cancels (refunds) part or all of a payment. PortOne refuses it when `currentCancellableAmount` is
 * not what is left, so sending the same cancel again never pays back twice.
 */
export const cancelPayment = (secret: string, { orderId, ...body }: { orderId: string; reason: string; amount: number; currentCancellableAmount: number }, fetcher: typeof fetch = fetch) =>
  call(secret, `/payments/${encodeURIComponent(orderId)}/cancel`, fetcher, { ...body, requester: "ADMIN" });

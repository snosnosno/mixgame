/**
 * Talks to the credits server (web/server). Without NEXT_PUBLIC_CREDITS_API the app runs in local
 * mode: the same ledger rules on the device, no purchases (plan/adr/0005-credits-server.md).
 */
import { authEnabled } from "@/auth/supabase";
import { PAYAPP, TOSS } from "./enabled";
import { sanitizeEntries, type Entry } from "./ledger";

export const CREDITS_API = (process.env.NEXT_PUBLIC_CREDITS_API ?? "").replace(/\/+$/, "");
/** Toss Payments client key (test_ck_… / live_ck_…). Purchases through Toss need it and the server. */
export const TOSS_CLIENT_KEY = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY ?? "";

/** A Toss test key opens the real payment window but charges nothing: the store has to say so. PayApp has no test mode. */
export const TEST_PAYMENTS = TOSS && TOSS_CLIENT_KEY.startsWith("test_");

export const remoteMode = () => CREDITS_API !== "";
/** Buying also needs member login (ADR-0008): the server refuses orders without it. */
export const canBuy = () => remoteMode() && (PAYAPP || (TOSS && TOSS_CLIENT_KEY !== "")) && authEnabled();

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    public entries: Entry[] | null = null,
    public detail = "",
  ) {
    super(code);
  }
}

async function request(path: string, init: { method?: string; token?: string; body?: unknown; supabase?: string } = {}): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {};
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  if (init.supabase) headers["X-Supabase-Token"] = init.supabase;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${CREDITS_API}${path}`, { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  } catch {
    throw new ApiError("offline", 0);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(String(json.error ?? "server"), res.status, "entries" in json ? sanitizeEntries(json.entries) : null, String(json.message ?? ""));
  return json;
}

/** One of the player's paid orders. */
export interface PaidOrder {
  orderId: string;
  productId: string;
  credits: number;
  amount: number;
  paidAt: string;
  /** Won given back so far. */
  refunded: number;
}

export const api = {
  createAccount: async () => {
    const r = await request("/v1/accounts", { method: "POST" });
    // Empty from a server that does not send the ledger yet.
    return { accountId: String(r.accountId), token: String(r.token), entries: sanitizeEntries(r.entries) };
  },
  state: async (token: string) => {
    const r = await request("/v1/state", { token });
    const m = r.member as { email?: unknown } | null | undefined;
    return {
      accountId: typeof r.accountId === "string" ? r.accountId : null,
      member: m && typeof m.email === "string" ? { email: m.email } : null,
      entries: sanitizeEntries(r.entries),
    };
  },
  /** Links this device's anonymous account to the logged-in member (or finds the member's own account). */
  link: async (anonymousToken: string, supabaseToken: string) => {
    const r = await request("/v1/auth/link", { method: "POST", token: anonymousToken, supabase: supabaseToken });
    return { accountId: String(r.accountId), linked: r.linked === "new" ? ("new" as const) : ("existing" as const) };
  },
  earn: async (token: string, source: string, key: string) => sanitizeEntries((await request("/v1/earn", { method: "POST", token, body: { source, key } })).entries),
  spend: async (token: string, sink: string, target: string) => sanitizeEntries((await request("/v1/spend", { method: "POST", token, body: { sink, target } })).entries),
  orders: async (token: string): Promise<PaidOrder[]> => {
    const { orders } = await request("/v1/orders", { token });
    return Array.isArray(orders)
      ? orders.map((o) => ({ orderId: String(o?.orderId), productId: String(o?.productId ?? ""), credits: Number(o?.credits), amount: Number(o?.amount), paidAt: String(o?.paidAt ?? ""), refunded: Number(o?.refunded) }))
      : [];
  },
  /** `phone`: PayApp needs the buyer's mobile number; the answer then has its payment page. */
  order: async (token: string, productId: string, phone = "") => {
    const r = await request("/v1/orders", { method: "POST", token, body: PAYAPP ? { productId, provider: "payapp", phone } : { productId, provider: "toss" } });
    return { orderId: String(r.orderId), amount: Number(r.amount), credits: Number(r.credits), payUrl: typeof r.payUrl === "string" ? r.payUrl : "" };
  },
  /** One of the player's orders: "created" until the provider has told the server about the payment. */
  orderStatus: async (token: string, orderId: string) => {
    const r = await request(`/v1/orders/${encodeURIComponent(orderId)}`, { token });
    return { status: String(r.status), credits: Number(r.credits), entries: sanitizeEntries(r.entries) };
  },
  /** Toss: finalises the payment. `elsewhere`: it went to the account that ordered, which is not this browser's. */
  confirm: async (token: string, p: { paymentKey: string; orderId: string; amount: number }) => {
    const r = await request("/v1/payments/confirm", { method: "POST", token, body: p });
    return { credits: Number(r.credits), elsewhere: r.elsewhere === true, entries: sanitizeEntries(r.entries) };
  },
};

/** Toss Payments v2 standard SDK, loaded only when the player buys (script tag, no npm package). */
interface TossPaymentsGlobal {
  (clientKey: string): { payment(p: { customerKey: string }): { requestPayment(r: Record<string, unknown>): Promise<unknown> } };
  ANONYMOUS: string;
}

function loadToss(): Promise<TossPaymentsGlobal> {
  const w = window as unknown as { TossPayments?: TossPaymentsGlobal };
  if (w.TossPayments) return Promise.resolve(w.TossPayments);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://js.tosspayments.com/v2/standard";
    s.async = true;
    s.onload = () => (w.TossPayments ? resolve(w.TossPayments) : reject(new Error("toss")));
    s.onerror = () => reject(new Error("toss"));
    document.head.appendChild(s);
  });
}

/** The player closed Toss's window (it reports that as an error when it opened inside the page). */
export const windowClosed = (e: unknown) => ["USER_CANCEL", "PAY_PROCESS_CANCELED"].includes(String((e as { code?: unknown } | null)?.code));

/** Opens the payment window; the player comes back to /store/success/ or /store/fail/. `onOpen`: just before Toss's window opens. */
export async function openPayment(order: { orderId: string; amount: number; orderName: string; payUrl: string }, onOpen: () => void) {
  if (PAYAPP) {
    if (!/^https?:\/\//.test(order.payUrl)) throw new Error("payapp");
    window.location.assign(order.payUrl);
    return;
  }
  const TossPayments = await loadToss();
  const payment = TossPayments(TOSS_CLIENT_KEY).payment({ customerKey: TossPayments.ANONYMOUS });
  onOpen();
  await payment.requestPayment({
    method: "CARD", // cards and easy pay (카카오페이·네이버페이·토스페이 …)
    amount: { currency: "KRW", value: order.amount },
    orderId: order.orderId,
    orderName: order.orderName,
    successUrl: `${window.location.origin}/store/success/`,
    failUrl: `${window.location.origin}/store/fail/`,
  });
}

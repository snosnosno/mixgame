/**
 * Talks to the credits server (web/server). Without NEXT_PUBLIC_CREDITS_API the app runs in local
 * mode: the same ledger rules on the device, no purchases (plan/adr/0005-credits-server.md).
 */
import { windowFor, type PayMethod, type WindowMethod } from "./payMethods";
import { authEnabled } from "@/auth/supabase";
import { STORE_ID, TRANSFER_ON, WAYS } from "./enabled";
import { sanitizeEntries, type Entry } from "./ledger";

export const CREDITS_API = (process.env.NEXT_PUBLIC_CREDITS_API ?? "").replace(/\/+$/, "");
/** The ways to pay the store shows, first one picked. */
export const METHODS: readonly PayMethod[] = [...WAYS.map((w) => w.method), ...(TRANSFER_ON ? (["transfer"] as const) : [])];

/** The channel is a test one: the real payment window opens but nothing is charged, and the live server gives nothing. The store has to say so. */
export const TEST_PAYMENTS = WAYS.length > 0 && process.env.NEXT_PUBLIC_PORTONE_TEST === "1";

export const remoteMode = () => CREDITS_API !== "";
/** Buying also needs member login (ADR-0008): the server refuses orders without it. */
export const canBuy = () => remoteMode() && METHODS.length > 0 && authEnabled();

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

/** Where a bank transfer goes. */
export interface Bank {
  bank: string;
  number: string;
  holder: string;
}
/** A bank transfer the player has asked for and the operator has not seen yet. */
export interface Transfer {
  orderId: string;
  productId: string;
  amount: number;
  /** The name it has to come in under. */
  payer: string;
  /** After this the store no longer waits for it. */
  until: string;
  bank: Bank;
}
function transferOf(v: unknown, bank: unknown): Transfer | null {
  const o = v as Record<string, unknown> | null;
  const b = bank as Record<string, unknown> | null;
  if (!o || !b) return null;
  return { orderId: String(o.orderId), productId: String(o.productId ?? ""), amount: Number(o.amount), payer: String(o.payer ?? ""), until: String(o.until), bank: { bank: String(b.bank), number: String(b.number), holder: String(b.holder) } };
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
  /** Withdraws: deletes the member's login and credits. `giveUp`: what was bought and is left goes too. */
  deleteAccount: async (token: string, giveUp: boolean) => {
    await request("/v1/account/delete", { method: "POST", token, body: { giveUp } });
  },
  earn: async (token: string, source: string, key: string) => sanitizeEntries((await request("/v1/earn", { method: "POST", token, body: { source, key } })).entries),
  spend: async (token: string, sink: string, target: string) => sanitizeEntries((await request("/v1/spend", { method: "POST", token, body: { sink, target } })).entries),
  orders: async (token: string): Promise<{ paid: PaidOrder[]; waiting: Transfer[] }> => {
    const { orders, waiting, bank } = await request("/v1/orders", { token });
    const transfers = Array.isArray(waiting) ? waiting.map((o) => transferOf(o, bank)).filter((o) => o !== null) : [];
    const paid = Array.isArray(orders)
      ? orders.map((o) => ({ orderId: String(o?.orderId), productId: String(o?.productId ?? ""), credits: Number(o?.credits), amount: Number(o?.amount), paidAt: String(o?.paidAt ?? ""), refunded: Number(o?.refunded) }))
      : [];
    return { paid, waiting: transfers };
  },
  order: async (token: string, productId: string) => {
    const r = await request("/v1/orders", { method: "POST", token, body: { productId } });
    return { orderId: String(r.orderId), amount: Number(r.amount), credits: Number(r.credits) };
  },
  /** Orders by bank transfer: what to send, where, and under which name. */
  transfer: async (token: string, productId: string, payer: string): Promise<Transfer> => {
    const r = await request("/v1/orders", { method: "POST", token, body: { productId, method: "transfer", payer } });
    const t = transferOf(r, r.bank);
    if (!t) throw new ApiError("server", 502);
    return t;
  },
  /** Has the server look the payment up. `elsewhere`: it went to the account that ordered, which is not this browser's. */
  confirm: async (token: string, orderId: string) => {
    const r = await request("/v1/payments/confirm", { method: "POST", token, body: { orderId } });
    return { credits: Number(r.credits), productId: String(r.productId ?? ""), elsewhere: r.elsewhere === true, entries: sanitizeEntries(r.entries) };
  },
};

/** What the card side gets about the buyer. It goes from the browser to PortOne, never to our server. */
export interface Buyer {
  name: string;
  phone: string;
}

/** PortOne's browser SDK (V2), loaded only when the player buys (script tag, no npm package). */
interface PortOneGlobal {
  requestPayment(r: Record<string, unknown>): Promise<{ code?: string; message?: string; pgMessage?: string } | undefined>;
}

let loading: Promise<PortOneGlobal> | null = null;

/**
 * Called when the pay sheet opens too: browsers block a window that opens long after the tap (about
 * 5 seconds in Chrome), and an easy pay window is a popup on a PC.
 */
export function loadPortOne(): Promise<PortOneGlobal> {
  const w = window as unknown as { PortOne?: PortOneGlobal };
  if (w.PortOne) return Promise.resolve(w.PortOne);
  loading ??= new Promise<PortOneGlobal>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.portone.io/v2/browser-sdk.js";
    s.async = true;
    s.onload = () => (w.PortOne ? resolve(w.PortOne) : reject(new Error("portone")));
    s.onerror = () => reject(new Error("portone"));
    document.head.appendChild(s);
  });
  loading.catch(() => (loading = null)); // the next call tries again
  return loading;
}

/** PortOne has no code of its own for "the player closed the window": the card side's message says it. */
export const isCancelMessage = (message: string) => /취소|cancel/i.test(message);

/** The payment window came back without a payment. */
export class PaymentStopped extends Error {}

/** Some card companies take only letters, digits, "." and "@" in an email. */
const plainEmail = (email: string) => (/^[a-z0-9.]+@[a-z0-9.]+$/i.test(email) ? email : "noreply@dealermaster.site");

/**
 * Opens the payment window. On a phone the player leaves for it and comes back to /store/success/; on
 * a PC it opens inside this page (easy pay: in a popup), and this goes there once paid. `onOpen`: just before it opens.
 */
export async function openPayment(order: { orderId: string; amount: number; orderName: string }, buyer: Buyer & { email: string }, method: WindowMethod, onOpen: () => void) {
  const way = WAYS.find((w) => w.method === method);
  if (!way) throw new ApiError("providerOff", 503);
  const PortOne = await loadPortOne();
  const result = `${window.location.origin}/store/success/`;
  onOpen();
  const r = await PortOne.requestPayment({
    storeId: STORE_ID,
    channelKey: way.channelKey,
    paymentId: order.orderId,
    orderName: order.orderName,
    totalAmount: order.amount,
    currency: "CURRENCY_KRW",
    ...windowFor(way),
    customer: { fullName: buyer.name.trim(), phoneNumber: buyer.phone.replace(/\D/g, ""), email: plainEmail(buyer.email) },
    redirectUrl: result,
  });
  if (!r) return; // left for the payment page
  if (r.code !== undefined) throw new PaymentStopped(r.pgMessage || r.message || "");
  const paid = new URL(result);
  paid.searchParams.set("paymentId", order.orderId);
  window.location.assign(paid);
}

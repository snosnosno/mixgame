/**
 * Credits server (Cloudflare Worker + D1): anonymous accounts, the credit ledger, credit purchases
 * with Toss Payments, refunds and manual grants. Every credit rule comes from src/credits, the same
 * code the app runs. plan/adr/0005-credits-server.md has the design, server/README.md the setup.
 */
import { productById } from "../../src/credits/catalog";
import { earn, purchaseEntry, refundEntry, refundFor, replay, spend, type Entry } from "../../src/credits/ledger";
import { Store, type D1Like } from "./store";
import { cancelPayment, confirmPayment } from "./toss";

export interface Env {
  DB: D1Like;
  /** Toss Payments secret key (test_sk_… or live_sk_…), set with `wrangler secret put`. */
  TOSS_SECRET_KEY: string;
  /** Bearer token for /v1/admin/*, set with `wrangler secret put`. */
  ADMIN_TOKEN: string;
  /** Comma-separated origins allowed to call the API, e.g. "https://dealer-master.pages.dev". */
  ALLOWED_ORIGINS: string;
}

/** Hooks for tests: the clock and outgoing fetch. */
export interface Deps {
  now?: () => Date;
  fetcher?: typeof fetch;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });
const error = (code: string, status = 400) => json({ error: code }, status);

/** Today in Korea (the service's business day). */
export const koreaToday = (now: Date) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomId = (bytes: number) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time comparison for the admin token. */
function sameText(a: string, b: string) {
  if (a.length !== b.length || a.length === 0) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

async function body(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("Content-Length") ?? 0) > 4096) return {};
  const v = await req.json().catch(() => null);
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
const str = (v: unknown, max = 200) => (typeof v === "string" && v.length <= max ? v : "");

export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const headers = cors(req, env);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const res = await route(req, env, deps);
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

async function route(req: Request, env: Env, deps: Deps): Promise<Response> {
  const now = (deps.now ?? (() => new Date()))();
  const at = now.toISOString();
  const today = koreaToday(now);
  const fetcher = deps.fetcher ?? fetch;
  const store = new Store(env.DB);
  const path = new URL(req.url).pathname;
  const post = req.method === "POST";

  if (path === "/v1/health") return json({ ok: true });

  if (path === "/v1/accounts" && post) {
    const id = `a_${randomId(12)}`;
    const token = randomId(32);
    await store.createAccount(id, await sha256(token), at);
    return json({ accountId: id, token }, 201);
  }

  if (path.startsWith("/v1/admin/")) return admin(req, env, store, path, at, fetcher);

  // Everything else needs the account's token.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const accountId = token ? await store.accountByToken(await sha256(token)) : null;
  if (!accountId) return error("unauthorized", 401);
  const entries = () => store.entries(accountId);

  if (path === "/v1/state" && req.method === "GET") return json({ accountId, entries: await entries() });

  if (path === "/v1/earn" && post) {
    const b = await body(req);
    const r = earn(await entries(), str(b.source, 16), str(b.key, 40), today, at);
    if (!r.ok) return json({ error: r.error, entries: await entries() }, 409);
    await store.addEntries(accountId, r.entries);
    return json({ entries: await entries() });
  }

  if (path === "/v1/spend" && post) {
    const b = await body(req);
    const r = spend(await entries(), str(b.sink, 16), str(b.target, 40), today, at);
    if (!r.ok) return json({ error: r.error, entries: await entries() }, 409);
    await store.addEntries(accountId, r.entries);
    // Two spends racing each other could both pass the balance check: undo this one if it overdrew.
    const after = await entries();
    if (replay(after).total < 0) {
      await store.removeEntries(accountId, r.entries);
      return json({ error: "insufficient", entries: await entries() }, 409);
    }
    return json({ entries: after });
  }

  if (path === "/v1/orders" && post) {
    const product = productById((await body(req)).productId);
    if (!product) return error("badProduct");
    const orderId = `dm_${randomId(18)}`;
    await store.createOrder({ orderId, accountId, productId: product.id, credits: product.credits, amount: product.price }, at);
    return json({ orderId, amount: product.price, credits: product.credits, productId: product.id }, 201);
  }

  if (path === "/v1/payments/confirm" && post) {
    const b = await body(req);
    const orderId = str(b.orderId, 64);
    const paymentKey = str(b.paymentKey, 200);
    const order = orderId ? await store.order(orderId) : null;
    if (!order || order.accountId !== accountId || !paymentKey) return error("badOrder", 404);
    // The amount in the success URL can be edited: it must be the order's own amount.
    if (Number(b.amount) !== order.amount) return error("amountMismatch");
    if (order.status === "created") {
      const r = await confirmPayment(env.TOSS_SECRET_KEY, { paymentKey, orderId, amount: order.amount }, fetcher);
      // A retried confirm of a payment Toss already approved is fine (same idempotency key).
      if (!r.ok) return json({ error: "paymentFailed", code: r.error.code, message: r.error.message }, 402);
      await store.markPaid(orderId, paymentKey, at);
    } else if (order.paymentKey !== paymentKey) return error("badOrder", 404);
    await store.addEntries(accountId, [purchaseEntry(orderId, order.credits, at)]);
    return json({ credits: order.credits, entries: await entries() });
  }

  return error("notFound", 404);
}

/** Operator endpoints: refunds and manual grants (invites, accepted error reports). */
async function admin(req: Request, env: Env, store: Store, path: string, at: string, fetcher: typeof fetch): Promise<Response> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!sameText(token, env.ADMIN_TOKEN ?? "")) return error("unauthorized", 401);
  if (req.method !== "POST") return error("notFound", 404);
  const b = await body(req);

  if (path === "/v1/admin/refund") {
    const order = await store.order(str(b.orderId, 64));
    if (!order || order.status !== "paid" || !order.paymentKey) return error("badOrder", 404);
    const entries: Entry[] = await store.entries(order.accountId);
    const { credits, amount } = refundFor(entries, order);
    if (credits === 0) return error("nothingToRefund", 409);
    const r = await cancelPayment(
      env.TOSS_SECRET_KEY,
      { paymentKey: order.paymentKey, cancelReason: str(b.reason, 200) || "고객 요청 환불", cancelAmount: amount, idempotencyKey: `refund-${order.orderId}` },
      fetcher,
    );
    if (!r.ok) return json({ error: "cancelFailed", code: r.error.code, message: r.error.message }, 502);
    await store.addEntries(order.accountId, [refundEntry(order.orderId, credits, at)]);
    await store.markRefunded(order.orderId);
    return json({ credits, amount });
  }

  if (path === "/v1/admin/grant") {
    const accountId = str(b.accountId, 40);
    const ref = str(b.ref, 60);
    const credits = Number(b.credits);
    if (!(await store.accountExists(accountId)) || !ref || !Number.isInteger(credits) || credits <= 0 || credits > 1000) return error("badGrant");
    const added = await store.addEntries(accountId, [{ reason: "admin", ref, kind: "free", delta: credits, at }]);
    return json({ added: added > 0 });
  }

  return error("notFound", 404);
}

const worker = { fetch: (req: Request, env: Env) => handle(req, env) };
export default worker;

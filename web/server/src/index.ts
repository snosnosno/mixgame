/**
 * Credits server (Cloudflare Worker + D1): anonymous accounts, the credit ledger, credit purchases
 * with Toss Payments or PayApp and their webhooks, and the operator page (admin.ts, adminPage.ts). Every credit rule comes from src/credits, the same
 * code the app runs. plan/adr/0005-credits-server.md has the design, server/README.md the setup.
 */
import { productById } from "../../src/credits/catalog";
import { earn, koreaToday, replay, spend, type Entry, type LedgerResult } from "../../src/credits/ledger";
import { admin } from "./admin";
import { adminPage } from "./adminPage";
import { bearer, body, error, json, str } from "./http";
import { mobileNumber, requestPayment, type PayAppKeys } from "./payapp";
import { applyNotice } from "./payappOrders";
import { syncOrder, type PaymentContext } from "./payments";
import { Store, type D1Like } from "./store";
import { jwksFrom, verifyJwt, isJwt, type KeySource } from "./supabaseAuth";
import { confirmPayment, outcomeUnknown } from "./toss";

/** Cloudflare's rate limiting binding. */
export interface RateLimiter {
  limit(o: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  DB: D1Like;
  /** Toss Payments secret key, set with `wrangler secret put`. Missing: no Toss purchases. */
  TOSS_SECRET_KEY?: string;
  /** "1": a test key (test_…) is accepted. Never on the live server: test payments would hand out credits for free. */
  TOSS_ALLOW_TEST?: string;
  /** PayApp, all four from 판매자 관리 > 설정 > 연동정보, set with `wrangler secret put`. Any missing: no PayApp purchases. */
  PAYAPP_USERID?: string;
  PAYAPP_LINKKEY?: string;
  PAYAPP_LINKVAL?: string;
  PAYAPP_REQUESTKEY?: string;
  /** Bearer token for /v1/admin/*, set with `wrangler secret put`. */
  ADMIN_TOKEN: string;
  /** GoatCounter API key that may only read statistics, set with `wrangler secret put`. Unset: no visit numbers on the operator page. */
  GOATCOUNTER_TOKEN?: string;
  /** Comma-separated origins allowed to call the API, e.g. "https://dealermaster.site". */
  ALLOWED_ORIGINS: string;
  /** Supabase project URL (https://<ref>.supabase.co): members log in there (plan/adr/0008-member-login.md). Unset: no members, no purchases. */
  SUPABASE_URL?: string;
  /** Supabase publishable (public) key, for keepSupabaseAwake. */
  SUPABASE_PUBLISHABLE_KEY?: string;
  /** New accounts per address: each one gets free rounds. */
  LIMIT_ACCOUNTS?: RateLimiter;
  /** Calls with a token, per address, before the token is looked up. Wide: a class shares one address. */
  LIMIT_IP?: RateLimiter;
  /** Every other call, per account or address. */
  LIMIT_API?: RateLimiter;
}

/** Hooks for tests: the clock and outgoing fetch. */
export interface Deps {
  now?: () => Date;
  fetcher?: typeof fetch;
  /** Supabase's public keys (tests sign their own tokens). */
  jwks?: KeySource;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomId = (bytes: number) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const allowedOrigins = (env: Env) => env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);

function payappKeys(env: Env): PayAppKeys | null {
  const [userid, linkkey, linkval, requestkey] = [env.PAYAPP_USERID, env.PAYAPP_LINKKEY, env.PAYAPP_LINKVAL, env.PAYAPP_REQUESTKEY].map((v) => v?.trim());
  return userid && linkkey && linkval && requestkey ? { userid, linkkey, linkval, requestkey } : null;
}

/** The Toss secret key, or null: not set, or a test key where only real payments count. */
function tossKey(env: Env): string | null {
  const key = env.TOSS_SECRET_KEY?.trim() ?? "";
  return key.startsWith("live_") || (key.startsWith("test_") && env.TOSS_ALLOW_TEST === "1") ? key : null;
}

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  if (!allowedOrigins(env).includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Supabase-Token",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/** True when the caller has used up the limit. Without the binding (tests) nothing is limited. */
const over = async (limiter: RateLimiter | undefined, key: string) => !!limiter && !(await limiter.limit({ key })).success;

/**
 * Writes what a ledger rule allowed, then asks the rule again with only the entries that came in
 * before these. Requests at the same moment all read the same ledger, so several could pass a cap, a
 * balance or a price: the later ones are taken back here. Returns the error, or null when recorded.
 */
async function record(store: Store, accountId: string, entries: readonly Entry[], rule: (before: readonly Entry[]) => LedgerResult): Promise<string | null> {
  const added = await store.addEntries(accountId, entries);
  if (added.length === 0) return null;
  const after = await store.entries(accountId);
  const first = after.findIndex((e) => e.reason === added[0].reason && e.ref === added[0].ref && e.kind === added[0].kind);
  const again = rule(after.slice(0, first));
  const { free, paid } = replay(after);
  if (again.ok && JSON.stringify(again.entries) === JSON.stringify(entries) && free >= 0 && paid >= 0) return null;
  await store.removeEntries(accountId, added);
  return again.ok ? "tooSoon" : again.error;
}

export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const headers = cors(req, env);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  let res: Response;
  try {
    res = await route(req, env, deps);
  } catch (e) {
    // Answer with CORS headers, or the app would take a server fault for being offline.
    console.error("request failed", new URL(req.url).pathname, e);
    res = error("server", 500);
  }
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
  const url = new URL(req.url);
  const path = url.pathname;
  const post = req.method === "POST";
  const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
  const payments: PaymentContext = { store, tossKey: tossKey(env), payapp: payappKeys(env), at, fetcher };

  if (path === "/v1/health") return json({ ok: true });

  if (path === "/v1/accounts" && post) {
    if (await over(env.LIMIT_ACCOUNTS, ip)) return error("tooSoon", 429);
    const id = `a_${randomId(12)}`;
    const token = randomId(32);
    // No welcome credits yet (ADR-0010): clearing the browser's data would hand them out again.
    await store.createAccount(id, await sha256(token), at, []);
    return json({ accountId: id, token, entries: [] }, 201);
  }

  if (path === "/admin" && req.method === "GET") return adminPage();
  if (path.startsWith("/v1/admin/")) {
    if (await over(env.LIMIT_API, `admin:${ip}`)) return error("tooSoon", 429);
    return admin(req, env.ADMIN_TOKEN, path, today, payments, { token: env.GOATCOUNTER_TOKEN?.trim(), ownHosts: allowedOrigins(env).map((o) => new URL(o).host) });
  }

  // Toss tells about approvals and cancellations. The body only says which order to look up at Toss,
  // so a forged call can change nothing. A failed lookup answers 502 and Toss sends it again.
  if (path === "/v1/webhooks/toss" && post) {
    if (await over(env.LIMIT_API, `webhook:${ip}`)) return error("tooSoon", 429);
    const { data } = await body(req, 65_536);
    const orderId = str(typeof data === "object" && data !== null ? (data as Record<string, unknown>).orderId : "", 64);
    if (!orderId || (await store.order(orderId))?.provider !== "toss") return json({ ok: true });
    return (await syncOrder(payments, orderId)) ? json({ ok: true }) : error("tossUnavailable", 502);
  }

  // PayApp's notices carry the result themselves and are checked against our keys (payapp.ts).
  // Anything but 200 "SUCCESS" makes PayApp send the notice again.
  if (path === "/v1/webhooks/payapp" && post) {
    if (await over(env.LIMIT_API, `webhook:${ip}`)) return new Response("FAIL", { status: 429 });
    const text = await req.text();
    const result = text.length > 65_536 ? "forged" : await applyNotice(payments, new URLSearchParams(text));
    return result === "ok" ? new Response("SUCCESS") : new Response("FAIL", { status: result === "forged" ? 403 : 409 });
  }

  // After paying, PayApp sends the browser here with a POST, which the static site cannot take: pass it on as a GET.
  if (path === "/v1/payapp/return" && (post || req.method === "GET")) {
    const site = url.searchParams.get("site") ?? "";
    const orderId = url.searchParams.get("orderId") ?? "";
    if (!allowedOrigins(env).includes(site)) return error("badReturn");
    return new Response(null, { status: 303, headers: { Location: `${site}/store/success/?provider=payapp&orderId=${encodeURIComponent(orderId.slice(0, 64))}` } });
  }

  // Everything else needs the account's token: a member's Supabase access token, or an anonymous one.
  if (await over(env.LIMIT_IP, ip)) return error("tooSoon", 429);
  const issuer = env.SUPABASE_URL ? `${env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1` : "";
  const keys = deps.jwks ?? jwksFrom(issuer.replace(/\/auth\/v1$/, ""), fetcher);
  const verify = async (jwt: string) => verifyJwt(jwt, issuer, keys, Math.floor(now.getTime() / 1000));
  const token = bearer(req);
  const claims = isJwt(token) ? await verify(token) : null;
  const accountId = claims ? await store.accountOfUser(claims.sub) : token && !isJwt(token) ? await store.accountByToken(await sha256(token)) : null;
  const isMember = !!claims && !!accountId;
  if (await over(env.LIMIT_API, accountId ?? `auth:${ip}`)) return error("tooSoon", 429);

  // Signing up or logging in on this device: the anonymous token in Authorization, the Supabase token beside it.
  if (path === "/v1/auth/link" && post) {
    if (await over(env.LIMIT_ACCOUNTS, `link:${ip}`)) return error("tooSoon", 429);
    const user = await verify(req.headers.get("X-Supabase-Token") ?? "");
    if (!user) return error("badLogin", 401);
    const linked = await store.accountOfUser(user.sub);
    // Already a member elsewhere: that account, not this device's anonymous credits (no welcome bonus farming).
    if (linked) return json({ accountId: linked, linked: "existing" });
    if (!accountId || isMember) return error("unauthorized", 401);
    if (!user.agreedAt) return error("agreeRequired");
    if (!(await store.link(accountId, { userId: user.sub, email: user.email, agreedAt: user.agreedAt }, at))) {
      const again = await store.accountOfUser(user.sub);
      return again ? json({ accountId: again, linked: "existing" }) : error("unauthorized", 401);
    }
    // The welcome credits come with the sign-up, once per account (one that got them on its first visit gets no more).
    const welcome = earn(await store.entries(accountId), "welcome", "", today, at);
    if (welcome.ok) await store.addEntries(accountId, welcome.entries);
    return json({ accountId, linked: "new" });
  }

  if (!accountId) return error("unauthorized", 401);
  const entries = () => store.entries(accountId);

  if (path === "/v1/state" && req.method === "GET") {
    const member = isMember ? await store.member(accountId) : null;
    return json({ accountId, member: member && { email: member.email }, entries: await entries() });
  }

  if (path === "/v1/earn" && post) {
    const b = await body(req);
    // Older apps ask on the first visit; the credits come with the sign-up now.
    if (b.source === "welcome" && !isMember) return error("loginRequired", 403);
    const rule = (before: readonly Entry[]) => earn(before, str(b.source, 16), str(b.key, 40), today, at);
    const r = rule(await entries());
    const failed = r.ok ? await record(store, accountId, r.entries, rule) : r.error;
    return failed ? json({ error: failed, entries: await entries() }, 409) : json({ entries: await entries() });
  }

  if (path === "/v1/spend" && post) {
    const b = await body(req);
    const rule = (before: readonly Entry[]) => spend(before, str(b.sink, 16), str(b.target, 40), today, at);
    const r = rule(await entries());
    // No entries: this round was already paid for (the answer was lost and the app sent it again).
    const failed = !r.ok ? r.error : r.entries.length > 0 ? await record(store, accountId, r.entries, rule) : null;
    return failed ? json({ error: failed, entries: await entries() }, 409) : json({ entries: await entries() });
  }

  if (path === "/v1/orders" && req.method === "GET") {
    const [orders, refunds] = await Promise.all([store.ordersOf(accountId), store.refundsOf(accountId)]);
    return json({
      orders: orders.map((o) => ({
        orderId: o.orderId,
        productId: o.productId,
        credits: o.credits,
        amount: o.amount,
        paidAt: o.paidAt,
        refunded: refunds.filter((r) => r.orderId === o.orderId && r.status === "done").reduce((s, r) => s + r.amount, 0),
      })),
    });
  }

  if (path === "/v1/orders" && post) {
    // Buying needs a login (ADR-0008): the payment belongs to someone who can get it back.
    if (!isMember) return error("loginRequired", 403);
    const b = await body(req);
    const product = productById(b.productId);
    if (!product) return error("badProduct");
    const provider = b.provider === "toss" ? "toss" : "payapp";
    const phone = mobileNumber(b.phone);
    if (provider === "toss" ? !payments.tossKey : !payments.payapp) return error("providerOff", 503);
    if (provider === "payapp" && !phone) return error("badPhone");
    const orderId = `dm_${randomId(18)}`;
    await store.createOrder({ orderId, accountId, productId: product.id, credits: product.credits, amount: product.price, provider }, at);
    if (provider === "payapp" && payments.payapp) {
      // The phone number goes to PayApp, which requires it, and is not kept here.
      const site = req.headers.get("Origin") ?? "";
      const r = await requestPayment(
        payments.payapp,
        {
          orderId,
          name: product.kind === "pass" ? "딜러 마스터 30일 이용권" : `딜러 마스터 크레딧 ${product.credits}`,
          amount: product.price,
          phone,
          feedbackUrl: `${url.origin}/v1/webhooks/payapp`,
          returnUrl: `${url.origin}/v1/payapp/return?site=${encodeURIComponent(allowedOrigins(env).includes(site) ? site : (allowedOrigins(env)[0] ?? ""))}&orderId=${orderId}`,
        },
        fetcher,
      );
      if (!r.ok || !r.body.mul_no || !/^https?:\/\//.test(r.body.payurl ?? "")) {
        console.error("payapp payrequest failed", orderId, r.ok ? "no payurl" : `${r.code} ${r.message}`);
        return error("paymentFailed", 502);
      }
      await store.setRequestNo(orderId, r.body.mul_no);
      return json({ orderId, amount: product.price, credits: product.credits, productId: product.id, payUrl: r.body.payurl }, 201);
    }
    return json({ orderId, amount: product.price, credits: product.credits, productId: product.id }, 201);
  }

  // The result page asks until PayApp's notice has arrived.
  if (path.startsWith("/v1/orders/") && req.method === "GET") {
    const order = await store.order(path.slice("/v1/orders/".length, 80));
    if (!order || order.accountId !== accountId) return error("badOrder", 404);
    return json({ status: order.status, credits: order.credits, entries: await entries() });
  }

  if (path === "/v1/payments/confirm" && post) {
    const b = await body(req);
    const orderId = str(b.orderId, 64);
    const paymentKey = str(b.paymentKey, 200);
    const order = orderId ? await store.order(orderId) : null;
    if (!order || order.provider !== "toss" || !paymentKey) return error("badOrder", 404);
    // The amount in the success URL can be edited: it must be the order's own amount.
    if (Number(b.amount) !== order.amount) return error("amountMismatch");
    if (order.status === "created") {
      if (!payments.tossKey) return error("providerOff", 503);
      const r = await confirmPayment(payments.tossKey, { paymentKey, orderId, amount: order.amount }, fetcher);
      // Approved is not paid: a virtual account is approved while it still waits for the deposit.
      if (r.ok && r.body.status === "DONE") await store.markPaid(order, paymentKey, at);
      else {
        // It may have been approved before and the answer lost: then the lookup adds the credits.
        const looked = await syncOrder(payments, orderId);
        // Neither call was answered: the money may have moved, so this is not a failure yet. Asking again is safe.
        if (!looked && outcomeUnknown(r)) return error("waiting", 502);
        if ((await store.order(orderId))?.status === "created") return json({ error: "paymentFailed", ...(r.ok ? { code: String(r.body.status) } : r.error) }, 402);
      }
    } else if (order.paymentKey !== paymentKey) return error("badOrder", 404);
    // A card app may come back in another browser. Toss has checked that the payment belongs to this
    // order, and the credits went to whoever ordered: say so without showing their account.
    if (order.accountId !== accountId) return json({ elsewhere: true });
    return json({ credits: order.credits, entries: await entries() });
  }

  return error("notFound", 404);
}

/** Reads one row through Supabase's REST API: only database queries count as activity, the public keys (JWKS) do not. Throws so a failed run shows in Cloudflare. */
export async function keepSupabaseAwake(env: Env, fetcher: typeof fetch = fetch): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) throw new Error("supabase keep-alive: not configured");
  const res = await fetcher(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/cases?select=id&limit=1`, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`supabase keep-alive: ${res.status}`);
}

const worker = {
  fetch: (req: Request, env: Env) => handle(req, env),
  scheduled: (_event: unknown, env: Env) => keepSupabaseAwake(env),
};
export default worker;

/**
 * Credits server (Cloudflare Worker + D1): anonymous accounts, the credit ledger, credit purchases
 * through PortOne (KICC) and its webhook, and the operator page (admin.ts, adminPage.ts). Every credit rule comes from src/credits, the same
 * code the app runs. plan/adr/0005-credits-server.md has the design, server/README.md the setup.
 */
import { productById } from "../../src/credits/catalog";
import { earn, koreaToday, replay, spend, type Entry, type LedgerResult } from "../../src/credits/ledger";
import { admin } from "./admin";
import { adminPage } from "./adminPage";
import { problems, raise, tellOperator, type MailLike } from "./alerts";
import { backupPayments, type KvLike } from "./backup";
import { bearer, body, error, json, str } from "./http";
import { syncOrder, type PaymentContext } from "./payments";
import { claimPurchase, playAccess, syncVoided } from "./play";
import { Store, type D1Like } from "./store";
import { jwksFrom, verifyJwt, isJwt, type KeySource } from "./supabaseAuth";
import { deleteLogin, heldBy } from "./withdraw";

/** Cloudflare's rate limiting binding. */
export interface RateLimiter {
  limit(o: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  DB: D1Like;
  /** PortOne V2 API secret, set with `wrangler secret put`. Missing: no purchases. */
  PORTONE_API_SECRET?: string;
  /** "1": payments through a test channel count. Never on the live server: they would hand out credits for free. */
  PORTONE_ALLOW_TEST?: string;
  /** The Android app's package name. */
  PLAY_PACKAGE?: string;
  /** Key file (JSON) of the Google Cloud service account that may read the app's orders, set with `wrangler secret put`. Missing: the Android app sells nothing. */
  PLAY_SERVICE_ACCOUNT?: string;
  /** Bearer token for /v1/admin/*, set with `wrangler secret put`. */
  ADMIN_TOKEN: string;
  /** GoatCounter API key that may only read statistics, set with `wrangler secret put`. Unset: no visit numbers on the operator page. */
  GOATCOUNTER_TOKEN?: string;
  /** Comma-separated origins allowed to call the API, e.g. "https://dealermaster.site". */
  ALLOWED_ORIGINS: string;
  /** Supabase project URL (https://<ref>.supabase.co): members log in there (plan/adr/0008-member-login.md). Unset: no members, no purchases. */
  SUPABASE_URL?: string;
  /** Supabase publishable (public) key, for keepSupabaseAwake and a member's withdrawal. */
  SUPABASE_PUBLISHABLE_KEY?: string;
  /** Where the payment backups go (backup.ts). */
  BACKUPS?: KvLike;
  /** Cloudflare Email Service. With ALERT_TO (the operator's address, a secret: the repository is public) and ALERT_FROM it mails problems. */
  EMAIL?: MailLike;
  ALERT_TO?: string;
  ALERT_FROM?: string;
  /** Address of the operator page, for the link in that mail (a secret too: the README keeps the address out). */
  ADMIN_URL?: string;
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
    const { pathname } = new URL(req.url);
    console.error("request failed", pathname, e);
    await raise(new Store(env.DB), "server", `${pathname}: ${String(e)}`, (deps.now?.() ?? new Date()).toISOString());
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
  const play = playAccess(env.PLAY_PACKAGE, env.PLAY_SERVICE_ACCOUNT);
  const payments: PaymentContext = { store, portone: env.PORTONE_API_SECRET?.trim() || null, allowTest: env.PORTONE_ALLOW_TEST === "1", at, fetcher };

  if (path === "/v1/health") return json({ ok: true });

  // Read by .github/workflows/server-watch.yml, which tells the operator. Says only what kind of problem waits.
  if (path === "/v1/status" && req.method === "GET") {
    if (await over(env.LIMIT_API, `status:${ip}`)) return error("tooSoon", 429);
    const found = problems(await store.alerts());
    return json({ ok: found.length === 0, problems: found });
  }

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
    return admin(req, env.ADMIN_TOKEN, path, today, { ...payments, play }, { token: env.GOATCOUNTER_TOKEN?.trim(), ownHosts: allowedOrigins(env).map((o) => new URL(o).host) });
  }

  // PortOne tells about payments and cancellations. The body only says which order to look up at
  // PortOne, so a forged call can change nothing. A failed lookup answers 502 and PortOne sends it again.
  if (path === "/v1/webhooks/portone" && post) {
    if (await over(env.LIMIT_API, `webhook:${ip}`)) return error("tooSoon", 429);
    const { data } = await body(req, 65_536);
    const orderId = str(typeof data === "object" && data !== null ? (data as Record<string, unknown>).paymentId : "", 64);
    if (!orderId || (await store.order(orderId))?.provider !== "portone") return json({ ok: true });
    return (await syncOrder(payments, orderId)) === "unanswered" ? error("portoneUnavailable", 502) : json({ ok: true });
  }

  // The Android app asks before it offers to buy: nobody may pay Google for something this server cannot hand out.
  if (path === "/v1/play" && req.method === "GET") return json({ ready: play !== null });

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

  // A member withdraws. What was bought and is still left goes only when they say so (`giveUp`).
  if (path === "/v1/account/delete" && post) {
    if (!claims) return error("loginRequired", 403);
    const { giveUp } = await body(req);
    const held = accountId ? await heldBy(store, accountId, at) : null;
    if (held && (held === "refundPending" || giveUp !== true)) return error(held, 409);
    if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) throw new Error("withdrawal: supabase not configured");
    // The login first: if it fails nothing has changed, and if our part fails the same call can be sent again.
    await deleteLogin(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, token, fetcher);
    if (accountId) await store.deleteAccount(accountId);
    return json({ ok: true });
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
    if (!payments.portone) return error("providerOff", 503);
    const orderId = `dm_${randomId(18)}`;
    await store.createOrder({ orderId, accountId, productId: product.id, credits: product.credits, amount: product.price, provider: "portone" }, at);
    return json({ orderId, amount: product.price, credits: product.credits, productId: product.id }, 201);
  }

  // The player is back from the payment window: look at PortOne whether the order was paid.
  if (path === "/v1/payments/confirm" && post) {
    const b = await body(req);
    const orderId = str(b.orderId, 64);
    const order = orderId ? await store.order(orderId) : null;
    if (!order || order.provider !== "portone") return error("badOrder", 404);
    if (order.status === "created") {
      if (!payments.portone) return error("providerOff", 503);
      const result = await syncOrder(payments, orderId);
      // The webhook may have come first, so the order itself decides.
      if ((await store.order(orderId))?.status === "created") {
        // The money may have moved, so this is not a failure yet. Asking again is safe.
        if (result === "pending" || result === "unanswered") return error("waiting", 502);
        return json({ error: "paymentFailed", code: result }, 402);
      }
    }
    // A card app may come back in another browser. The credits went to whoever ordered: say so
    // without showing their account.
    if (order.accountId !== accountId) return json({ elsewhere: true });
    return json({ credits: order.credits, productId: order.productId, entries: await entries() });
  }

  // A purchase made in the Android app, just now or left over from a visit that broke off.
  if (path === "/v1/play/purchases" && post) {
    if (!isMember) return error("loginRequired", 403);
    const purchaseToken = str((await body(req)).purchaseToken, 1000);
    if (!purchaseToken) return error("badOrder", 404);
    if (!play) return error("providerOff", 503);
    const claim = await claimPurchase({ store, play, at, fetcher }, accountId, purchaseToken);
    if (claim === "pending" || claim === "unanswered") return json({ error: claim === "pending" ? "pending" : "waiting" }, 502);
    if (claim === "elsewhere") return json({ elsewhere: true });
    if (typeof claim === "string") return json({ error: "paymentFailed", code: claim }, 402);
    return json({ credits: claim.order.credits, productId: claim.order.productId, entries: await entries() });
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

/** The cron's jobs. One failing does not stop the others; each leaves a note for the operator, and the run shows as failed in Cloudflare. */
export async function scheduled(env: Env, deps: Deps = {}): Promise<void> {
  const now = (deps.now ?? (() => new Date()))();
  const store = new Store(env.DB);
  const failed: unknown[] = [];
  for (const [kind, job] of [
    ["supabase", () => keepSupabaseAwake(env, deps.fetcher)],
    ["play", () => syncVoided({ store, play: playAccess(env.PLAY_PACKAGE, env.PLAY_SERVICE_ACCOUNT), at: now.toISOString(), fetcher: deps.fetcher ?? fetch })],
    ["backup", () => backupPayments(store, env.BACKUPS, now)],
  ] as const) {
    try {
      await job();
      await store.clearAlert(kind);
    } catch (e) {
      failed.push(e);
      await raise(store, kind, String(e), now.toISOString());
    }
  }
  if (failed.length > 0) throw new AggregateError(failed, `scheduled: ${failed.map(String).join("; ")}`);
}

/** Every few minutes: mail what the operator has not heard of. Not set up: server-watch.yml still tells them, later. */
export async function watch(env: Env, now = new Date()): Promise<void> {
  const to = env.ALERT_TO?.trim();
  if (!env.EMAIL || !to || !env.ALERT_FROM) return;
  await tellOperator(new Store(env.DB), { via: env.EMAIL, to, from: env.ALERT_FROM, adminUrl: env.ADMIN_URL }, now);
}

/** wrangler.jsonc has two schedules; this one is for the mail. */
export const WATCH_CRON = "*/5 * * * *";

const worker = {
  fetch: (req: Request, env: Env) => handle(req, env),
  scheduled: (event: { cron: string }, env: Env) => (event.cron === WATCH_CRON ? watch(env) : scheduled(env)),
};
export default worker;

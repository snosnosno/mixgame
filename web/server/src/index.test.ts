import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { productById, type SkinId } from "../../src/credits/catalog";
import { replay, skinUntil, type Entry } from "../../src/credits/ledger";
import { koreaToday } from "../../src/credits/ledger";
import { handle, keepSupabaseAwake, scheduled, type Env } from "./index";
import type { D1Like, D1Statement } from "./store";

// node:sqlite (Node 22) runs the real migration, so the SQL is tested too. Typed loosely: @types/node 20 has no types for it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = (await import("node:sqlite" as string)) as any;

/** D1's binding API over node:sqlite. */
function sqliteD1(): D1Like {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/", import.meta.url)).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8"));
  const statement = (sql: string, params: unknown[] = []): D1Statement => ({
    bind: (...v) => statement(sql, v),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare: (sql) => statement(sql),
    batch: async (statements) => {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

const ORIGIN = "https://app.example";
const SUPABASE = "https://proj.supabase.co";

// Supabase signs access tokens with ES256; tests sign their own with a key pair made here.
const signing = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
const publicJwk = { ...(await crypto.subtle.exportKey("jwk", signing.publicKey)), kid: "k1" };
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)));
/** A Supabase access token for `sub`; `more` overrides claims, `key` signs with another key. */
async function supabaseToken(sub: string, more: Record<string, unknown> = {}, key: CryptoKey = signing.privateKey) {
  const head = enc({ alg: "ES256", kid: "k1", typ: "JWT" });
  const body = enc({
    iss: `${SUPABASE}/auth/v1`,
    aud: "authenticated",
    role: "authenticated",
    sub,
    email: `${sub}@Example.com`,
    exp: Math.floor(now.getTime() / 1000) + 3600,
    user_metadata: { agreed_at: "2026-12-12T02:59:00Z" },
    ...more,
  });
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}
let env: Env;
let now = new Date("2026-12-12T03:00:00Z");
let calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
let respond: (url: string) => Response;

/** What PortOne holds, by order number: the mocked API answers from here. */
let held: Map<string, { status: string; total: number; cancelled: number; channel: string; currency: string }>;
const lookup = (orderId: string) => {
  const p = held.get(orderId);
  if (!p) return Response.json({ type: "PAYMENT_NOT_FOUND" }, { status: 404 });
  return Response.json({ id: orderId, status: p.status, transactionId: `tx-${orderId}`, currency: p.currency, channel: { type: p.channel }, amount: { total: p.total, paid: p.total - p.cancelled, cancelled: p.cancelled } });
};
/** Money given back at PortOne, up to what is left. */
const giveBack = (orderId: string, amount: number) => {
  const p = held.get(orderId)!;
  p.cancelled += amount;
  p.status = p.cancelled >= p.total ? "CANCELLED" : "PARTIAL_CANCELLED";
};
/** PortOne working as it should: lookups, and cancels only when the amount left is the one given. */
function portone(url: string): Response {
  const [, id, cancel] = /\/payments\/([^/]+)(\/cancel)?$/.exec(url)!;
  if (!cancel) return lookup(decodeURIComponent(id));
  const { amount, currentCancellableAmount } = calls.at(-1)!.body as { amount: number; currentCancellableAmount: number };
  const p = held.get(id)!;
  if (p.total - p.cancelled !== currentCancellableAmount) return Response.json({ type: "CANCELLABLE_AMOUNT_CONSISTENCY_BROKEN" }, { status: 409 });
  giveBack(id, amount);
  return Response.json({ cancellation: { status: "SUCCEEDED" } });
}
const lost = () => {
  throw new Error("connection lost");
};

const fetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")), headers: init?.headers as Record<string, string> });
  return respond(url);
};

async function call(method: string, path: string, opts: { token?: string; body?: unknown; admin?: boolean; supabase?: string } = {}) {
  const headers: Record<string, string> = { Origin: ORIGIN, "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.supabase) headers["X-Supabase-Token"] = opts.supabase;
  if (opts.admin) headers.Authorization = `Bearer ${env.ADMIN_TOKEN}`;
  const res = await handle(new Request(`https://api.example${path}`, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined }), env, { now: () => now, fetcher, jwks: async () => [publicJwk] });
  return { status: res.status, headers: res.headers, json: (await res.json().catch(() => null)) as Record<string, unknown> };
}

/** An account with an empty ledger: these tests count credits from zero. */
async function newAccount() {
  const r = await call("POST", "/v1/accounts");
  expect(r.status).toBe(201);
  await env.DB.prepare("DELETE FROM ledger WHERE account_id = ?").bind(r.json.accountId).run();
  return { id: r.json.accountId as string, token: r.json.token as string };
}

let users = 0;
/** A logged-in member (buying needs one): an anonymous account linked to a new Supabase user. Calls go with the Supabase token. */
async function newMember() {
  const a = await newAccount();
  const sub = `user-${++users}`;
  const token = await supabaseToken(sub);
  const r = await call("POST", "/v1/auth/link", { token: a.token, supabase: token });
  expect(r.json).toEqual({ accountId: a.id, linked: "new" });
  await env.DB.prepare("DELETE FROM ledger WHERE account_id = ?").bind(a.id).run();
  return { id: a.id, token, sub, anonymous: a.token };
}

const balance = (r: { json: Record<string, unknown> }) => replay(r.json.entries as Entry[]);
const play = (token: string, id: string) => call("POST", "/v1/spend", { token, body: { sink: "play", target: id } });
/** `n` rounds one after another; the first three of the day are free. */
async function plays(token: string, n: number, prefix = "round") {
  for (let i = 0; i < n; i++) expect((await play(token, `${prefix}${String(i).padStart(4, "0")}`)).status).toBe(200);
}

const order = (token: string, more: Record<string, unknown> = {}) => call("POST", "/v1/orders", { token, body: { productId: "c100", ...more } });
/** The player pays in the window: PortOne has the payment, our server does not know yet. */
const pay = (orderId: string, more: Partial<{ status: string; total: number; cancelled: number; channel: string; currency: string }> = {}) =>
  held.set(orderId, { status: "PAID", total: 3900, cancelled: 0, channel: "LIVE", currency: "KRW", ...more });
const confirm = (token: string, orderId: string) => call("POST", "/v1/payments/confirm", { token, body: { orderId } });
const webhook = (paymentId: string) => call("POST", "/v1/webhooks/portone", { body: { type: "Transaction.Paid", data: { paymentId, storeId: "store-1" } } });
/** An account with one paid order: 100 credits, unless another product is given. */
async function buyer(productId = "c100", price = 3900) {
  const a = await newMember();
  const orderId = (await order(a.token, { productId })).json.orderId as string;
  pay(orderId, { total: price });
  expect((await confirm(a.token, orderId)).status).toBe(200);
  return { ...a, orderId, state: async () => balance(await call("GET", "/v1/state", { token: a.token })) };
}
const passHolder = () => buyer("pass30", 6900);
const refund = (orderId: string) => call("POST", "/v1/admin/refund", { admin: true, body: { orderId } });

beforeEach(() => {
  env = { DB: sqliteD1(), ADMIN_TOKEN: "admin-secret-token", ALLOWED_ORIGINS: ORIGIN, SUPABASE_URL: SUPABASE, PORTONE_API_SECRET: "secret-1" };
  now = new Date("2026-12-12T03:00:00Z");
  calls = [];
  held = new Map();
  respond = portone;
});

describe("supabase keep-alive", () => {
  it("queries the database with the public key, and fails loudly", async () => {
    await expect(keepSupabaseAwake(env, fetcher)).rejects.toThrow("not configured");
    env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_x";
    respond = () => new Response("[]");
    await keepSupabaseAwake(env, fetcher);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: `${SUPABASE}/rest/v1/cases?select=id&limit=1`, headers: { apikey: "sb_publishable_x" } });
    respond = () => new Response("", { status: 503 });
    await expect(keepSupabaseAwake(env, fetcher)).rejects.toThrow("503");
  });
});

describe("withdrawal", () => {
  const RPC = `${SUPABASE}/rest/v1/rpc/delete_own_account`;
  const withdraw = (token: string, body: unknown = {}) => call("POST", "/v1/account/delete", { token, body });
  let login: () => Response;
  beforeEach(() => {
    env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_x";
    login = () => new Response(null, { status: 204 });
    const other = respond;
    respond = (...a) => (a[0] === RPC ? login() : other(...a));
  });

  it("deletes the login with the member's own token, then the account; sending it again is fine", async () => {
    const m = await newMember();
    expect((await withdraw(m.token)).json).toEqual({ ok: true });
    expect(calls.at(-1)).toMatchObject({ url: RPC, headers: { apikey: "sb_publishable_x", Authorization: `Bearer ${m.token}` } });
    expect((await call("GET", "/v1/state", { token: m.token })).status).toBe(401);
    expect((await call("POST", "/v1/admin/account", { admin: true, body: { q: m.id } })).json).toMatchObject({ account: { deleted: true }, member: null, entries: [] });
    expect((await withdraw(m.token)).json).toEqual({ ok: true });
  });
  it("needs a login: an anonymous account or a forged token deletes nothing", async () => {
    const a = await newAccount();
    expect((await withdraw(a.token)).status).toBe(403);
    expect((await withdraw("a.b.c")).status).toBe(403);
    expect((await call("GET", "/v1/state", { token: a.token })).status).toBe(200);
    expect(calls.filter((c) => c.url === RPC)).toHaveLength(0);
  });
  it("keeps everything when Supabase does not delete the login", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await newMember();
    login = () => new Response("", { status: 503 });
    expect((await withdraw(m.token)).status).toBe(500);
    expect((await call("GET", "/v1/state", { token: m.token })).status).toBe(200);
  });
  it("bought credits, a running pass or a running skin go only when given up; orders stay", async () => {
    for (const [product, price, held] of [["c100", 3900, "hasPaidCredits"], ["pass30", 6900, "hasPurchase"]] as const) {
      const b = await buyer(product, price);
      expect((await withdraw(b.token)).json.error).toBe(held);
      expect((await call("GET", "/v1/state", { token: b.token })).status).toBe(200);
      expect((await withdraw(b.token, { giveUp: true })).status).toBe(200);
      expect((await call("POST", "/v1/admin/account", { admin: true, body: { q: b.orderId } })).json).toMatchObject({ account: { deleted: true }, orders: [{ orderId: b.orderId }] });
    }
    const skin = productById("midnight-owl-7")!;
    const s = await buyer(skin.id, skin.price);
    await env.DB.prepare("UPDATE ledger SET delta = 0 WHERE account_id = ?").bind(s.id).run();
    expect((await withdraw(s.token)).json.error).toBe("hasPurchase");
    expect((await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: s.id } })).json.error).toBe("hasPurchase");
  });
  it("waits for a refund that is still on its way, even when given up", async () => {
    const b = await buyer();
    await env.DB.prepare("INSERT INTO refunds (ref, order_id, credits, amount, reason, status, at) VALUES (?, ?, 100, 3900, 'x', 'pending', ?)").bind(`${b.orderId}:0`, b.orderId, now.toISOString()).run();
    expect((await withdraw(b.token, { giveUp: true })).json.error).toBe("refundPending");
  });
});

describe("alerts", () => {
  const status = async () => (await call("GET", "/v1/status")).json;
  const LIVE = { ok: true, problems: [] };
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("a live payment that does not match its order is reported at once, a test one is not, and the operator clears it", async () => {
    const m = await newMember();
    const orderId = (await order(m.token)).json.orderId as string;
    pay(orderId, { channel: "TEST" });
    await confirm(m.token, orderId);
    expect(await status()).toEqual(LIVE);
    pay(orderId, { total: 100 });
    await confirm(m.token, orderId);
    expect(await status()).toEqual({ ok: false, problems: ["payment"] });
    const { alerts } = (await call("POST", "/v1/admin/stats", { admin: true })).json as { alerts: { kind: string; detail: string }[] };
    expect(alerts).toMatchObject([{ kind: "payment", count: 1 }]);
    expect(alerts[0].detail).toContain(orderId);
    await call("POST", "/v1/admin/clear-alert", { admin: true, body: { kind: "payment" } });
    expect(await status()).toEqual(LIVE);
  });
  it("a refused PortOne key is reported at once, a lost answer only the third time within a day", async () => {
    const m = await newMember();
    const orderId = (await order(m.token)).json.orderId as string;
    respond = () => new Response("{}", { status: 503 });
    await confirm(m.token, orderId);
    await confirm(m.token, orderId);
    now = new Date(now.getTime() + 2 * 86_400_000); // the earlier two are old by now
    const token = await supabaseToken(m.sub);
    await confirm(token, orderId);
    await confirm(token, orderId);
    expect(await status()).toEqual(LIVE);
    await confirm(token, orderId);
    expect(await status()).toEqual({ ok: false, problems: ["portone"] });
    respond = () => new Response("{}", { status: 401 });
    await confirm(token, orderId);
    expect(((await status()).problems as string[]).sort()).toEqual(["payment", "portone"]);
  });
  it("a payment that arrives after the withdrawal is reported", async () => {
    const m = await newMember();
    const orderId = (await order(m.token)).json.orderId as string;
    await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: m.id } });
    pay(orderId);
    await webhook(orderId);
    expect(await status()).toEqual({ ok: false, problems: ["payment"] });
  });
  it("server faults are reported once they repeat", async () => {
    env.SUPABASE_PUBLISHABLE_KEY = undefined;
    const m = await newMember();
    for (let i = 0; i < 3; i++) {
      expect(await status()).toEqual(LIVE);
      expect((await call("POST", "/v1/account/delete", { token: m.token })).status).toBe(500);
    }
    expect(await status()).toEqual({ ok: false, problems: ["server"] });
  });
});

describe("payment backup", () => {
  const saved = new Map<string, { sql: string; ttl?: number }>();
  const run = () => scheduled(env, { now: () => now, fetcher: async () => new Response("[]") });
  const rows = async (db: D1Like, table: string) => (await db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()).results.map((r) => ({ ...r }));
  beforeEach(() => {
    saved.clear();
    env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_x";
    env.BACKUPS = { put: async (k, sql, o) => void saved.set(k, { sql, ttl: o?.expirationTtl }) };
  });

  it("the daily and monthly copies bring every payment and refund back into an empty database, without personal data", async () => {
    const a = await buyer();
    const b = await passHolder();
    await order(b.token); // never paid: not kept
    await call("POST", "/v1/admin/refund", { admin: true, body: { orderId: a.orderId, reason: "it's a 'test'; DROP TABLE orders; --" } });
    now = new Date("2026-12-31T15:30:00Z"); // January 1st in Korea
    await run();
    expect([...saved.keys()]).toEqual(["payments/daily/2027-01-01.sql", "payments/monthly/2027-01.sql"]);
    const { sql } = saved.get("payments/daily/2027-01-01.sql")!;
    expect(sql).not.toContain("@");
    const fresh = sqliteD1();
    // D1 runs a file statement by statement: each line is one.
    for (let i = 0; i < 2; i++) for (const line of sql.split("\n").filter((l) => l.startsWith("INSERT"))) await fresh.prepare(line).run();
    const paid = (await rows(env.DB, "orders")).filter((o) => o.status !== "created");
    expect(paid).toHaveLength(2);
    expect(await rows(fresh, "orders")).toEqual(paid);
    expect(await rows(fresh, "refunds")).toEqual(await rows(env.DB, "refunds"));
    // A copy never brings a login token along.
    expect((await rows(fresh, "accounts")).every((x) => String(x.token_hash).startsWith("deleted:"))).toBe(true);
    expect((await call("POST", "/v1/admin/export", { admin: true })).json).toMatchObject({ name: "dealer-master-payments-2027-01-01.sql", sql });
    expect((await call("POST", "/v1/admin/export", { token: b.token })).status).toBe(401);
  });
  it("a failed backup is reported until one succeeds, and does not stop the Supabase call", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const good = env.BACKUPS;
    env.BACKUPS = undefined;
    await expect(run()).rejects.toThrow("BACKUPS");
    expect((await call("GET", "/v1/status")).json).toEqual({ ok: false, problems: ["backup"] });
    env.BACKUPS = good;
    await run();
    expect((await call("GET", "/v1/status")).json).toEqual({ ok: true, problems: [] });
  });
});

describe("accounts", () => {
  it("creates an anonymous account and needs its token afterwards", async () => {
    const a = await newAccount();
    expect(a.token.length).toBeGreaterThan(30);
    expect((await call("GET", "/v1/state")).status).toBe(401);
    expect((await call("GET", "/v1/state", { token: "wrong" })).status).toBe(401);
    const s = await call("GET", "/v1/state", { token: a.token });
    expect(s.json).toEqual({ accountId: a.id, member: null, entries: [] });
  });
  it("answers CORS only for the allowed origin", async () => {
    const res = await handle(new Request("https://api.example/v1/health", { method: "OPTIONS", headers: { Origin: ORIGIN } }), env);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    const other = await handle(new Request("https://api.example/v1/health", { headers: { Origin: "https://evil.example" } }), env);
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("limits and faults", () => {
  it("refuses calls over the limit, per address and per account", async () => {
    const seen: string[] = [];
    const limiter = (n: number) => ({ limit: async ({ key }: { key: string }) => ({ success: (seen.push(key), seen.filter((k) => k === key).length <= n) }) });
    env.LIMIT_ACCOUNTS = limiter(1);
    const a = await newAccount();
    expect((await call("POST", "/v1/accounts")).status).toBe(429);
    env.LIMIT_API = limiter(1);
    expect((await call("GET", "/v1/state", { token: a.token })).status).toBe(200);
    expect((await call("GET", "/v1/state", { token: a.token })).status).toBe(429);
    expect((await call("POST", "/v1/admin/stats", { token: "guess" })).status).toBe(401);
    expect((await call("POST", "/v1/admin/stats", { token: "guess" })).status).toBe(429);
  });
  it("welcome credits come with the sign-up, once: a new anonymous account has none and cannot ask for them", async () => {
    const r = await call("POST", "/v1/accounts");
    expect(r.json.entries).toEqual([]);
    const token = r.json.token as string;
    expect(await call("POST", "/v1/earn", { token, body: { source: "welcome" } })).toMatchObject({ status: 403, json: { error: "loginRequired" } });
    await call("POST", "/v1/earn", { token, body: { source: "ad" } });
    const jwt = await supabaseToken("u-welcome");
    expect((await call("POST", "/v1/auth/link", { token, supabase: jwt })).json.linked).toBe("new");
    expect(balance(await call("GET", "/v1/state", { token: jwt })).free).toBe(33);
    expect((await call("POST", "/v1/earn", { token: jwt, body: { source: "welcome" } })).status).toBe(409);
    // Clearing the browser and logging in again: the same account, no second bonus.
    const again = await newAccount();
    expect((await call("POST", "/v1/auth/link", { token: again.token, supabase: jwt })).json.linked).toBe("existing");
    expect(balance(await call("GET", "/v1/state", { token: jwt })).free).toBe(33);
  });
  it("an account that got its welcome credits on the first visit, as before, gets no more when signing up", async () => {
    const a = await newAccount();
    await env.DB.prepare("INSERT INTO ledger (account_id, reason, ref, kind, delta, at) VALUES (?, 'welcome', '1', 'free', 30, ?)").bind(a.id, now.toISOString()).run();
    const jwt = await supabaseToken("u-early");
    await call("POST", "/v1/auth/link", { token: a.token, supabase: jwt });
    expect(balance(await call("GET", "/v1/state", { token: jwt })).free).toBe(30);
  });
  it("a server fault still answers with CORS headers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    env.DB = { prepare: () => { throw new Error("D1 down"); }, batch: () => Promise.reject(new Error("D1 down")) };
    const r = await call("GET", "/v1/state", { token: "x" });
    expect([r.status, r.json.error, r.headers.get("Access-Control-Allow-Origin")]).toEqual([500, "server", ORIGIN]);
  });
  it("the operator page runs only its own script", async () => {
    const res = await handle(new Request("https://api.example/admin"), env);
    const html = await res.text();
    const nonce = /script-src 'nonce-([^']+)'/.exec(res.headers.get("Content-Security-Policy")!)![1];
    expect(html).toContain(`<script nonce="${nonce}">`);
    expect(html).not.toContain("innerHTML");
  });
});

describe("visits (GoatCounter)", () => {
  const visits = (days?: number) => call("POST", "/v1/admin/visits", { admin: true, body: { days } });
  const hit = (path_id: number, path: string, count: number, event = false) => ({ path_id, path, count, event, stats: [{ day: "2026-12-10", daily: 0 }, { day: "2026-12-11", daily: count - 1 }, { day: "2026-12-12", daily: 1 }] });

  it("needs the operator's token, and says so when no key is set", async () => {
    expect((await call("POST", "/v1/admin/visits", { token: "guess" })).status).toBe(401);
    expect(await visits()).toMatchObject({ status: 503, json: { error: "visitsOff" } });
    expect(calls).toEqual([]);
  });
  it("adds up pages and events over every batch, and asks for referrers of pages only", async () => {
    env.GOATCOUNTER_TOKEN = "gc-key";
    respond = (url) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/hits")) {
        return u.searchParams.has("exclude_paths")
          ? Response.json({ hits: [hit(3, "/games/plo/?ref=share", 2), hit(4, "drill-start/plo/showdown", 6, true)], more: false })
          : Response.json({ hits: [hit(1, "/games/plo", 5), hit(2, "drill-start/horse", 4, true)], more: true });
      }
      if (u.pathname.endsWith("/toprefs")) return Response.json({ stats: [{ id: "", name: "", count: 3 }, { name: "app.example/daily", count: 9 }, { name: "Google", count: 4 }] });
      if (u.pathname.endsWith("/sizes")) return Response.json({ stats: [{ id: "phone", name: "", count: 7 }, { id: "tablet", name: "", count: 0 }] });
      return Response.json({ stats: [{ id: "KR", name: "South Korea", count: 7 }] });
    };
    expect(await visits(7)).toMatchObject({
      status: 200,
      json: {
        total: 7,
        // A day nobody came stays in, or the chart would join the days around it.
        days: [{ name: "2026-12-10", count: 0 }, { name: "2026-12-11", count: 5 }, { name: "2026-12-12", count: 2 }],
        pages: [{ name: "/games/plo", count: 7 }],
        events: { "drill-start": 10 },
        refs: [{ name: "Google", count: 4 }, { name: "", count: 3 }],
        countries: [{ name: "KR", count: 7 }],
        sizes: [{ name: "phone", count: 7 }],
        browsers: [{ name: "South Korea", count: 7 }],
        more: false,
      },
    });
    const asked = calls.map((c) => new URL(c.url).searchParams);
    // Seven days with today, from midnight in Korea.
    expect(asked[0].get("start")).toBe("2026-12-05T15:00:00.000Z");
    expect(asked[1].get("exclude_paths")).toBe("1,2");
    expect(asked.slice(2).map((q) => q.get("include_paths"))).toEqual(["1,3", "1,3", "1,3", "1,3"]);
    expect(calls.every((c) => c.headers.Authorization === "Bearer gc-key")).toBe(true);
  });
  it("no visits yet is an answer, not a fault", async () => {
    env.GOATCOUNTER_TOKEN = "gc-key";
    respond = () => Response.json({ hits: null, more: false });
    expect(await visits()).toMatchObject({ status: 200, json: { total: 0, days: [], refs: [] } });
    expect(calls).toHaveLength(1);
  });
  it("tells a refused key from a broken answer, and waits when told to slow down", async () => {
    env.GOATCOUNTER_TOKEN = "gc-key";
    respond = () => new Response("{}", { status: 403 });
    expect(await visits()).toMatchObject({ status: 502, json: { error: "visitsKey" } });
    respond = () => new Response("<html>", { status: 200 });
    expect(await visits()).toMatchObject({ status: 502, json: { error: "visitsFailed" } });
    let asked = 0;
    respond = () => (asked++ ? Response.json({ hits: [], more: false }) : new Response("{}", { status: 429 }));
    expect((await visits()).status).toBe(200);
  });
});

describe("earning and spending", () => {
  it("a round without the clock costs two credits once the free rounds are used", async () => {
    const a = await newMember();
    await call("POST", "/v1/earn", { token: a.token, body: { source: "daily", key: "2026-12-12" } }); // 3 credits
    await plays(a.token, 3);
    const untimed = (id: string) => call("POST", "/v1/spend", { token: a.token, body: { sink: "untimed", target: id } });
    expect(balance(await untimed("slow0001")).total).toBe(1);
    expect(balance(await untimed("slow0001")).total).toBe(1); // sent again: paid once
    const short = await untimed("slow0002");
    expect([short.status, short.json.error, balance(short).total]).toEqual([409, "insufficient", 1]);
    expect((await play(a.token, "plain0001")).status).toBe(200);
  });

  it("applies the shared rules with Korea's date", async () => {
    const a = await newMember();
    expect(balance(await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } })).free).toBe(30);
    expect((await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } })).status).toBe(409);
    // 2026-12-12 15:30 UTC is already the 13th in Korea.
    now = new Date("2026-12-12T15:30:00Z");
    const token = await supabaseToken(a.sub);
    expect(koreaToday(now)).toBe("2026-12-13");
    expect((await call("POST", "/v1/earn", { token, body: { source: "daily", key: "2026-12-10" } })).json.error).toBe("badKey");
    expect((await call("POST", "/v1/earn", { token, body: { source: "daily", key: "2026-12-13" } })).status).toBe(200);
  });
  it("ad rewards follow the server's clock: a second one within 30 s is refused", async () => {
    const a = await newAccount();
    expect((await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } })).status).toBe(200);
    const again = await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } });
    expect([again.status, again.json.error]).toEqual([409, "tooSoon"]);
    now = new Date(now.getTime() + 30_000);
    expect(balance(await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } })).free).toBe(6);
  });

  it("plays: three free, then credits; the same play twice is charged once", async () => {
    const a = await newMember();
    await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } });
    for (const id of ["play-0001", "play-0002", "play-0003", "play-0004"]) await play(a.token, id);
    expect(balance(await call("GET", "/v1/state", { token: a.token })).total).toBe(29);
    const again = await play(a.token, "play-0004");
    expect([again.status, balance(again).total]).toEqual([200, 29]);
    // A free round sent again after the free rounds ran out is not charged as a paid one.
    const free = await play(a.token, "play-0001");
    expect([free.status, balance(free).total]).toEqual([200, 29]);
  });
  it("two plays at once with one credit: one goes through", async () => {
    const a = await newAccount();
    await plays(a.token, 3);
    await call("POST", "/v1/admin/grant", { admin: true, body: { accountId: a.id, credits: 1, ref: "x" } });
    const rs = await Promise.all([play(a.token, "both-0001"), play(a.token, "both-0002")]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.json.error).toBe("insufficient");
    expect(balance(await call("GET", "/v1/state", { token: a.token })).total).toBe(0);
  });
  it("requests at the same moment cannot pass a cap", async () => {
    const a = await newAccount();
    await Promise.all([1, 2, 3, 4, 5, 6].map(() => call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } })));
    expect(balance(await call("GET", "/v1/state", { token: a.token })).free).toBe(3); // one ad: the rest are too soon
  });
});

describe("buying credits", () => {
  it("prices come from the server", async () => {
    const a = await newMember();
    expect((await order(a.token, { productId: "free-stuff" })).status).toBe(400);
    const o = await order(a.token, { productId: "c270", amount: 100 });
    expect(o.json).toMatchObject({ amount: 9900, credits: 270 });
    expect(o.json.orderId).toMatch(/^dm_[\w-]{6,61}$/);
  });

  it("refund: free credits go first, needs the operator, and happens once", async () => {
    const a = await buyer();
    await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } });
    await plays(a.token, 103); // 3 free rounds, then 30 free + 70 paid credits
    expect((await call("POST", "/v1/admin/refund", { body: { orderId: a.orderId } })).status).toBe(401);
    expect((await refund(a.orderId)).json).toEqual({ credits: 30, amount: 1170 });
    expect(await a.state()).toMatchObject({ free: 0, paid: 0 });
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("never offers more than PortOne still holds for the order", async () => {
    const a = await buyer();
    await plays(a.token, 33); // 30 paid credits spent
    giveBack(a.orderId, 3000);
    await webhook(a.orderId);
    const more = (await order(a.token)).json.orderId as string;
    pay(more);
    await confirm(a.token, more);
    expect((await refund(a.orderId)).json).toEqual({ credits: 24, amount: 900 });
    expect(calls.at(-1)!.body).toMatchObject({ amount: 900, currentCancellableAmount: 900 });
  });

  it("canceling spent credits at PortOne never leaves a negative balance", async () => {
    const a = await buyer();
    await plays(a.token, 13);
    giveBack(a.orderId, 3900);
    await webhook(a.orderId);
    expect(await a.state()).toMatchObject({ paid: 0, total: 0 });
  });

  it("an account whose refund waits for an answer cannot be deleted", async () => {
    const a = await buyer();
    respond = lost;
    expect((await refund(a.orderId)).json.error).toBe("refundPending");
    expect((await a.state()).paid).toBe(0);
    expect((await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: a.id } })).json.error).toBe("hasPaidCredits");
  });

  it("a player sees only their own paid orders", async () => {
    const a = await buyer();
    const b = await newMember();
    await order(a.token); // never paid
    await refund(a.orderId);
    expect((await call("GET", "/v1/orders", { token: a.token })).json).toEqual({
      bank: null,
      waiting: [],
      orders: [{ orderId: a.orderId, credits: 100, amount: 3900, paidAt: "2026-12-12T03:00:00.000Z", productId: "c100", refunded: 3900 }],
    });
    expect((await call("GET", "/v1/orders", { token: b.token })).json).toEqual({ bank: null, waiting: [], orders: [] });
    expect((await call("GET", "/v1/orders")).status).toBe(401);
  });

  it("the operator finds an account by order number, sees the day's figures, and deletes on request", async () => {
    const admin = (path: string, body: unknown = {}) => call("POST", `/v1/admin/${path}`, { admin: true, body });
    now = new Date("2026-12-12T15:30:00Z"); // the 13th in Korea
    const a = await buyer();
    await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } });
    await plays(a.token, 13); // 3 free rounds, then 3 free + 7 paid credits
    const found = (await admin("account", { q: a.orderId })).json as { account: { id: string }; orders: { refundable: unknown }[] };
    expect(found.account.id).toBe(a.id);
    expect(found.orders[0].refundable).toEqual({ credits: 93, amount: 3627 });
    expect((await admin("account", { q: "nobody" })).status).toBe(404);
    const stats = (await admin("stats")).json;
    expect(stats).toMatchObject({ unspentPaid: 93, days: [{ day: "2026-12-13", orders: 1, sales: 3900, refunds: 0, earned: 3, spent: 10, plays: 13, ads: 1, accounts: 1 }] });

    expect((await admin("delete-account", { accountId: a.id })).json.error).toBe("hasPaidCredits");
    await refund(a.orderId);
    expect((await admin("stats")).json).toMatchObject({ unspentPaid: 0, days: [{ refunds: 3627 }] });
    expect((await admin("delete-account", { accountId: a.id })).json).toEqual({ ok: true });
    expect((await call("GET", "/v1/state", { token: a.token })).status).toBe(401);
    const gone = (await admin("account", { q: a.id })).json;
    expect(gone).toMatchObject({ account: { deleted: true }, entries: [], orders: [{ orderId: a.orderId }] });
    expect((await admin("grant", { accountId: a.id, credits: 1, ref: "x" })).status).toBe(400);
  });

  it("a pass order adds its entry, not credits; retired products are refused", async () => {
    const a = await newMember();
    for (const productId of ["noads", "c600"]) expect((await order(a.token, { productId })).json.error).toBe("badProduct");
    const p = await passHolder();
    expect(await p.state()).toMatchObject({ total: 0, passUntil: new Date(now.getTime() + 30 * 86_400_000).toISOString() });
  });

  it("an account with a running pass cannot be deleted", async () => {
    const del = (accountId: string) => call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId } });
    const a = await passHolder();
    expect((await del(a.id)).json.error).toBe("hasPurchase");
    now = new Date(now.getTime() + 31 * 86_400_000); // the pass has ended
    expect((await del(a.id)).json).toEqual({ ok: true });
  });

  it("refunding a pass ends it; a refusal brings it back", async () => {
    const a = await passHolder();
    expect((await refund(a.orderId)).json).toEqual({ credits: 0, amount: 6900 });
    expect((await a.state()).passUntil).toBeNull();

    const b = await passHolder();
    const until = (await b.state()).passUntil;
    expect(until).not.toBeNull();
    respond = (url) => (url.endsWith("/cancel") ? Response.json({ type: "FORBIDDEN" }, { status: 403 }) : portone(url));
    expect((await refund(b.orderId)).json.error).toBe("cancelFailed");
    expect((await b.state()).passUntil).toBe(until);
  });

  it("a partial cancel at PortOne ends a pass", async () => {
    const a = await passHolder();
    giveBack(a.orderId, 3450);
    await webhook(a.orderId);
    expect((await a.state()).passUntil).toBeNull();
  });

  it("the operator API stays shut without a long token", async () => {
    env.ADMIN_TOKEN = "short";
    expect((await call("POST", "/v1/admin/stats", { admin: true, body: {} })).status).toBe(401);
    env.ADMIN_TOKEN = undefined as unknown as string;
    expect((await call("POST", "/v1/admin/stats", { token: "undefined", body: {} })).status).toBe(401);
  });

  it("admin grants free credits once per reference", async () => {
    const a = await newMember();
    expect((await call("POST", "/v1/admin/grant", { admin: true, body: { accountId: a.id, credits: 30, ref: "report-12" } })).json).toEqual({ added: true });
    expect((await call("POST", "/v1/admin/grant", { admin: true, body: { accountId: a.id, credits: 30, ref: "report-12" } })).json).toEqual({ added: false });
    expect((await call("POST", "/v1/admin/grant", { admin: true, body: { accountId: "nobody", credits: 30, ref: "x" } })).status).toBe(400);
    expect(balance(await call("GET", "/v1/state", { token: a.token })).free).toBe(30);
  });
});

describe("members (ADR-0008)", () => {
  it("signing up keeps this device's credits and retires its recovery code", async () => {
    const a = await newAccount();
    await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } });
    const before = balance(await call("GET", "/v1/state", { token: a.token })).total;
    const jwt = await supabaseToken("u-new");
    expect((await call("POST", "/v1/auth/link", { token: a.token, supabase: jwt })).json).toEqual({ accountId: a.id, linked: "new" });
    const state = await call("GET", "/v1/state", { token: jwt });
    expect(state.json.member).toEqual({ email: "u-new@example.com" });
    expect(balance(state).total).toBe(before + 30); // and the welcome credits
    expect((await call("GET", "/v1/state", { token: a.token })).status).toBe(401);
  });

  it("logging in on another device uses the member's account and leaves that device's credits apart", async () => {
    const m = await newMember();
    const other = await newAccount();
    await call("POST", "/v1/earn", { token: other.token, body: { source: "ad" } });
    expect((await call("POST", "/v1/auth/link", { token: other.token, supabase: m.token })).json).toEqual({ accountId: m.id, linked: "existing" });
    expect(balance(await call("GET", "/v1/state", { token: m.token })).total).toBe(0);
  });

  it("refuses tokens that are forged, expired, for another project or without consent", async () => {
    const a = await newAccount();
    const wrongKey = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    for (const bad of [
      await supabaseToken("u-x", {}, wrongKey.privateKey),
      await supabaseToken("u-x", { exp: Math.floor(now.getTime() / 1000) - 1 }),
      await supabaseToken("u-x", { iss: "https://other.supabase.co/auth/v1" }),
      await supabaseToken("u-x", { aud: "anon", role: "anon" }),
      "a.b.c",
    ])
      expect((await call("POST", "/v1/auth/link", { token: a.token, supabase: bad })).json.error).toBe("badLogin");
    expect((await call("POST", "/v1/auth/link", { token: a.token, supabase: await supabaseToken("u-x", { user_metadata: {} }) })).json.error).toBe("agreeRequired");
    // A valid token of a user who never linked reaches no account.
    expect((await call("GET", "/v1/state", { token: await supabaseToken("u-x") })).status).toBe(401);
    // Without the Supabase project set, nobody is a member.
    env.SUPABASE_URL = undefined;
    expect((await call("POST", "/v1/auth/link", { token: a.token, supabase: await supabaseToken("u-y") })).json.error).toBe("badLogin");
  });

  it("buying needs a login", async () => {
    const a = await newAccount();
    expect((await order(a.token)).json).toEqual({ error: "loginRequired" });
    const m = await newMember();
    expect((await order(m.token)).status).toBe(201);
  });

  it("the operator finds a member by email, and deleting the account ends the login", async () => {
    const m = await newMember();
    const found = await call("POST", "/v1/admin/account", { admin: true, body: { q: `${m.sub}@EXAMPLE.com` } });
    expect(found.json.member).toMatchObject({ email: `${m.sub}@example.com` });
    expect((found.json.account as { id: string }).id).toBe(m.id);
    expect((await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: m.id } })).json).toEqual({ ok: true });
    expect((await call("GET", "/v1/state", { token: m.token })).status).toBe(401);
  });
});

describe("skin passes", () => {
  const [week, day, month, set] = (["midnight-card-7", "midnight-card-1", "royal-fox-30", "royal-set-7"] as const).map((id) => productById(id)!);
  const state = (token: string) => call("GET", "/v1/state", { token });
  const until = async (token: string, id: SkinId) => skinUntil((await state(token)).json.entries as Entry[], id, now.toISOString());
  const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();

  it("a paid pass comes with its credits and says which product it was; bought again it is added on", async () => {
    const a = await newMember();
    const made = await order(a.token, { productId: "midnight-card-7" });
    expect(made.json).toMatchObject({ amount: week.price, credits: week.credits });
    const orderId = made.json.orderId as string;
    expect(await until(a.token, "midnight-card")).toBeNull();
    pay(orderId, { total: week.price });
    for (let i = 0; i < 2; i++) {
      expect((await confirm(a.token, orderId)).json).toMatchObject({ credits: week.credits, productId: "midnight-card-7" });
      await webhook(orderId);
    }
    expect(balance(await state(a.token))).toMatchObject({ free: 0, paid: week.credits });
    expect(await until(a.token, "midnight-card")).toBe(inDays(7));
    const again = (await order(a.token, { productId: "midnight-card-1" })).json.orderId as string;
    pay(again, { total: day.price });
    await confirm(a.token, again);
    expect(await until(a.token, "midnight-card")).toBe(inDays(8));
    expect((await order(a.token, { productId: "midnight-card" })).json.error).toBe("badProduct");
  });

  it("refund: the credits left and the days not begun; the skin comes off", async () => {
    const a = await buyer(week.id, week.price);
    await plays(a.token, 8); // three free ones, then five credits
    expect((await refund(a.orderId)).json).toEqual({ credits: week.credits - 5, amount: week.price - 5 * 39 });
    expect((await a.state()).total).toBe(0);
    expect(await until(a.token, "midnight-card")).toBeNull();
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("refund with every credit used still takes the skin; a refusal gives it back", async () => {
    const a = await buyer(month.id, month.price);
    await plays(a.token, 3 + month.credits);
    respond = (url) => (url.endsWith("/cancel") ? Response.json({ type: "FORBIDDEN" }, { status: 403 }) : portone(url));
    expect((await refund(a.orderId)).json.error).toBe("cancelFailed");
    expect(await until(a.token, "royal-fox")).toBe(inDays(30));
    respond = portone;
    expect((await refund(a.orderId)).json).toEqual({ credits: 0, amount: month.price - month.credits * 39 });
    expect(await until(a.token, "royal-fox")).toBeNull();
  });

  it("once it is over and 7 days have passed nothing is refunded here; a cancel at PortOne still takes everything back", async () => {
    const a = await buyer(set.id, set.price);
    now = new Date(now.getTime() + 8 * 86_400_000);
    expect((await refund(a.orderId)).json.error).toBe("nothingToRefund");
    giveBack(a.orderId, set.price);
    await webhook(a.orderId);
    // The token of the first day has run out: read the ledger as the operator does.
    const { entries } = (await call("POST", "/v1/admin/account", { admin: true, body: { q: a.orderId } })).json as { entries: Entry[] };
    expect(replay(entries).total).toBe(0);
  });
});

describe("buying through PortOne (ADR-0011)", () => {
  const paid = async (token: string) => balance(await call("GET", "/v1/state", { token })).paid;

  it("the order keeps the server's price; a paid one adds its credits once, however often it is reported", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    expect(orderId.length).toBeLessThanOrEqual(40); // PortOne's limit
    pay(orderId);
    for (let i = 0; i < 2; i++) {
      const r = await confirm(a.token, orderId);
      expect([r.status, r.json.credits, balance(r).paid]).toEqual([200, 100, 100]);
      expect((await webhook(orderId)).status).toBe(200);
    }
    expect(calls[0]).toMatchObject({ url: `https://api.portone.io/payments/${orderId}`, headers: { Authorization: "PortOne secret-1" } });
    expect(await paid(a.token)).toBe(100);
  });

  it("the webhook alone is enough when the player never comes back", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    pay(orderId);
    await webhook(orderId);
    expect(await paid(a.token)).toBe(100);
  });

  it("unpaid, failed, waiting: nothing is added, and only a clear answer is a failure", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    const ask = async () => {
      const r = await confirm(a.token, orderId);
      return [r.status, r.json.error];
    };
    expect(await ask()).toEqual([402, "paymentFailed"]); // PortOne has never heard of it
    for (const [status, answer] of [["FAILED", [402, "paymentFailed"]], ["READY", [502, "waiting"]], ["PAY_PENDING", [502, "waiting"]], ["VIRTUAL_ACCOUNT_ISSUED", [502, "waiting"]]] as const) {
      pay(orderId, { status });
      expect(await ask()).toEqual(answer);
    }
    respond = lost;
    expect(await ask()).toEqual([502, "waiting"]);
    expect((await webhook(orderId)).status).toBe(502);
    respond = () => Response.json({ type: "UNAUTHORIZED" }, { status: 401 });
    expect(await ask()).toEqual([502, "waiting"]);
    expect(await paid(a.token)).toBe(0);
    respond = portone;
    pay(orderId);
    expect((await confirm(a.token, orderId)).status).toBe(200);
    expect(await paid(a.token)).toBe(100);
  });

  it("an edited amount or currency, or a test payment, buys nothing", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const wrong of [{ total: 100 }, { currency: "USD" }, { channel: "TEST" }, { channel: "" }]) {
      pay(orderId, wrong);
      expect((await confirm(a.token, orderId)).json).toEqual({ error: "paymentFailed", code: "mismatch" });
      expect((await webhook(orderId)).status).toBe(200);
      expect((await call("POST", "/v1/admin/sync", { admin: true, body: { orderId } })).json).toEqual({ result: "mismatch" });
    }
    expect(await paid(a.token)).toBe(0);
    env.PORTONE_ALLOW_TEST = "1"; // a local server only
    pay(orderId, { channel: "TEST" });
    expect((await confirm(a.token, orderId)).status).toBe(200);
  });

  it("without the secret nothing is sold, confirmed or refunded", async () => {
    const a = await buyer();
    const open = (await order(a.token)).json.orderId as string;
    env.PORTONE_API_SECRET = " ";
    expect((await order(a.token)).json.error).toBe("providerOff");
    expect((await confirm(a.token, open)).json.error).toBe("providerOff");
    expect((await refund(a.orderId)).json.error).toBe("providerOff");
    expect((await a.state()).paid).toBe(100);
  });

  it("orders of the providers before cannot be confirmed, synced or refunded here", async () => {
    const a = await buyer();
    await env.DB.prepare("UPDATE orders SET provider = 'payapp' WHERE order_id = ?").bind(a.orderId).run();
    const before = calls.length;
    expect((await refund(a.orderId)).json.error).toBe("providerOff");
    expect((await call("POST", "/v1/admin/sync", { admin: true, body: { orderId: a.orderId } })).json.error).toBe("providerOff");
    expect((await confirm(a.token, a.orderId)).status).toBe(404);
    expect((await webhook(a.orderId)).status).toBe(200);
    expect(calls).toHaveLength(before);
    expect((await a.state()).paid).toBe(100);
  });

  it("a webhook for someone else's payment, or a broken one, is ignored", async () => {
    for (const body of [{}, { data: null }, { data: "x" }, { data: { paymentId: "other-app-1" } }]) expect((await call("POST", "/v1/webhooks/portone", { body })).status).toBe(200);
    expect(calls).toHaveLength(0);
  });

  it("coming back in another browser pays the order for the one who ordered, and shows nothing of the account", async () => {
    const a = await newMember();
    const other = await newAccount();
    const orderId = (await order(a.token)).json.orderId as string;
    pay(orderId);
    expect((await confirm(other.token, orderId)).json).toEqual({ elsewhere: true });
    expect(await paid(a.token)).toBe(100);
    expect(await paid(other.token)).toBe(0);
  });

  it("refund: the unused part goes back once, and its own webhook is not counted again", async () => {
    const a = await buyer();
    await plays(a.token, 73); // 3 free, 70 paid
    expect((await call("POST", "/v1/admin/refund", { admin: true, body: { orderId: a.orderId, reason: "test" } })).json).toEqual({ credits: 30, amount: 1170 });
    expect(calls.at(-1)).toMatchObject({ url: `https://api.portone.io/payments/${a.orderId}/cancel`, body: { reason: "test", amount: 1170, currentCancellableAmount: 3900 } });
    for (let i = 0; i < 2; i++) await webhook(a.orderId);
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 1170 }]);
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("a refused refund gives the credits back, also when the refusal comes as a failed cancellation", async () => {
    const a = await buyer();
    for (const no of [() => Response.json({ type: "PAYMENT_NOT_PAID", message: "취소 불가" }, { status: 409 }), () => Response.json({ cancellation: { status: "FAILED" } })]) {
      respond = (url) => (url.endsWith("/cancel") ? no() : portone(url));
      expect((await refund(a.orderId)).json.error).toBe("cancelFailed");
      expect((await a.state()).paid).toBe(100);
    }
    respond = portone;
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
  });

  it("no clear answer to a refund: the credits stay held, and asking again never pays back twice", async () => {
    // Not canceled the first time.
    for (const unclear of [lost, () => Response.json({ type: "PG_PROVIDER" }, { status: 502 }), () => Response.json({ cancellation: { status: "REQUESTED" } })]) {
      const a = await buyer();
      respond = unclear;
      expect((await refund(a.orderId)).json.error).toBe("refundPending");
      expect((await a.state()).paid).toBe(0);
      respond = portone;
      expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
      expect(held.get(a.orderId)!.cancelled).toBe(3900);
    }
    // Canceled, but the answer was lost.
    const b = await buyer();
    await plays(b.token, 73);
    respond = (url) => {
      portone(url);
      return lost();
    };
    expect((await refund(b.orderId)).json.error).toBe("refundPending");
    respond = portone;
    expect((await refund(b.orderId)).json).toEqual({ credits: 30, amount: 1170 });
    expect(held.get(b.orderId)!.cancelled).toBe(1170);
    expect((await b.state()).paid).toBe(0);
  });

  it("cancels made at PortOne take the credits back once, also in parts", async () => {
    const a = await buyer();
    giveBack(a.orderId, 1000);
    for (let i = 0; i < 2; i++) await webhook(a.orderId);
    expect((await a.state()).paid).toBe(74); // 1,000 of 3,900 won = 26 credits
    giveBack(a.orderId, 2900);
    for (let i = 0; i < 2; i++) await webhook(a.orderId);
    expect((await a.state()).paid).toBe(0);
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 3900 }]);
  });

  it("a full cancel at PortOne during our partial refund takes back everything", async () => {
    const a = await buyer();
    await plays(a.token, 13); // 10 paid credits spent
    giveBack(a.orderId, 3900);
    await refund(a.orderId);
    expect((await a.state()).paid).toBe(0);
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 3900 }]);
  });

  it("a payment canceled before we heard of it leaves nothing to spend", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    pay(orderId, { status: "CANCELLED", cancelled: 3900 });
    await webhook(orderId);
    expect(await paid(a.token)).toBe(0);
  });

  it("the operator's list says who bought, and puts a refund waiting for an answer first", async () => {
    const waiting = await buyer();
    now = new Date(now.getTime() + 60_000);
    const newer = await buyer();
    respond = () => new Response("oops", { status: 500 });
    await refund(waiting.orderId);
    const { orders } = (await call("POST", "/v1/admin/stats", { admin: true, body: {} })).json;
    expect(orders).toMatchObject([
      { orderId: waiting.orderId, pending: 1, email: expect.stringContaining("@") },
      { orderId: newer.orderId, pending: 0, email: expect.stringContaining("@") },
    ]);
  });

  it("the operator can bring an order in line with PortOne", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    const sync = async () => (await call("POST", "/v1/admin/sync", { admin: true, body: { orderId } })).json;
    expect(await sync()).toEqual({ result: "unpaid" });
    pay(orderId);
    expect(await sync()).toEqual({ result: "ok" });
    expect(await paid(a.token)).toBe(100);
    respond = lost;
    expect(await sync()).toEqual({ error: "portoneUnavailable" });
  });
});

describe("bank transfers (ADR-0013)", () => {
  const BANK = "테스트은행|000-0000-0000|홍길동";
  const order = (token: string, productId = "c100", payer = "김손님") => call("POST", "/v1/orders", { token, body: { productId, method: "transfer", payer } });
  const confirm = (orderId: unknown) => call("POST", "/v1/admin/confirm-transfer", { admin: true, body: { orderId } });
  const paid = async (token: string) => replay((await call("GET", "/v1/state", { token })).json.entries as Entry[]);
  beforeEach(() => {
    env.BANK_ACCOUNT = BANK;
  });

  it("nothing is given until the operator sees the money, and then once", async () => {
    const m = await newMember();
    const o = await order(m.token);
    expect(o.status).toBe(201);
    expect(o.json).toMatchObject({ amount: 3900, payer: "김손님", bank: { bank: "테스트은행", number: "000-0000-0000", holder: "홍길동" } });
    expect((await paid(m.token)).paid).toBe(0);
    // The player cannot confirm it themselves, nor can PortOne's webhook.
    expect((await call("POST", "/v1/payments/confirm", { token: m.token, body: { orderId: o.json.orderId } })).status).toBe(404);
    await call("POST", "/v1/webhooks/portone", { body: { data: { paymentId: o.json.orderId } } });
    expect((await call("POST", "/v1/admin/confirm-transfer", { token: m.token, body: { orderId: o.json.orderId } })).status).toBe(401);
    expect((await paid(m.token)).paid).toBe(0);

    const stats = await call("POST", "/v1/admin/stats", { admin: true });
    expect(stats.json.waiting).toMatchObject([{ orderId: o.json.orderId, payer: "김손님", email: `${m.sub}@example.com` }]);
    expect((await confirm(o.json.orderId)).status).toBe(200);
    expect((await confirm(o.json.orderId)).status).toBe(200);
    expect((await paid(m.token)).paid).toBe(100);
    expect((await call("POST", "/v1/admin/stats", { admin: true })).json.waiting).toEqual([]);
    const mine = await call("GET", "/v1/orders", { token: m.token });
    expect(mine.json).toMatchObject({ waiting: [], bank: null, orders: [{ orderId: o.json.orderId, amount: 3900 }] });
  });

  it("needs a login, a name and an account to send to", async () => {
    expect((await order((await newAccount()).token)).status).toBe(403);
    const m = await newMember();
    expect((await order(m.token, "c100", "  ")).json.error).toBe("badPayer");
    for (const bad of [undefined, "", "은행만", "a|b|", "a|b|c|d"]) {
      env.BANK_ACCOUNT = bad;
      expect((await order(m.token)).json.error).toBe("providerOff");
    }
  });

  it("the same product asked for again is the same order; only so many wait, for 3 days", async () => {
    const m = await newMember();
    const first = await order(m.token);
    const again = await order(m.token, "c100", "이손님");
    expect(again.json.orderId).toBe(first.json.orderId);
    expect((await call("GET", "/v1/orders", { token: m.token })).json.waiting).toMatchObject([{ payer: "이손님", amount: 3900 }]);
    for (const id of ["c270", "pass30", "midnight-card-1", "midnight-card-7"]) expect((await order(m.token, id)).status).toBe(201);
    expect((await order(m.token, "midnight-card-30")).json.error).toBe("tooManyWaiting");
    const was = now;
    now = new Date(was.getTime() + 3 * 86_400_000 + 1000);
    const later = await supabaseToken(m.sub);
    expect((await call("GET", "/v1/orders", { token: later })).json.waiting).toEqual([]);
    // Money that comes in late can still be confirmed.
    expect((await call("POST", "/v1/admin/stats", { admin: true })).json.waiting).toHaveLength(5);
    expect((await confirm(first.json.orderId)).status).toBe(200);
    now = was;
  });

  it("refund: the credits go at once, the order is closed when the operator has sent the money", async () => {
    const m = await newMember();
    const { orderId } = (await order(m.token)).json;
    const sent = () => call("POST", "/v1/admin/refund-sent", { admin: true, body: { orderId } });
    await confirm(orderId);
    expect((await sent()).status).toBe(404); // nothing to send yet
    for (let i = 0; i < 2; i++) expect((await call("POST", "/v1/admin/refund", { admin: true, body: { orderId } })).json).toMatchObject({ credits: 100, amount: 3900, send: true });
    expect((await paid(m.token)).paid).toBe(0);
    expect(calls).toEqual([]); // PortOne has nothing to do with it
    expect((await sent()).status).toBe(200);
    expect((await sent()).status).toBe(404);
    expect((await call("GET", "/v1/orders", { token: m.token })).json.orders).toMatchObject([{ refunded: 3900 }]);
    expect((await confirm(orderId)).json.error).toBe("badOrder");
  });

  it("a withdrawn buyer gets nothing, and the operator is told to send the money back", async () => {
    const m = await newMember();
    const { orderId } = (await order(m.token)).json;
    await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: m.id } });
    expect((await confirm(orderId)).json.error).toBe("accountDeleted");
  });

  it("the payer's name stays out of the backup, and is dropped from orders never paid", async () => {
    const m = await newMember();
    const { orderId } = (await order(m.token, "c100", "백업이름")).json;
    await order(m.token, "c270", "안낸이름");
    await confirm(orderId);
    const { sql } = (await call("POST", "/v1/admin/export", { admin: true })).json;
    expect(sql).toContain(orderId);
    expect(sql).not.toContain("백업이름");
    const was = now;
    now = new Date(was.getTime() + 31 * 86_400_000);
    await scheduled({ ...env, BACKUPS: { put: async () => {} } }, { now: () => now, fetcher: async () => Response.json([]) }).catch(() => {});
    now = was;
    const { results } = await env.DB.prepare("SELECT payer FROM orders ORDER BY amount").all<{ payer: string | null }>();
    expect(results.map((r) => r.payer)).toEqual(["백업이름", null]);
  });
});

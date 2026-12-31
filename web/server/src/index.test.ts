import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { replay, type Entry } from "../../src/credits/ledger";
import { koreaToday } from "../../src/credits/ledger";
import { handle, keepSupabaseAwake, type Env } from "./index";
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

const KEYS = { userid: "seller", linkkey: "lk-1", linkval: "lv-1", requestkey: "rk-1" };
const sha = async (text: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** An answer from PayApp. */
const reply = (fields: Record<string, string>) => new Response(new URLSearchParams(fields).toString());

const fetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  calls.push({ url, body: String(init?.body ?? "{}").startsWith("{") ? JSON.parse(String(init?.body ?? "{}")) : Object.fromEntries(new URLSearchParams(String(init?.body))), headers: init?.headers as Record<string, string> });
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

const order = (token: string, more: Record<string, unknown> = {}) => call("POST", "/v1/orders", { token, body: { productId: "c100", provider: "payapp", phone: "010-1234-5678", ...more } });
/** A notice as PayApp sends it, signed with our keys unless `more` says otherwise. */
async function notice(orderId: string, more: Record<string, string> = {}) {
  const responsedate = "20261212120500";
  const fields = { userid: KEYS.userid, linkkey: KEYS.linkkey, linkval: KEYS.linkval, responsedate, hash: await sha(KEYS.userid + responsedate + KEYS.requestkey), var1: orderId, mul_no: "2000", price: "3900", pay_state: "4", ...more };
  const res = await handle(new Request("https://api.example/v1/webhooks/payapp", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() }), env, { now: () => now, fetcher });
  return { status: res.status, text: await res.text() };
}
const partial = { pay_state: "70", mul_no: "2001", orig_mul_no: "2000", orig_price: "3900" };
/** An account with one paid order: 100 credits, unless another product is given. */
async function buyer(productId = "c100", price = "3900") {
  const a = await newMember();
  const orderId = (await order(a.token, { productId })).json.orderId as string;
  expect(await notice(orderId, { price })).toEqual({ status: 200, text: "SUCCESS" });
  return { ...a, orderId, state: async () => balance(await call("GET", "/v1/state", { token: a.token })) };
}
const passHolder = () => buyer("pass30", "6900");
const refund = (orderId: string) => call("POST", "/v1/admin/refund", { admin: true, body: { orderId } });

beforeEach(() => {
  env = { DB: sqliteD1(), ADMIN_TOKEN: "admin-secret-token", ALLOWED_ORIGINS: ORIGIN, SUPABASE_URL: SUPABASE, PAYAPP_USERID: KEYS.userid, PAYAPP_LINKKEY: KEYS.linkkey, PAYAPP_LINKVAL: KEYS.linkval, PAYAPP_REQUESTKEY: KEYS.requestkey };
  now = new Date("2026-12-12T03:00:00Z");
  calls = [];
  respond = () => reply({ state: "1", errorMessage: "", mul_no: "2000", payurl: "https://payapp.kr/L/abc" });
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

  it("never offers more than PayApp still holds for the order", async () => {
    const a = await buyer();
    await plays(a.token, 33); // 30 paid credits spent
    await notice(a.orderId, { ...partial, price: "3000" });
    const more = (await order(a.token)).json.orderId as string;
    await notice(more);
    expect((await refund(a.orderId)).json).toEqual({ credits: 24, amount: 900 });
    expect(calls.at(-1)!.body).toMatchObject({ cmd: "paycancel", partcancel: "1", cancelprice: "900" });
  });

  it("canceling spent credits at PayApp never leaves a negative balance", async () => {
    const a = await buyer();
    await plays(a.token, 13);
    await notice(a.orderId, { pay_state: "9" });
    expect(await a.state()).toMatchObject({ paid: 0, total: 0 });
  });

  it("an account whose refund waits for an answer cannot be deleted", async () => {
    const a = await buyer();
    respond = () => {
      throw new Error("connection lost");
    };
    expect((await refund(a.orderId)).json.error).toBe("refundCheck");
    expect((await a.state()).paid).toBe(0);
    expect((await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: a.id } })).json.error).toBe("hasPaidCredits");
  });

  it("a player sees only their own paid orders", async () => {
    const a = await buyer();
    const b = await newMember();
    await order(a.token); // never paid
    await refund(a.orderId);
    expect((await call("GET", "/v1/orders", { token: a.token })).json).toEqual({
      orders: [{ orderId: a.orderId, credits: 100, amount: 3900, paidAt: "2026-12-12T03:00:00.000Z", productId: "c100", refunded: 3900 }],
    });
    expect((await call("GET", "/v1/orders", { token: b.token })).json).toEqual({ orders: [] });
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

  it("refunding a pass ends it; a refusal from PayApp brings it back", async () => {
    const a = await passHolder();
    expect((await refund(a.orderId)).json).toEqual({ credits: 0, amount: 6900 });
    expect((await a.state()).passUntil).toBeNull();

    const b = await passHolder();
    const until = (await b.state()).passUntil;
    expect(until).not.toBeNull();
    respond = () => reply({ state: "0", errno: "80010", errorMessage: "취소가 가능한 상태가 아닙니다" });
    expect((await refund(b.orderId)).json.error).toBe("cancelFailed");
    expect((await b.state()).passUntil).toBe(until);
  });

  it("a partial cancel at PayApp ends a pass", async () => {
    const a = await passHolder();
    await notice(a.orderId, { ...partial, orig_price: "6900", price: "3450" });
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

describe("PayApp (ADR-0009)", () => {
  it("asks PayApp for the server's price and hands back its payment page, without storing the phone number", async () => {
    const a = await newMember();
    const o = await order(a.token);
    expect(o.status).toBe(201);
    expect(o.json).toMatchObject({ amount: 3900, credits: 100, payUrl: "https://payapp.kr/L/abc" });
    expect(calls[0].url).toBe("https://api.payapp.kr/oapi/v2");
    expect(calls[0].body).toMatchObject({ cmd: "payrequest", userid: "seller", price: "3900", recvphone: "01012345678", var1: o.json.orderId, smsuse: "n", checkretry: "y", feedbackurl: "https://api.example/v1/webhooks/payapp" });
    expect(JSON.stringify(calls[0].body)).not.toMatch(/lk-1|lv-1|rk-1/);
    expect(JSON.stringify(await env.DB.prepare("SELECT * FROM orders").all())).not.toContain("01012345678");
  });

  it("refuses a bad phone number, a missing login, and everything while the keys are not set", async () => {
    const a = await newMember();
    for (const phone of ["", "0212345678", "010123", undefined]) expect((await order(a.token, { phone })).json.error).toBe("badPhone");
    expect((await order(a.anonymous)).status).toBe(401);
    env.PAYAPP_REQUESTKEY = "";
    expect((await order(a.token)).json.error).toBe("providerOff");
    expect((await notice("dm_x")).status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("a refused payment request is an error, not a payment page", async () => {
    const a = await newMember();
    respond = () => reply({ state: "0", errorMessage: "권한 없음", errno: "70060" });
    expect(await order(a.token)).toMatchObject({ status: 502, json: { error: "paymentFailed" } });
  });

  it("only the notice pays the order, once; the result page sees it", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    const look = () => call("GET", `/v1/orders/${orderId}`, { token: a.token });
    expect((await look()).json).toMatchObject({ status: "created", entries: [] });
    // The browser coming back, or an abandoned request, proves nothing.
    expect((await notice(orderId, { pay_state: "8", hash: "", responsedate: "" })).text).toBe("SUCCESS");
    expect((await look()).json.status).toBe("created");
    for (let i = 0; i < 2; i++) expect(await notice(orderId)).toEqual({ status: 200, text: "SUCCESS" });
    const r = await look();
    expect(r.json.status).toBe("paid");
    expect(balance(r).paid).toBe(100);
    const b = await newMember();
    expect((await call("GET", `/v1/orders/${orderId}`, { token: b.token })).status).toBe(404);
  });

  it("forged or mismatched notices change nothing", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    const forgeries: Record<string, string>[] = [{ linkval: "x" }, { linkkey: "x" }, { userid: "x" }, { hash: "0".repeat(64) }, { hash: "" }, { responsedate: "20261212120501" }];
    for (const forged of forgeries) expect((await notice(orderId, forged)).status).toBe(403);
    const mismatches: Record<string, string>[] = [{ price: "1000" }, { mul_no: "2999" }, { price: "" }];
    for (const wrong of mismatches) expect((await notice(orderId, wrong)).status).toBe(409);
    expect((await call("GET", `/v1/orders/${orderId}`, { token: a.token })).json).toMatchObject({ status: "created", entries: [] });
    // Another payment of the same PayApp account is none of our business.
    expect((await notice("something-else")).text).toBe("SUCCESS");
  });

  it("an old unpaid Toss order cannot be paid or refunded", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    await env.DB.prepare("UPDATE orders SET provider = 'toss' WHERE order_id = ?").bind(orderId).run();
    await notice(orderId);
    expect((await refund(orderId)).status).toBe(404);
    expect(balance(await call("GET", "/v1/state", { token: a.token })).paid).toBe(0);
  });

  it("refunds an unused order in full through paycancel; its notice is not counted again", async () => {
    const a = await buyer();
    respond = () => reply({ state: "1", errorMessage: "" });
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
    const sent = calls.at(-1)!.body;
    expect(sent).toMatchObject({ cmd: "paycancel", mul_no: "2000", partcancel: "0", linkkey: "lk-1", requestdate: "20261212120000" });
    expect(sent.hash).toBe(await sha("seller20261212120000rk-1"));
    expect(sent.requestkey).toBeUndefined();
    expect((await notice(a.orderId, { pay_state: "9" })).text).toBe("SUCCESS");
    expect((await notice(a.orderId)).text).toBe("SUCCESS"); // a late copy of the payment's notice
    expect(await a.state()).toMatchObject({ paid: 0 });
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 3900 }]);
  });

  it("refunds the unused part; the partial notice, twice, is recognised as ours", async () => {
    const a = await buyer();
    await plays(a.token, 73); // 3 free, 70 paid
    respond = () => reply({ state: "1" });
    expect((await refund(a.orderId)).json).toEqual({ credits: 30, amount: 1170 });
    expect(calls.at(-1)!.body).toMatchObject({ partcancel: "1", cancelprice: "1170" });
    for (let i = 0; i < 2; i++) expect((await notice(a.orderId, { ...partial, price: "1170" })).text).toBe("SUCCESS");
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 1170 }]);
  });

  it("a refused refund gives the credits back", async () => {
    const a = await buyer();
    respond = () => reply({ state: "0", errno: "80010", errorMessage: "취소가 가능한 상태가 아닙니다" });
    expect((await refund(a.orderId)).json).toMatchObject({ error: "cancelFailed", code: "80010" });
    expect((await a.state()).paid).toBe(100);
  });

  it("no answer to a partial refund: never sent twice, settled by the notice or the operator", async () => {
    const lost = () => {
      throw new Error("connection lost");
    };
    const cancels = () => calls.filter((c) => c.body.cmd === "paycancel").length;
    const resolve = (orderId: string, canceled: boolean) => call("POST", "/v1/admin/resolve-refund", { admin: true, body: { orderId, canceled } });

    const a = await buyer();
    await plays(a.token, 73);
    respond = lost;
    expect((await refund(a.orderId)).json.error).toBe("refundCheck");
    expect((await a.state()).paid).toBe(0);
    expect((await refund(a.orderId)).json.error).toBe("refundCheck");
    expect(cancels()).toBe(1);
    // It had not gone through: the credits come back.
    expect((await resolve(a.orderId, false)).status).toBe(200);
    expect((await a.state()).paid).toBe(30);
    // This time it had, and PayApp says so.
    now = new Date(now.getTime() + 1000);
    expect((await refund(a.orderId)).json.error).toBe("refundCheck");
    await notice(a.orderId, { ...partial, price: "1170" });
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 1170 }]);
    expect((await resolve(a.orderId, false)).status).toBe(404);
    expect((await a.state()).paid).toBe(0);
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

  it("no answer to a full refund: asking again is safe, and a refusal then proves nothing", async () => {
    const a = await buyer();
    respond = () => new Response("oops", { status: 500 });
    expect((await refund(a.orderId)).json.error).toBe("refundCheck");
    respond = () => reply({ state: "0", errno: "80010", errorMessage: "이미 취소" });
    expect((await refund(a.orderId)).json.error).toBe("refundCheck");
    expect((await a.state()).paid).toBe(0);
    await notice(a.orderId, { pay_state: "64" });
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 3900 }]);
  });

  it("cancels made at PayApp take the credits back once, also in parts", async () => {
    const a = await buyer();
    for (let i = 0; i < 2; i++) await notice(a.orderId, { ...partial, price: "1000" });
    expect((await a.state()).paid).toBe(74);
    await notice(a.orderId, { ...partial, mul_no: "2002", price: "1000" });
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 2000 }]);
    for (let i = 0; i < 2; i++) await notice(a.orderId, { pay_state: "9" });
    expect((await a.state()).paid).toBe(0);
    expect((await call("GET", "/v1/orders", { token: a.token })).json.orders).toMatchObject([{ refunded: 3900 }]);
  });

  it("a cancel that overtakes its payment's notice leaves nothing to spend", async () => {
    const a = await newMember();
    const orderId = (await order(a.token)).json.orderId as string;
    await notice(orderId, { pay_state: "9" });
    await notice(orderId);
    expect(balance(await call("GET", "/v1/state", { token: a.token })).paid).toBe(0);
  });

  it("brings the browser back only to our own sites, from PayApp's POST too", async () => {
    const back = (site: string, method = "POST") => handle(new Request(`https://api.example/v1/payapp/return?site=${encodeURIComponent(site)}&orderId=dm_1`, { method }), env);
    for (const method of ["GET", "POST"]) {
      const res = await back(ORIGIN, method);
      expect([res.status, res.headers.get("Location")]).toEqual([303, `${ORIGIN}/store/success/?provider=payapp&orderId=dm_1`]);
    }
    expect((await back("https://evil.example")).status).toBe(400);
  });
});

describe("buying through Toss Payments", () => {
  const payment = (orderId: string, more: Record<string, unknown> = {}) => Response.json({ orderId, paymentKey: "pk_9", status: "DONE", totalAmount: 3900, balanceAmount: 3900, ...more });
  beforeEach(() => {
    env.TOSS_SECRET_KEY = "live_sk_dummy";
    respond = () => Response.json({ status: "DONE" });
  });
  async function order(token: string, productId = "c100") {
    const r = await call("POST", "/v1/orders", { token, body: { productId, provider: "toss" } });
    expect(r.status).toBe(201);
    return r.json as { orderId: string; amount: number; credits: number };
  }
  /** An account with one paid order of 100 credits. */
  async function buyer() {
    const a = await newMember();
    const o = await order(a.token);
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    return { ...a, orderId: o.orderId, state: async () => balance(await call("GET", "/v1/state", { token: a.token })) };
  }
  const refund = (orderId: string) => call("POST", "/v1/admin/refund", { admin: true, body: { orderId } });
  const webhook = (orderId: string) => call("POST", "/v1/webhooks/toss", { body: { eventType: "PAYMENT_STATUS_CHANGED", data: { orderId, status: "CANCELED" } } });

  it("prices come from the server, the confirmed amount must match, then credits are added once", async () => {
    const a = await newMember();
    expect((await call("POST", "/v1/orders", { token: a.token, body: { productId: "free-stuff" } })).status).toBe(400);
    const o = await order(a.token, "c270");
    expect(o).toMatchObject({ amount: 9900, credits: 270 });
    expect(o.orderId).toMatch(/^dm_[\w-]{6,61}$/);

    const tampered = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_1", amount: 100 } });
    expect(tampered.json.error).toBe("amountMismatch");
    expect(calls).toHaveLength(0);

    const ok = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_1", amount: 9900 } });
    expect(ok.status).toBe(200);
    expect(balance(ok).paid).toBe(270);
    expect(calls[0].url).toBe("https://api.tosspayments.com/v1/payments/confirm");
    expect(calls[0].body).toEqual({ paymentKey: "pk_1", orderId: o.orderId, amount: 9900 });
    expect(calls[0].headers.Authorization).toBe(`Basic ${btoa("live_sk_dummy:")}`);
    expect(calls[0].headers["Idempotency-Key"]).toBe(`confirm-${o.orderId}`);

    // A reload of the success page confirms again: no second charge, no second credits.
    const again = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_1", amount: 9900 } });
    expect(balance(again).paid).toBe(270);
    expect(calls).toHaveLength(1);
  });

  it("a declined payment adds nothing", async () => {
    const a = await newMember();
    const o = await order(a.token);
    respond = () => Response.json({ code: "REJECT_CARD_COMPANY", message: "카드 승인 거절" }, { status: 400 });
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk", amount: 3900 } });
    expect(r.status).toBe(402);
    expect(r.json.code).toBe("REJECT_CARD_COMPANY");
    expect(balance(await call("GET", "/v1/state", { token: a.token })).total).toBe(0);
  });

  it("refund: unspent bought credits back pro rata through Toss cancel, once", async () => {
    const a = await newMember();
    const o = await order(a.token);
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } });
    await plays(a.token, 103); // 3 free rounds, then 30 free + 70 paid credits
    expect((await call("POST", "/v1/admin/refund", { body: { orderId: o.orderId } })).status).toBe(401);
    const r = await call("POST", "/v1/admin/refund", { admin: true, body: { orderId: o.orderId, reason: "test" } });
    expect(r.json).toEqual({ credits: 30, amount: 1170 });
    expect(calls.at(-1)!.url).toBe("https://api.tosspayments.com/v1/payments/pk_9/cancel");
    expect(calls.at(-1)!.body).toEqual({ cancelReason: "test", cancelAmount: 1170, refundableAmount: 3900 });
    const s = balance(await call("GET", "/v1/state", { token: a.token }));
    expect(s).toMatchObject({ free: 0, paid: 0 });
    expect((await call("POST", "/v1/admin/refund", { admin: true, body: { orderId: o.orderId } })).status).toBe(404);
  });

  it("a refused refund gives the credits back; the next try is a new request", async () => {
    const a = await buyer();
    respond = (url) => (url.includes("/cancel") ? Response.json({ code: "NOT_CANCELABLE_PAYMENT", message: "취소 불가" }, { status: 403 }) : payment(a.orderId));
    const r = await refund(a.orderId);
    expect([r.status, r.json.error, r.json.code]).toEqual([502, "cancelFailed", "NOT_CANCELABLE_PAYMENT"]);
    expect((await a.state()).paid).toBe(100);
    const first = calls.find((c) => c.url.includes("/cancel"))!.headers["Idempotency-Key"];
    now = new Date(now.getTime() + 1000);
    respond = () => Response.json({ status: "CANCELED" });
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
    expect(calls.at(-1)!.headers["Idempotency-Key"]).not.toBe(first);
    expect((await a.state()).paid).toBe(0);
  });

  it("no answer from Toss: the credits stay held and asking again repeats the same request", async () => {
    const a = await buyer();
    respond = () => {
      throw new Error("connection lost");
    };
    expect((await refund(a.orderId)).json.error).toBe("refundPending");
    expect((await a.state()).paid).toBe(0);
    const key = calls.at(-1)!.headers["Idempotency-Key"];
    now = new Date(now.getTime() + 60_000);
    respond = () => Response.json({ status: "CANCELED" });
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
    expect(calls.at(-1)!.headers["Idempotency-Key"]).toBe(key);
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("webhook: money canceled at Toss takes the credits back once, in step with partial cancels", async () => {
    const a = await buyer();
    respond = () => payment(a.orderId, { status: "PARTIAL_CANCELED", balanceAmount: 2900 });
    expect((await webhook(a.orderId)).status).toBe(200);
    await webhook(a.orderId); // Toss may send it again
    expect((await a.state()).paid).toBe(74); // 1,000 of 3,900 won = 26 credits
    respond = () => payment(a.orderId, { status: "CANCELED", balanceAmount: 0 });
    await webhook(a.orderId);
    expect((await a.state()).paid).toBe(0);
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("an approved but unpaid virtual account adds nothing until the deposit", async () => {
    const a = await newMember();
    const o = await order(a.token);
    const paid = async () => balance(await call("GET", "/v1/state", { token: a.token })).paid;
    respond = () => payment(o.orderId, { status: "WAITING_FOR_DEPOSIT" });
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    expect([r.status, r.json.code, await paid()]).toEqual([402, "WAITING_FOR_DEPOSIT", 0]);
    respond = () => payment(o.orderId);
    await webhook(o.orderId);
    expect(await paid()).toBe(100);
  });

  it("a retry refused after a lost success never gives the credits back", async () => {
    const a = await buyer();
    respond = () => {
      throw new Error("connection lost");
    };
    await refund(a.orderId); // Toss did cancel it
    const denied = () => Response.json({ code: "UNAUTHORIZED_KEY", message: "" }, { status: 401 });
    respond = denied;
    expect((await refund(a.orderId)).json.error).toBe("refundPending");
    expect((await a.state()).paid).toBe(0);
    expect((await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: a.id } })).json.error).toBe("hasPaidCredits");
    respond = (url) => (url.includes("/cancel") ? denied() : payment(a.orderId, { status: "CANCELED", balanceAmount: 0 }));
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
    expect((await a.state()).paid).toBe(0);
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("a full cancel at Toss during our partial refund takes back everything", async () => {
    const a = await buyer();
    await plays(a.token, 13); // 10 paid credits spent
    respond = (url) => (url.includes("/cancel") ? Response.json({ code: "ALREADY_CANCELED_PAYMENT" }, { status: 400 }) : payment(a.orderId, { status: "CANCELED", balanceAmount: 0 }));
    await refund(a.orderId);
    expect((await a.state()).paid).toBe(0);
  });

  it("two partial cancels at once: the one that lost the number asks Toss to resend", async () => {
    const a = await buyer();
    const balances = [2900, 1900];
    respond = () => payment(a.orderId, { status: "PARTIAL_CANCELED", balanceAmount: balances.shift() ?? 1900 });
    const statuses = (await Promise.all([webhook(a.orderId), webhook(a.orderId)])).map((r) => r.status);
    if (statuses.includes(502)) await webhook(a.orderId);
    expect((await a.state()).paid).toBe(100 - 52); // 2,000 of 3,900 won: 26 + 26 or 52
  });

  it("never offers more than Toss still holds for the order", async () => {
    const a = await buyer();
    await plays(a.token, 33); // 30 paid credits spent
    respond = () => payment(a.orderId, { status: "PARTIAL_CANCELED", balanceAmount: 900 });
    await webhook(a.orderId);
    const o = await order(a.token);
    respond = () => payment(o.orderId, { paymentKey: "pk_b" });
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_b", amount: 3900 } });
    const r = await refund(a.orderId);
    expect(r.json).toEqual({ credits: 24, amount: 900 });
    expect(calls.at(-1)!.body).toMatchObject({ cancelAmount: 900, refundableAmount: 900 });
  });

  it("webhook: our own refund is not taken back twice", async () => {
    const a = await buyer();
    expect((await refund(a.orderId)).status).toBe(200);
    respond = () => payment(a.orderId, { status: "CANCELED", balanceAmount: 0 });
    await webhook(a.orderId);
    expect(await a.state()).toMatchObject({ free: 0, paid: 0 });
  });

  it("webhook: canceling spent credits never leaves a negative balance", async () => {
    const a = await buyer();
    await plays(a.token, 13);
    respond = () => payment(a.orderId, { status: "CANCELED", balanceAmount: 0 });
    await webhook(a.orderId);
    expect(await a.state()).toMatchObject({ paid: 0, total: 0 });
  });

  it("webhook: a forged or mismatched event changes nothing; a failed lookup asks Toss to resend", async () => {
    const a = await newMember();
    const o = await order(a.token);
    const paid = async () => balance(await call("GET", "/v1/state", { token: a.token })).paid;
    respond = () => Response.json({ code: "NOT_FOUND_PAYMENT" }, { status: 404 });
    expect((await webhook(o.orderId)).status).toBe(502);
    respond = () => payment(o.orderId, { totalAmount: 100, balanceAmount: 100 });
    await webhook(o.orderId);
    respond = () => payment(o.orderId, { status: "IN_PROGRESS" });
    await webhook(o.orderId);
    expect(await paid()).toBe(0);
    const before = calls.length;
    expect((await webhook("dm_unknown")).status).toBe(200);
    expect(calls).toHaveLength(before);
    // The real one: approved at Toss, but our answer was lost.
    respond = () => payment(o.orderId);
    await webhook(o.orderId);
    await webhook(o.orderId);
    expect(await paid()).toBe(100);
  });

  it("a confirm whose first answer was lost still adds the credits, once", async () => {
    const a = await newMember();
    const o = await order(a.token);
    respond = (url) => (url.endsWith("/confirm") ? Response.json({ code: "ALREADY_PROCESSED_PAYMENT" }, { status: 400 }) : payment(o.orderId));
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    expect([r.status, balance(r).paid]).toEqual([200, 100]);
  });

  it("a test key counts only where it is allowed, and without a key nothing is sold or refunded", async () => {
    const a = await buyer();
    const toss = (token: string) => call("POST", "/v1/orders", { token, body: { productId: "c100", provider: "toss" } });
    env.TOSS_SECRET_KEY = "test_sk_dummy";
    expect((await toss(a.token)).json.error).toBe("providerOff");
    env.TOSS_ALLOW_TEST = "1";
    expect((await toss(a.token)).status).toBe(201);
    env.TOSS_SECRET_KEY = undefined;
    expect((await toss(a.token)).status).toBe(503);
    expect((await refund(a.orderId)).json.error).toBe("providerOff");
    expect((await a.state()).paid).toBe(100);
    expect((await webhook(a.orderId)).status).toBe(502);
  });

  it("no answer to the confirm or the lookup is not a failure; asking again adds the credits once", async () => {
    const a = await newMember();
    const o = await order(a.token);
    const confirm = () => call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    respond = () => {
      throw new Error("connection lost");
    };
    expect(await confirm()).toMatchObject({ status: 502, json: { error: "waiting" } });
    respond = () => payment(o.orderId);
    expect(balance(await confirm()).paid).toBe(100);
    expect(balance(await confirm()).paid).toBe(100);
  });

  it("coming back in another browser pays the order for the one who ordered, and shows nothing of the account", async () => {
    const a = await newMember();
    const b = await newAccount();
    const o = await order(a.token);
    const r = await call("POST", "/v1/payments/confirm", { token: b.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    expect(r).toMatchObject({ status: 200, json: { elsewhere: true } });
    expect(Object.keys(r.json)).toEqual(["elsewhere"]);
    expect(balance(await call("GET", "/v1/state", { token: a.token })).paid).toBe(100);
    expect(balance(await call("GET", "/v1/state", { token: b.token })).paid).toBe(0);
  });

  it("the operator can bring an order in line with Toss; PayApp orders have no lookup", async () => {
    const a = await newMember();
    const o = await order(a.token);
    const sync = (orderId: string) => call("POST", "/v1/admin/sync", { admin: true, body: { orderId } });
    respond = () => payment(o.orderId);
    expect((await sync(o.orderId)).status).toBe(200);
    expect(balance(await call("GET", "/v1/state", { token: a.token })).paid).toBe(100);
  });
});

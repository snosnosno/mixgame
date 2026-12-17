import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { replay, type Entry } from "../../src/credits/ledger";
import { koreaToday } from "../../src/credits/ledger";
import { handle, type Env } from "./index";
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
let tossCalls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
let tossReply: (url: string) => Response = () => Response.json({ status: "DONE" });

/** What Toss answers when asked about an order's payment. */
const payment = (orderId: string, more: Record<string, unknown> = {}) => Response.json({ orderId, paymentKey: "pk_9", status: "DONE", totalAmount: 3900, balanceAmount: 3900, ...more });

const fetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  tossCalls.push({ url, body: JSON.parse(String(init?.body ?? "{}")), headers: init?.headers as Record<string, string> });
  return tossReply(url);
};

async function call(method: string, path: string, opts: { token?: string; body?: unknown; admin?: boolean; supabase?: string } = {}) {
  const headers: Record<string, string> = { Origin: ORIGIN, "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.supabase) headers["X-Supabase-Token"] = opts.supabase;
  if (opts.admin) headers.Authorization = `Bearer ${env.ADMIN_TOKEN}`;
  const res = await handle(new Request(`https://api.example${path}`, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined }), env, { now: () => now, fetcher, jwks: async () => [publicJwk] });
  return { status: res.status, headers: res.headers, json: (await res.json().catch(() => null)) as Record<string, unknown> };
}

async function newAccount() {
  const r = await call("POST", "/v1/accounts");
  expect(r.status).toBe(201);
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
  return { id: a.id, token, sub, anonymous: a.token };
}

const balance = (r: { json: Record<string, unknown> }) => replay(r.json.entries as Entry[]);
const play = (token: string, id: string) => call("POST", "/v1/spend", { token, body: { sink: "play", target: id } });
/** `n` rounds one after another; the first three of the day are free. */
async function plays(token: string, n: number, prefix = "round") {
  for (let i = 0; i < n; i++) expect((await play(token, `${prefix}${String(i).padStart(4, "0")}`)).status).toBe(200);
}

beforeEach(() => {
  env = { DB: sqliteD1(), TOSS_SECRET_KEY: "test_sk_dummy", ADMIN_TOKEN: "admin-secret-token", ALLOWED_ORIGINS: ORIGIN, SUPABASE_URL: SUPABASE };
  now = new Date("2026-12-12T03:00:00Z");
  tossCalls = [];
  tossReply = () => Response.json({ status: "DONE" });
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

describe("earning and spending", () => {
  it("applies the shared rules with Korea's date", async () => {
    const a = await newAccount();
    expect(balance(await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } })).free).toBe(30);
    expect((await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } })).status).toBe(409);
    // 2026-12-12 15:30 UTC is already the 13th in Korea.
    now = new Date("2026-12-12T15:30:00Z");
    expect(koreaToday(now)).toBe("2026-12-13");
    expect((await call("POST", "/v1/earn", { token: a.token, body: { source: "daily", key: "2026-12-10" } })).json.error).toBe("badKey");
    expect((await call("POST", "/v1/earn", { token: a.token, body: { source: "daily", key: "2026-12-13" } })).status).toBe(200);
  });
  it("ad rewards follow the server's clock: a second one within 30 s is refused", async () => {
    const a = await newAccount();
    expect((await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } })).status).toBe(200);
    const again = await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } });
    expect([again.status, again.json.error]).toEqual([409, "tooSoon"]);
    now = new Date(now.getTime() + 30_000);
    expect(balance(await call("POST", "/v1/earn", { token: a.token, body: { source: "ad" } })).free).toBe(4);
  });

  it("plays: three free, then credits; the same play twice is charged once", async () => {
    const a = await newAccount();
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
    const { BADGE_IDS } = await import("../../src/credits/catalog");
    await Promise.all(BADGE_IDS.map((key) => call("POST", "/v1/earn", { token: a.token, body: { source: "badge", key } })));
    expect(balance(await call("GET", "/v1/state", { token: a.token })).free).toBe(25); // 5 badges
  });
});

describe("buying credits", () => {
  async function order(token: string, productId = "c100") {
    const r = await call("POST", "/v1/orders", { token, body: { productId } });
    expect(r.status).toBe(201);
    return r.json as { orderId: string; amount: number; credits: number };
  }

  it("prices come from the server, the confirmed amount must match, then credits are added once", async () => {
    const a = await newMember();
    expect((await call("POST", "/v1/orders", { token: a.token, body: { productId: "free-stuff" } })).status).toBe(400);
    const o = await order(a.token, "c270");
    expect(o).toMatchObject({ amount: 9900, credits: 270 });
    expect(o.orderId).toMatch(/^dm_[\w-]{6,61}$/);

    const tampered = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_1", amount: 100 } });
    expect(tampered.json.error).toBe("amountMismatch");
    expect(tossCalls).toHaveLength(0);

    const ok = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_1", amount: 9900 } });
    expect(ok.status).toBe(200);
    expect(balance(ok).paid).toBe(270);
    expect(tossCalls[0].url).toBe("https://api.tosspayments.com/v1/payments/confirm");
    expect(tossCalls[0].body).toEqual({ paymentKey: "pk_1", orderId: o.orderId, amount: 9900 });
    expect(tossCalls[0].headers.Authorization).toBe(`Basic ${btoa("test_sk_dummy:")}`);
    expect(tossCalls[0].headers["Idempotency-Key"]).toBe(`confirm-${o.orderId}`);

    // A reload of the success page confirms again: no second charge, no second credits.
    const again = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_1", amount: 9900 } });
    expect(balance(again).paid).toBe(270);
    expect(tossCalls).toHaveLength(1);
  });

  it("another account cannot confirm the order; a declined payment adds nothing", async () => {
    const a = await newMember();
    const b = await newMember();
    const o = await order(a.token);
    expect((await call("POST", "/v1/payments/confirm", { token: b.token, body: { orderId: o.orderId, paymentKey: "pk", amount: 3900 } })).status).toBe(404);
    tossReply = () => Response.json({ code: "REJECT_CARD_COMPANY", message: "카드 승인 거절" }, { status: 400 });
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
    expect(tossCalls.at(-1)!.url).toBe("https://api.tosspayments.com/v1/payments/pk_9/cancel");
    expect(tossCalls.at(-1)!.body).toEqual({ cancelReason: "test", cancelAmount: 1170, refundableAmount: 3900 });
    const s = balance(await call("GET", "/v1/state", { token: a.token }));
    expect(s).toMatchObject({ free: 0, paid: 0 });
    expect((await call("POST", "/v1/admin/refund", { admin: true, body: { orderId: o.orderId } })).status).toBe(404);
  });

  /** An account with one paid order of 100 credits. */
  async function buyer() {
    const a = await newMember();
    const o = await order(a.token);
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    return { ...a, orderId: o.orderId, state: async () => balance(await call("GET", "/v1/state", { token: a.token })) };
  }
  const refund = (orderId: string) => call("POST", "/v1/admin/refund", { admin: true, body: { orderId } });
  const webhook = (orderId: string) => call("POST", "/v1/webhooks/toss", { body: { eventType: "PAYMENT_STATUS_CHANGED", data: { orderId, status: "CANCELED" } } });

  it("a refused refund gives the credits back; the next try is a new request", async () => {
    const a = await buyer();
    tossReply = (url) => (url.includes("/cancel") ? Response.json({ code: "NOT_CANCELABLE_PAYMENT", message: "취소 불가" }, { status: 403 }) : payment(a.orderId));
    const r = await refund(a.orderId);
    expect([r.status, r.json.error, r.json.code]).toEqual([502, "cancelFailed", "NOT_CANCELABLE_PAYMENT"]);
    expect((await a.state()).paid).toBe(100);
    const first = tossCalls.find((c) => c.url.includes("/cancel"))!.headers["Idempotency-Key"];
    now = new Date(now.getTime() + 1000);
    tossReply = () => Response.json({ status: "CANCELED" });
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
    expect(tossCalls.at(-1)!.headers["Idempotency-Key"]).not.toBe(first);
    expect((await a.state()).paid).toBe(0);
  });

  it("no answer from Toss: the credits stay held and asking again repeats the same request", async () => {
    const a = await buyer();
    tossReply = () => {
      throw new Error("connection lost");
    };
    expect((await refund(a.orderId)).json.error).toBe("refundPending");
    expect((await a.state()).paid).toBe(0);
    const key = tossCalls.at(-1)!.headers["Idempotency-Key"];
    now = new Date(now.getTime() + 60_000);
    tossReply = () => Response.json({ status: "CANCELED" });
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
    expect(tossCalls.at(-1)!.headers["Idempotency-Key"]).toBe(key);
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("webhook: money canceled at Toss takes the credits back once, in step with partial cancels", async () => {
    const a = await buyer();
    tossReply = () => payment(a.orderId, { status: "PARTIAL_CANCELED", balanceAmount: 2900 });
    expect((await webhook(a.orderId)).status).toBe(200);
    await webhook(a.orderId); // Toss may send it again
    expect((await a.state()).paid).toBe(74); // 1,000 of 3,900 won = 26 credits
    tossReply = () => payment(a.orderId, { status: "CANCELED", balanceAmount: 0 });
    await webhook(a.orderId);
    expect((await a.state()).paid).toBe(0);
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("an approved but unpaid virtual account adds nothing until the deposit", async () => {
    const a = await newMember();
    const o = await order(a.token);
    const paid = async () => balance(await call("GET", "/v1/state", { token: a.token })).paid;
    tossReply = () => payment(o.orderId, { status: "WAITING_FOR_DEPOSIT" });
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    expect([r.status, r.json.code, await paid()]).toEqual([402, "WAITING_FOR_DEPOSIT", 0]);
    tossReply = () => payment(o.orderId);
    await webhook(o.orderId);
    expect(await paid()).toBe(100);
  });

  it("a retry refused after a lost success never gives the credits back", async () => {
    const a = await buyer();
    tossReply = () => {
      throw new Error("connection lost");
    };
    await refund(a.orderId); // Toss did cancel it
    const denied = () => Response.json({ code: "UNAUTHORIZED_KEY", message: "" }, { status: 401 });
    tossReply = denied;
    expect((await refund(a.orderId)).json.error).toBe("refundPending");
    expect((await a.state()).paid).toBe(0);
    expect((await call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId: a.id } })).json.error).toBe("hasPaidCredits");
    tossReply = (url) => (url.includes("/cancel") ? denied() : payment(a.orderId, { status: "CANCELED", balanceAmount: 0 }));
    expect((await refund(a.orderId)).json).toEqual({ credits: 100, amount: 3900 });
    expect((await a.state()).paid).toBe(0);
    expect((await refund(a.orderId)).status).toBe(404);
  });

  it("a full cancel at Toss during our partial refund takes back everything", async () => {
    const a = await buyer();
    await plays(a.token, 13); // 10 paid credits spent
    tossReply = (url) => (url.includes("/cancel") ? Response.json({ code: "ALREADY_CANCELED_PAYMENT" }, { status: 400 }) : payment(a.orderId, { status: "CANCELED", balanceAmount: 0 }));
    await refund(a.orderId);
    expect((await a.state()).paid).toBe(0);
  });

  it("two partial cancels at once: the one that lost the number asks Toss to resend", async () => {
    const a = await buyer();
    const balances = [2900, 1900];
    tossReply = () => payment(a.orderId, { status: "PARTIAL_CANCELED", balanceAmount: balances.shift() ?? 1900 });
    const statuses = (await Promise.all([webhook(a.orderId), webhook(a.orderId)])).map((r) => r.status);
    if (statuses.includes(502)) await webhook(a.orderId);
    expect((await a.state()).paid).toBe(100 - 52); // 2,000 of 3,900 won: 26 + 26 or 52
  });

  it("never offers more than Toss still holds for the order", async () => {
    const a = await buyer();
    await plays(a.token, 33); // 30 paid credits spent
    tossReply = () => payment(a.orderId, { status: "PARTIAL_CANCELED", balanceAmount: 900 });
    await webhook(a.orderId);
    const o = await order(a.token);
    tossReply = () => payment(o.orderId, { paymentKey: "pk_b" });
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_b", amount: 3900 } });
    const r = await refund(a.orderId);
    expect(r.json).toEqual({ credits: 24, amount: 900 });
    expect(tossCalls.at(-1)!.body).toMatchObject({ cancelAmount: 900, refundableAmount: 900 });
  });

  it("webhook: our own refund is not taken back twice", async () => {
    const a = await buyer();
    expect((await refund(a.orderId)).status).toBe(200);
    tossReply = () => payment(a.orderId, { status: "CANCELED", balanceAmount: 0 });
    await webhook(a.orderId);
    expect(await a.state()).toMatchObject({ free: 0, paid: 0 });
  });

  it("webhook: canceling spent credits never leaves a negative balance", async () => {
    const a = await buyer();
    await plays(a.token, 13);
    tossReply = () => payment(a.orderId, { status: "CANCELED", balanceAmount: 0 });
    await webhook(a.orderId);
    expect(await a.state()).toMatchObject({ paid: 0, total: 0 });
  });

  it("webhook: a forged or mismatched event changes nothing; a failed lookup asks Toss to resend", async () => {
    const a = await newMember();
    const o = await order(a.token);
    const paid = async () => balance(await call("GET", "/v1/state", { token: a.token })).paid;
    tossReply = () => Response.json({ code: "NOT_FOUND_PAYMENT" }, { status: 404 });
    expect((await webhook(o.orderId)).status).toBe(502);
    tossReply = () => payment(o.orderId, { totalAmount: 100, balanceAmount: 100 });
    await webhook(o.orderId);
    tossReply = () => payment(o.orderId, { status: "IN_PROGRESS" });
    await webhook(o.orderId);
    expect(await paid()).toBe(0);
    const before = tossCalls.length;
    expect((await webhook("dm_unknown")).status).toBe(200);
    expect(tossCalls).toHaveLength(before);
    // The real one: approved at Toss, but our answer was lost.
    tossReply = () => payment(o.orderId);
    await webhook(o.orderId);
    await webhook(o.orderId);
    expect(await paid()).toBe(100);
  });

  it("a confirm whose first answer was lost still adds the credits, once", async () => {
    const a = await newMember();
    const o = await order(a.token);
    tossReply = (url) => (url.endsWith("/confirm") ? Response.json({ code: "ALREADY_PROCESSED_PAYMENT" }, { status: 400 }) : payment(o.orderId));
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    expect([r.status, balance(r).paid]).toEqual([200, 100]);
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
    await plays(a.token, 13); // 3 free rounds, then 2 free + 8 paid credits
    const found = (await admin("account", { q: a.orderId })).json as { account: { id: string }; orders: { refundable: unknown }[] };
    expect(found.account.id).toBe(a.id);
    expect(found.orders[0].refundable).toEqual({ credits: 92, amount: 3588 });
    expect((await admin("account", { q: "nobody" })).status).toBe(404);
    const stats = (await admin("stats")).json;
    expect(stats).toMatchObject({ unspentPaid: 92, days: [{ day: "2026-12-13", orders: 1, sales: 3900, refunds: 0, earned: 2, spent: 10, plays: 13, ads: 1, accounts: 1 }] });

    expect((await admin("delete-account", { accountId: a.id })).json.error).toBe("hasPaidCredits");
    await refund(a.orderId);
    expect((await admin("stats")).json).toMatchObject({ unspentPaid: 0, days: [{ refunds: 3588 }] });
    expect((await admin("delete-account", { accountId: a.id })).json).toEqual({ ok: true });
    expect((await call("GET", "/v1/state", { token: a.token })).status).toBe(401);
    const gone = (await admin("account", { q: a.id })).json;
    expect(gone).toMatchObject({ account: { deleted: true }, entries: [], orders: [{ orderId: a.orderId }] });
    expect((await admin("grant", { accountId: a.id, credits: 1, ref: "x" })).status).toBe(400);
  });

  it("no-ads and pass orders add their entry, not credits; no-ads cannot be bought twice", async () => {
    const a = await newMember();
    const n = await order(a.token, "noads");
    expect(n).toMatchObject({ amount: 4900, credits: 0 });
    tossReply = () => payment(n.orderId, { totalAmount: 4900, balanceAmount: 4900 });
    const ok = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: n.orderId, paymentKey: "pk_9", amount: 4900 } });
    expect(balance(ok)).toMatchObject({ noAds: true, total: 0 });
    const twice = await call("POST", "/v1/orders", { token: a.token, body: { productId: "noads" } });
    expect([twice.status, twice.json.error]).toEqual([409, "already"]);
    const p = await order(a.token, "pass30");
    tossReply = () => payment(p.orderId, { totalAmount: 6900, balanceAmount: 6900 });
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: p.orderId, paymentKey: "pk_p", amount: 6900 } });
    expect(balance(r)).toMatchObject({ total: 0, passUntil: new Date(now.getTime() + 30 * 86_400_000).toISOString() });
  });

  it("a second no-ads order made in advance is refused before Toss confirms it", async () => {
    const a = await newMember();
    const first = await order(a.token, "noads");
    const second = await order(a.token, "noads");
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: first.orderId, paymentKey: "pk_1", amount: 4900 } });
    const before = tossCalls.length;
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: second.orderId, paymentKey: "pk_2", amount: 4900 } });
    expect([r.status, r.json.error]).toEqual([409, "already"]);
    expect(tossCalls).toHaveLength(before);
    const entries = (await call("GET", "/v1/state", { token: a.token })).json.entries as Entry[];
    expect(entries.filter((e) => e.reason === "noAds")).toHaveLength(1);
  });

  it("an account with a running pass or a refundable no-ads cannot be deleted", async () => {
    const del = (accountId: string) => call("POST", "/v1/admin/delete-account", { admin: true, body: { accountId } });
    const a = await passHolder();
    expect((await del(a.id)).json.error).toBe("hasPurchase");
    now = new Date(now.getTime() + 31 * 86_400_000); // the pass has ended
    expect((await del(a.id)).json).toEqual({ ok: true });

    const b = await newMember();
    const n = await order(b.token, "noads");
    await call("POST", "/v1/payments/confirm", { token: b.token, body: { orderId: n.orderId, paymentKey: "pk_n", amount: 4900 } });
    expect((await del(b.id)).json.error).toBe("hasPurchase");
    now = new Date(now.getTime() + 8 * 86_400_000); // past the 7 refund days
    expect((await del(b.id)).json).toEqual({ ok: true });
  });

  /** An account with one paid 30-day pass. */
  async function passHolder() {
    const a = await newMember();
    const o = await order(a.token, "pass30");
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 6900 } });
    const state = async () => balance(await call("GET", "/v1/state", { token: a.token }));
    expect((await state()).passUntil).not.toBeNull();
    return { ...a, orderId: o.orderId, state };
  }

  it("refunding a pass ends it; a refusal from Toss brings it back", async () => {
    const a = await passHolder();
    expect((await refund(a.orderId)).json).toEqual({ credits: 0, amount: 6900 });
    expect(tossCalls.at(-1)!.body).toMatchObject({ cancelAmount: 6900 });
    expect((await a.state()).passUntil).toBeNull();

    const b = await passHolder();
    const until = (await b.state()).passUntil;
    tossReply = (url) => (url.includes("/cancel") ? Response.json({ code: "NOT_CANCELABLE_PAYMENT", message: "취소 불가" }, { status: 403 }) : payment(b.orderId, { totalAmount: 6900, balanceAmount: 6900 }));
    expect((await refund(b.orderId)).json.error).toBe("cancelFailed");
    expect((await b.state()).passUntil).toBe(until);
  });

  it("a partial cancel at Toss ends a pass", async () => {
    const a = await passHolder();
    tossReply = () => payment(a.orderId, { status: "PARTIAL_CANCELED", totalAmount: 6900, balanceAmount: 3450 });
    expect((await webhook(a.orderId)).status).toBe(200);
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
    await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } });
    const before = balance(await call("GET", "/v1/state", { token: a.token })).total;
    const jwt = await supabaseToken("u-new");
    expect((await call("POST", "/v1/auth/link", { token: a.token, supabase: jwt })).json).toEqual({ accountId: a.id, linked: "new" });
    const state = await call("GET", "/v1/state", { token: jwt });
    expect(state.json.member).toEqual({ email: "u-new@example.com" });
    expect(balance(state).total).toBe(before);
    expect((await call("GET", "/v1/state", { token: a.token })).status).toBe(401);
  });

  it("logging in on another device uses the member's account and leaves that device's credits apart", async () => {
    const m = await newMember();
    const other = await newAccount();
    await call("POST", "/v1/earn", { token: other.token, body: { source: "welcome" } });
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
    expect((await call("POST", "/v1/orders", { token: a.token, body: { productId: "c100" } })).json).toEqual({ error: "loginRequired" });
    const m = await newMember();
    expect((await call("POST", "/v1/orders", { token: m.token, body: { productId: "c100" } })).status).toBe(201);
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

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { replay, type Entry } from "../../src/credits/ledger";
import { handle, koreaToday, type Env } from "./index";
import type { D1Like, D1Statement } from "./store";

// node:sqlite (Node 22) runs the real migration, so the SQL is tested too. Typed loosely: @types/node 20 has no types for it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = (await import("node:sqlite" as string)) as any;

/** D1's binding API over node:sqlite. */
function sqliteD1(): D1Like {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8"));
  const statement = (sql: string, params: unknown[] = []): D1Statement => ({
    bind: (...v) => statement(sql, v),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
  });
  return { prepare: (sql) => statement(sql) };
}

const ORIGIN = "https://app.example";
let env: Env;
let now = new Date("2026-12-12T03:00:00Z");
let tossCalls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
let tossReply: (url: string) => Response = () => Response.json({ status: "DONE" });

const fetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  tossCalls.push({ url, body: JSON.parse(String(init?.body ?? "{}")), headers: init?.headers as Record<string, string> });
  return tossReply(url);
};

async function call(method: string, path: string, opts: { token?: string; body?: unknown; admin?: boolean } = {}) {
  const headers: Record<string, string> = { Origin: ORIGIN, "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.admin) headers.Authorization = `Bearer ${env.ADMIN_TOKEN}`;
  const res = await handle(new Request(`https://api.example${path}`, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined }), env, { now: () => now, fetcher });
  return { status: res.status, headers: res.headers, json: (await res.json().catch(() => null)) as Record<string, unknown> };
}

async function newAccount() {
  const r = await call("POST", "/v1/accounts");
  expect(r.status).toBe(201);
  return { id: r.json.accountId as string, token: r.json.token as string };
}

const balance = (r: { json: Record<string, unknown> }) => replay(r.json.entries as Entry[]);

beforeEach(() => {
  env = { DB: sqliteD1(), TOSS_SECRET_KEY: "test_sk_dummy", ADMIN_TOKEN: "admin-secret-token", ALLOWED_ORIGINS: ORIGIN };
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
    expect(s.json).toEqual({ accountId: a.id, entries: [] });
  });
  it("answers CORS only for the allowed origin", async () => {
    const res = await handle(new Request("https://api.example/v1/health", { method: "OPTIONS", headers: { Origin: ORIGIN } }), env);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    const other = await handle(new Request("https://api.example/v1/health", { headers: { Origin: "https://evil.example" } }), env);
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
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

  it("cannot spend credits it does not have; a day pass with enough", async () => {
    const a = await newAccount();
    expect((await call("POST", "/v1/spend", { token: a.token, body: { sink: "unlock", target: "stud" } })).json.error).toBe("insufficient");
    await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } });
    const r = await call("POST", "/v1/spend", { token: a.token, body: { sink: "day", target: "stud" } });
    expect(balance(r)).toMatchObject({ total: 20, dayPasses: [{ pack: "stud", date: "2026-12-12" }] });
  });
});

describe("buying credits", () => {
  async function order(token: string, productId = "c100") {
    const r = await call("POST", "/v1/orders", { token, body: { productId } });
    expect(r.status).toBe(201);
    return r.json as { orderId: string; amount: number; credits: number };
  }

  it("prices come from the server, the confirmed amount must match, then credits are added once", async () => {
    const a = await newAccount();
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
    const a = await newAccount();
    const b = await newAccount();
    const o = await order(a.token);
    expect((await call("POST", "/v1/payments/confirm", { token: b.token, body: { orderId: o.orderId, paymentKey: "pk", amount: 3900 } })).status).toBe(404);
    tossReply = () => Response.json({ code: "REJECT_CARD_COMPANY", message: "카드 승인 거절" }, { status: 400 });
    const r = await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk", amount: 3900 } });
    expect(r.status).toBe(402);
    expect(r.json.code).toBe("REJECT_CARD_COMPANY");
    expect(balance(await call("GET", "/v1/state", { token: a.token })).total).toBe(0);
  });

  it("refund: unspent bought credits back pro rata through Toss cancel, once", async () => {
    const a = await newAccount();
    const o = await order(a.token);
    await call("POST", "/v1/payments/confirm", { token: a.token, body: { orderId: o.orderId, paymentKey: "pk_9", amount: 3900 } });
    await call("POST", "/v1/earn", { token: a.token, body: { source: "welcome" } });
    await call("POST", "/v1/spend", { token: a.token, body: { sink: "unlock", target: "omaha" } }); // 30 free + 70 paid
    expect((await call("POST", "/v1/admin/refund", { body: { orderId: o.orderId } })).status).toBe(401);
    const r = await call("POST", "/v1/admin/refund", { admin: true, body: { orderId: o.orderId, reason: "test" } });
    expect(r.json).toEqual({ credits: 30, amount: 1170 });
    expect(tossCalls.at(-1)!.url).toBe("https://api.tosspayments.com/v1/payments/pk_9/cancel");
    expect(tossCalls.at(-1)!.body).toEqual({ cancelReason: "test", cancelAmount: 1170 });
    const s = balance(await call("GET", "/v1/state", { token: a.token }));
    expect(s).toMatchObject({ paid: 0, unlocked: ["omaha"] });
    expect((await call("POST", "/v1/admin/refund", { admin: true, body: { orderId: o.orderId } })).status).toBe(404);
  });

  it("admin grants free credits once per reference", async () => {
    const a = await newAccount();
    expect((await call("POST", "/v1/admin/grant", { admin: true, body: { accountId: a.id, credits: 30, ref: "report-12" } })).json).toEqual({ added: true });
    expect((await call("POST", "/v1/admin/grant", { admin: true, body: { accountId: a.id, credits: 30, ref: "report-12" } })).json).toEqual({ added: false });
    expect((await call("POST", "/v1/admin/grant", { admin: true, body: { accountId: "nobody", credits: 30, ref: "x" } })).status).toBe(400);
    expect(balance(await call("GET", "/v1/state", { token: a.token })).free).toBe(30);
  });
});

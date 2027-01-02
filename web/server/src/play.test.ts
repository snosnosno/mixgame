import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { PRODUCTS, playSku } from "../../src/credits/catalog";
import { replay } from "../../src/credits/ledger";
import { handle, scheduled, type Env } from "./index";
import { claimPurchase, playAccess, syncVoided, type PlayContext } from "./play";
import { Store, type D1Like, type D1Statement } from "./store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as in index.test.ts
const { DatabaseSync } = (await import("node:sqlite" as string)) as any;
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
    batch: async (all) => {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const s of all) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

const PACKAGE = "site.dealermaster.app";
const keys = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", keys.privateKey)).toString("base64");
let keyFile = "";
let run = 0;

/** What Google holds, by purchase token. */
let google: Map<string, Record<string, unknown>>;
let voided: string[][];
let calls: string[];
let fail: (url: string) => number | null;
let assertion = "";

const bought = (productId: string, more: Record<string, unknown> = {}, offer: Record<string, unknown> = {}) => ({
  productLineItem: [{ productId, productOfferDetails: { quantity: 1, refundableQuantity: 1, ...offer } }],
  purchaseStateContext: { purchaseState: "PURCHASED" },
  orderId: "GPA.1234",
  ...more,
});

const fetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  calls.push(`${init?.method ?? "GET"} ${url.replace(/^.*\/purchases\//, "")}`);
  const status = fail(url);
  if (status === 0) throw new Error("connection lost");
  if (status) return Response.json({}, { status });
  if (url === "https://oauth2.googleapis.com/token") {
    assertion = new URLSearchParams(String(init?.body)).get("assertion")!;
    return Response.json({ access_token: "at", expires_in: 3600 });
  }
  expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer at");
  expect(url).toContain(`/applications/${PACKAGE}/purchases/`);
  if (url.includes("/voidedpurchases")) {
    const page = Number(new URL(url).searchParams.get("token") ?? 0);
    return Response.json({ voidedPurchases: voided[page].map((purchaseToken) => ({ purchaseToken })), ...(page + 1 < voided.length ? { tokenPagination: { nextPageToken: String(page + 1) } } : {}) });
  }
  if (url.endsWith(":consume")) return new Response("");
  const found = google.get(decodeURIComponent(url.split("/").at(-1)!));
  return found ? Response.json(found) : Response.json({}, { status: 404 });
};

let db: D1Like;
let c: PlayContext;
beforeEach(async () => {
  google = new Map();
  voided = [[]];
  calls = [];
  fail = () => null;
  // Another address each time: the access token is kept between calls.
  keyFile = JSON.stringify({ client_email: `play-${++run}@x.iam.gserviceaccount.com`, private_key: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n` });
  db = sqliteD1();
  c = { store: new Store(db), play: playAccess(PACKAGE, keyFile), at: "2027-01-02T03:00:00.000Z", fetcher };
  for (const id of ["a_1", "a_2"]) await c.store.createAccount(id, `hash-${id}`, c.at, []);
});
const state = async (id = "a_1") => replay(await c.store.entries(id));

describe("Google Play purchases", () => {
  it("a product's Play ID is one Google takes, and no two are the same", () => {
    const ids = PRODUCTS.map((p) => playSku(p.id));
    for (const id of ids) expect(id).toMatch(/^[a-z0-9][a-z0-9_.]*$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("signs in to Google with the service account's key", async () => {
    google.set("t", bought("c100"));
    await claimPurchase(c, "a_1", "t");
    const [head, body, signature] = assertion.split(".");
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", keys.publicKey, Buffer.from(signature, "base64url"), new TextEncoder().encode(`${head}.${body}`));
    expect(ok).toBe(true);
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toMatchObject({ scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token" });
  });

  it("gives the credits once however often it is handed over, and confirms it to Google", async () => {
    google.set("t", bought("c100"));
    const all = await Promise.all([claimPurchase(c, "a_1", "t"), claimPurchase(c, "a_1", "t")]);
    all.push(await claimPurchase(c, "a_1", "t"));
    for (const r of all) expect(r).toMatchObject({ order: { provider: "play", status: "paid", productId: "c100", amount: 3900, paymentKey: "GPA.1234" } });
    expect((await state()).paid).toBe(100);
    expect(calls).toContain("POST products/c100/tokens/t:consume");
  });

  it("what was bought is what Google says; another account gets nothing for the same purchase", async () => {
    google.set("t", bought("pass30"));
    expect(await claimPurchase(c, "a_1", "t")).toMatchObject({ order: { productId: "pass30" } });
    expect((await state()).passUntil).toBe("2027-02-01T03:00:00.000Z");
    expect(await claimPurchase(c, "a_2", "t")).toBe("elsewhere");
    expect((await state("a_2")).passUntil).toBeNull();
  });

  it("nothing for a purchase not paid, canceled, paid back, unknown, or not ours", async () => {
    google.set("pending", bought("c100", { purchaseStateContext: { purchaseState: "PENDING" } }));
    google.set("canceled", bought("c100", { purchaseStateContext: { purchaseState: "CANCELLED" } }));
    google.set("back", bought("c100", {}, { refundableQuantity: 0 }));
    google.set("other", bought("gems"));
    google.set("two", bought("c100", {}, { quantity: 2 }));
    expect(await claimPurchase(c, "a_1", "pending")).toBe("pending");
    for (const t of ["canceled", "back", "unknown"]) expect(await claimPurchase(c, "a_1", t)).toBe("unpaid");
    for (const t of ["other", "two"]) expect(await claimPurchase(c, "a_1", t)).toBe("mismatch");
    expect(await c.store.entries("a_1")).toEqual([]);
    expect(calls.some((x) => x.endsWith(":consume"))).toBe(false);
    expect((await c.store.alerts()).map((a) => a.kind)).toEqual(["payment"]);
  });

  it("no answer is not a failure; a refused key is told at once", async () => {
    google.set("t", bought("c100"));
    fail = (url) => (url.includes("productsv2") ? 0 : null);
    expect(await claimPurchase(c, "a_1", "t")).toBe("unanswered");
    fail = (url) => (url.includes("productsv2") ? 403 : null);
    expect(await claimPurchase(c, "a_1", "t")).toBe("unanswered");
    expect((await c.store.alerts()).map((a) => a.kind).sort()).toEqual(["payment", "play"]);
    // The credits are given even when the confirmation is lost: the app hands it over again.
    fail = (url) => (url.endsWith(":consume") ? 500 : null);
    expect(await claimPurchase(c, "a_1", "t")).toMatchObject({ order: { status: "paid" } });
    expect((await state()).paid).toBe(100);
  });

  it("a license tester's purchase works and counts as 0 won", async () => {
    google.set("t", bought("c100", { testPurchaseContext: { fopType: "TEST" } }, { refundableQuantity: 0 }));
    expect(await claimPurchase(c, "a_1", "t")).toMatchObject({ order: { amount: 0, credits: 100 } });
    voided = [["t"]];
    expect(await syncVoided(c)).toBe(1);
    expect((await state()).paid).toBe(0);
  });

  it("takes back what Google paid back, once, never below zero", async () => {
    google.set("t", bought("c100"));
    google.set("p", bought("pass30"));
    await claimPurchase(c, "a_1", "t");
    await claimPurchase(c, "a_1", "p");
    await c.store.addEntries("a_1", [{ reason: "play", ref: "2027-01-02#spent0000", kind: "paid", delta: -40, at: c.at }]);
    voided = [["someone-elses", "t"], ["p"]];
    expect(await syncVoided(c)).toBe(2);
    expect(await syncVoided(c)).toBe(0);
    expect(await state()).toMatchObject({ paid: 0, passUntil: null });
    const orders = await c.store.ordersOf("a_1");
    expect(orders.map((o) => o.status)).toEqual(["refunded", "refunded"]);
    // Handing the old purchase over again brings nothing back.
    await claimPurchase(c, "a_1", "t");
    expect((await state()).paid).toBe(0);
  });
});

describe("the server's side", () => {
  const env = (more: Partial<Env> = {}): Env => ({ DB: db, ADMIN_TOKEN: "0123456789abcdef", ALLOWED_ORIGINS: "https://app.example", ...more });
  const get = async (e: Env, path: string, init?: RequestInit) => {
    const r = await handle(new Request(`https://api.example${path}`, init), e, { fetcher, now: () => new Date(c.at) });
    return { status: r.status, json: (await r.json()) as Record<string, unknown> };
  };

  it("says it sells only with a usable key", async () => {
    expect((await get(env(), "/v1/play")).json).toEqual({ ready: false });
    expect((await get(env({ PLAY_PACKAGE: PACKAGE, PLAY_SERVICE_ACCOUNT: "not json" }), "/v1/play")).json).toEqual({ ready: false });
    expect((await get(env({ PLAY_PACKAGE: PACKAGE, PLAY_SERVICE_ACCOUNT: keyFile }), "/v1/play")).json).toEqual({ ready: true });
  });

  it("only a member can hand a purchase over", async () => {
    const r = await get(env({ PLAY_PACKAGE: PACKAGE, PLAY_SERVICE_ACCOUNT: keyFile }), "/v1/play/purchases", { method: "POST", body: JSON.stringify({ purchaseToken: "t" }) });
    expect(r.status).toBe(401);
  });

  it("the operator refunds it in the Play Console, and the page can look right away", async () => {
    google.set("t", bought("c100"));
    const claim = await claimPurchase(c, "a_1", "t");
    const { orderId } = (claim as { order: { orderId: string } }).order;
    const e = env({ PLAY_PACKAGE: PACKAGE, PLAY_SERVICE_ACCOUNT: keyFile });
    const op = (path: string, body: unknown) => get(e, path, { method: "POST", headers: { Authorization: "Bearer 0123456789abcdef" }, body: JSON.stringify(body) });
    expect((await op("/v1/admin/refund", { orderId })).json).toMatchObject({ error: "providerOff" });
    voided = [["t"]];
    expect((await op("/v1/admin/sync", { orderId })).json).toEqual({ result: "ok" });
    expect((await state()).paid).toBe(0);
  });

  it("the scheduled run takes refunds back, and reports when Google does not answer", async () => {
    const e = env({ PLAY_PACKAGE: PACKAGE, PLAY_SERVICE_ACCOUNT: keyFile, SUPABASE_URL: "https://s.supabase.co", SUPABASE_PUBLISHABLE_KEY: "k", BACKUPS: { put: async () => {} } });
    const ours: typeof fetch = async (i, init) => (String(i).includes("supabase") ? new Response("[]") : fetcher(i, init));
    google.set("t", bought("c100"));
    await claimPurchase(c, "a_1", "t");
    voided = [["t"]];
    await scheduled(e, { now: () => new Date(c.at), fetcher: ours });
    expect((await state()).paid).toBe(0);
    fail = (url) => (url.includes("voided") ? 500 : null);
    await expect(scheduled(e, { now: () => new Date(c.at), fetcher: ours })).rejects.toThrow("play voided purchases");
  });
});

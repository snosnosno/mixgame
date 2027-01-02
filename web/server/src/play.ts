/**
 * Purchases made in the Android app with Google Play's billing (plan/adr/0014-google-play-app.md). The app
 * hands over a purchase token; everything else is read from Google (Play Developer API v3), so the app
 * needs no trust. An order's number is made from its token, so the same purchase can only count once.
 */
import { PRODUCTS, playSku } from "../../src/credits/catalog";
import { raise } from "./alerts";
import { refundedWon, takeBack } from "./payments";
import type { Order, Store } from "./store";

const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** The Android app's package name and the service account that may read its orders. */
export interface PlayAccess {
  packageName: string;
  clientEmail: string;
  privateKey: string;
}

export interface PlayContext {
  store: Store;
  play: PlayAccess | null;
  at: string;
  fetcher: typeof fetch;
}

/** PLAY_SERVICE_ACCOUNT is the key file (JSON) Google Cloud gives for the service account. null: not set up, the app sells nothing. */
export function playAccess(packageName: string | undefined, keyFile: string | undefined): PlayAccess | null {
  if (!packageName || !keyFile?.trim()) return null;
  try {
    const k = JSON.parse(keyFile) as { client_email?: unknown; private_key?: unknown };
    return typeof k.client_email === "string" && typeof k.private_key === "string" ? { packageName, clientEmail: k.client_email, privateKey: k.private_key } : null;
  } catch {
    return null;
  }
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const utf8 = (s: string) => new TextEncoder().encode(s);

/** Google's access token, kept by this Worker instance until shortly before it ends. */
let cached: { email: string; token: string; until: number } | null = null;

async function accessToken(play: PlayAccess, at: string, fetcher: typeof fetch): Promise<string> {
  const now = Math.floor(Date.parse(at) / 1000);
  if (cached && cached.email === play.clientEmail && cached.until > now) return cached.token;
  const der = Uint8Array.from(atob(play.privateKey.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const text = `${b64url(utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })))}.${b64url(utf8(JSON.stringify({ iss: play.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })))}`;
  const signature = b64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, utf8(text))));
  const res = await fetcher(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${text}.${signature}` }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
  if (!res.ok || typeof json?.access_token !== "string") throw new Error(`google token: ${res.status}`);
  cached = { email: play.clientEmail, token: json.access_token, until: now + Math.max(0, (Number(json.expires_in) || 0) - 300) };
  return cached.token;
}

/** A Play Developer API call. Status 0: no answer. */
async function call(c: PlayContext & { play: PlayAccess }, path: string, post = false): Promise<{ status: number; body: Record<string, unknown> }> {
  try {
    const token = await accessToken(c.play, c.at, c.fetcher);
    const res = await c.fetcher(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${c.play.packageName}/purchases/${path}`, {
      method: post ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return { status: res.status, body: ((await res.json().catch(() => null)) as Record<string, unknown> | null) ?? {} };
  } catch (e) {
    console.error("play", String(e));
    return { status: 0, body: {} };
  }
}

/** The order number of a purchase: its token's hash. */
async function orderIdOf(purchaseToken: string): Promise<string> {
  return `gp_${b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(purchaseToken)))).slice(0, 32)}`;
}

/**
 * "pending": a slow way to pay, not paid yet. "unpaid": canceled, refunded or unknown to Google. "mismatch":
 * paid, but not one of our products. "unanswered": ask again. "elsewhere": another account has it already.
 */
export type Claim = { order: Order } | "pending" | "unpaid" | "mismatch" | "unanswered" | "elsewhere";

interface LineItem {
  productId?: unknown;
  productOfferDetails?: { quantity?: unknown; refundableQuantity?: unknown };
}

/**
 * Gives `accountId` what a purchase bought, once, and then tells Google it was delivered ("consume", so that
 * it can be bought again). If that last call is lost the app hands the purchase over again on its next visit to
 * the store; Google pays back a purchase nobody confirmed within 3 days, which syncVoided then takes back here.
 */
export async function claimPurchase(c: PlayContext, accountId: string, purchaseToken: string): Promise<Claim> {
  if (!c.play) return "unanswered";
  const ctx = { ...c, play: c.play };
  const r = await call(ctx, `productsv2/tokens/${encodeURIComponent(purchaseToken)}`);
  if (r.status === 400 || r.status === 404 || r.status === 410) return "unpaid";
  if (r.status !== 200) {
    // A refused key stops every purchase, so it counts at once; a lost answer only when it keeps happening.
    await raise(c.store, r.status === 401 || r.status === 403 ? "payment" : "play", `play lookup ${r.status}`, c.at);
    return "unanswered";
  }
  const state = (r.body.purchaseStateContext as { purchaseState?: unknown } | undefined)?.purchaseState;
  if (state === "PENDING") return "pending";
  if (state !== "PURCHASED") return state === "CANCELLED" ? "unpaid" : "unanswered";
  const items = (Array.isArray(r.body.productLineItem) ? r.body.productLineItem : []) as LineItem[];
  const offer = items[0]?.productOfferDetails;
  const product = PRODUCTS.find((p) => playSku(p.id) === items[0]?.productId);
  const googleOrder = typeof r.body.orderId === "string" ? r.body.orderId : "";
  if (!product || items.length !== 1 || (offer?.quantity ?? 1) !== 1) {
    await raise(c.store, "payment", `play ${googleOrder}: not a product we sell (${items.map((i) => `${String(i.productId)}x${String(i.productOfferDetails?.quantity ?? 1)}`).join(", ")})`, c.at);
    return "mismatch";
  }
  if (offer?.refundableQuantity === 0 && !r.body.testPurchaseContext) return "unpaid";

  const orderId = await orderIdOf(purchaseToken);
  if (!(await c.store.order(orderId))) {
    // A license tester pays nothing: it counts as 0 won in the sales.
    const amount = r.body.testPurchaseContext ? 0 : product.price;
    // The same purchase may come in twice at the same moment: the other one wrote the order then.
    await c.store.createOrder({ orderId, accountId, productId: product.id, credits: product.credits, amount, provider: "play" }, c.at).catch(async (e) => {
      if (!(await c.store.order(orderId))) throw e;
    });
  }
  let order = (await c.store.order(orderId))!;
  if (order.status === "created") {
    await c.store.markPaid(order, googleOrder, c.at);
    order = (await c.store.order(orderId))!;
  }
  const consumed = await call(ctx, `products/${encodeURIComponent(String(items[0].productId))}/tokens/${encodeURIComponent(purchaseToken)}:consume`, true);
  if (consumed.status < 200 || consumed.status > 299) await raise(c.store, "play", `${orderId}: consume ${consumed.status}`, c.at);
  return order.accountId === accountId ? { order } : "elsewhere";
}

/**
 * Takes back what was paid back at Google (by the player, by Google, or by us in the Play Console) in the last
 * 30 days, the furthest Google looks. Orders already taken back are left alone. Throws when Google gave no
 * list, so that the scheduled run shows as failed.
 */
export async function syncVoided(c: PlayContext): Promise<number> {
  if (!c.play) return 0;
  let page = "";
  let taken = 0;
  do {
    const r = await call({ ...c, play: c.play }, `voidedpurchases${page && `?token=${encodeURIComponent(page)}`}`);
    if (r.status !== 200) throw new Error(`play voided purchases: ${r.status}`);
    for (const v of (Array.isArray(r.body.voidedPurchases) ? r.body.voidedPurchases : []) as { purchaseToken?: unknown }[]) {
      const order = typeof v.purchaseToken === "string" ? await c.store.order(await orderIdOf(v.purchaseToken)) : null;
      if (order?.provider !== "play" || order.status !== "paid") continue;
      const left = order.amount - refundedWon(await c.store.refunds(order.orderId));
      if (!(await takeBack(c, order, left, "구글 플레이에서 취소"))) continue; // another run has it
      await c.store.settleRefunds(order.orderId, true);
      taken++;
    }
    const next = (r.body.tokenPagination as { nextPageToken?: unknown } | undefined)?.nextPageToken;
    page = typeof next === "string" ? next : "";
  } while (page);
  return taken;
}

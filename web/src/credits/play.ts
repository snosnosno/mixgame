/**
 * Buying inside the Android app (plan/adr/0014-google-play-app.md). The app shows this very site in Chrome, which
 * then offers Google Play's billing through the Digital Goods API and PaymentRequest
 * (developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing).
 */
import { authEnabled } from "@/auth/supabase";
import { PRODUCTS, playSku, type Product } from "./catalog";
import { api, remoteMode } from "./client";
import { PLAY_ON } from "./enabled";

const BILLING = "https://play.google.com/billing";
const APP_ID = "site.dealermaster.app";
const APP_KEY = "dm-app";

interface DigitalGoodsService {
  getDetails(ids: string[]): Promise<{ itemId: string; price: { currency: string; value: string } }[]>;
  listPurchases(): Promise<{ itemId: string; purchaseToken: string }[]>;
}
type PlayWindow = Window & { getDigitalGoodsService?: (method: string) => Promise<DigitalGoodsService> };

/**
 * Whether this page runs in the Android app. Chrome names the app as the referrer of the first page only, so it is
 * remembered for the tab. Google allows no other way to pay in there: the card payments stay hidden even when
 * Play's own billing is not available.
 */
export function inPlayApp(): boolean {
  try {
    if (document.referrer.startsWith(`android-app://${APP_ID}`)) sessionStorage.setItem(APP_KEY, "1");
    return sessionStorage.getItem(APP_KEY) === "1";
  } catch {
    return document.referrer.startsWith(`android-app://${APP_ID}`);
  }
}

let goods: Promise<DigitalGoodsService | null> | null = null;
const service = () => (goods ??= Promise.resolve((window as PlayWindow).getDigitalGoodsService?.(BILLING) ?? null).catch(() => null));

export type PlayPrices = ReadonlyMap<Product["id"], { currency: string; value: string }>;

/** The products that can be bought now, with Google's price. Empty: nothing, because Play, the products there or our server is not ready. */
export async function playPrices(): Promise<PlayPrices> {
  const none: PlayPrices = new Map();
  if (!PLAY_ON || !remoteMode() || !authEnabled()) return none;
  const play = await service();
  if (!play) return none;
  const [ready, details] = await Promise.all([api.playReady(), play.getDetails(PRODUCTS.map((p) => playSku(p.id)))]).catch(() => [false, []] as const);
  if (!ready) return none;
  return new Map(PRODUCTS.flatMap((p) => {
    const d = details.find((x) => x.itemId === playSku(p.id));
    return d ? [[p.id, d.price] as const] : [];
  }));
}

/** Purchases Google still holds for this player: paid, but not handed out yet (the app was closed, or a slow way to pay). */
export async function leftoverPurchases(): Promise<string[]> {
  const play = PLAY_ON ? await service() : null;
  return play ? (await play.listPurchases().catch(() => [])).map((p) => p.purchaseToken) : [];
}

/** Opens Google's payment sheet; has to be called straight from a tap. null: the player closed it. `done` closes the sheet. */
export async function payWithPlay(p: Product): Promise<{ purchaseToken: string; done: (ok: boolean) => Promise<void> } | null> {
  // Google shows its own price: the total is required but not used.
  const request = new PaymentRequest([{ supportedMethods: BILLING, data: { sku: playSku(p.id) } }], { total: { label: p.id, amount: { currency: "KRW", value: "0" } } });
  let response: PaymentResponse;
  try {
    response = await request.show();
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return null;
    throw e;
  }
  const { purchaseToken, token } = (response.details ?? {}) as { purchaseToken?: unknown; token?: unknown };
  const found = purchaseToken ?? token; // older app libraries call it "token"
  if (typeof found !== "string") {
    await response.complete("fail").catch(() => {});
    throw new Error("no purchase token");
  }
  return { purchaseToken: found, done: (ok) => response.complete(ok ? "success" : "unknown").catch(() => {}) };
}

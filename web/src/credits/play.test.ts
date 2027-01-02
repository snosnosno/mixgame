import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { productById } from "./catalog";

/** The module as a build that sells through Google Play has it, in a browser with the given parts. */
async function load(parts: { referrer?: string; goods?: unknown; ready?: boolean; show?: () => Promise<unknown> } = {}) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_PLAY_BILLING", "1");
  vi.stubEnv("NEXT_PUBLIC_CREDITS_API", "https://api.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://s.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "k");
  vi.stubGlobal("document", { referrer: parts.referrer ?? "" });
  vi.stubGlobal("window", parts.goods ? { getDigitalGoodsService: async () => parts.goods } : {});
  vi.stubGlobal("fetch", async () => Response.json({ ready: parts.ready ?? true }));
  vi.stubGlobal("PaymentRequest", class {
    show = parts.show;
  });
  return import("./play");
}
const shelf = { getDetails: async () => [{ itemId: "c100", price: { currency: "KRW", value: "3900" } }], listPurchases: async () => [{ itemId: "c100", purchaseToken: "t" }] };
const c100 = productById("c100")!;

describe("Google Play in the Android app", () => {
  let saved: Map<string, string>;
  beforeEach(() => {
    saved = new Map();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("knows the app by its referrer, and for the rest of the tab", async () => {
    expect((await load({ referrer: "https://www.google.com/" })).inPlayApp()).toBe(false);
    expect((await load({ referrer: "android-app://site.dealermaster.app/" })).inPlayApp()).toBe(true);
    expect((await load()).inPlayApp()).toBe(true);
  });
  it("sells what Play has, and nothing while Play or our server is not ready", async () => {
    expect([...(await (await load({ goods: shelf })).playPrices()).keys()]).toEqual(["c100"]);
    expect((await (await load({ goods: shelf, ready: false })).playPrices()).size).toBe(0);
    expect((await (await load()).playPrices()).size).toBe(0);
  });
  it("a purchase gives its token; closing the sheet is no purchase", async () => {
    const complete = vi.fn(async () => {});
    const play = await load({ show: async () => ({ details: { purchaseToken: "tok" }, complete }) });
    const paid = await play.payWithPlay(c100);
    expect(paid?.purchaseToken).toBe("tok");
    await paid?.done(false);
    expect(complete).toHaveBeenCalledWith("unknown");
    const closed = await load({ show: async () => Promise.reject(new DOMException("closed", "AbortError")) });
    expect(await closed.payWithPlay(c100)).toBeNull();
  });
});

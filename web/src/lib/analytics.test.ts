import { afterEach, describe, expect, it, vi } from "vitest";
import { eventPath, track } from "./analytics";

describe("analytics events", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("names the paying funnel steps with only a product id or outcome", () => {
    expect(eventPath("buy-click", "c100")).toBe("buy-click/c100");
    expect(eventPath("buy-done", "credits")).toBe("buy-done/credits");
    expect(eventPath("ad-result", "granted")).toBe("ad-result/granted");
    expect(eventPath("paywall")).toBe("paywall");
    expect(eventPath("buy-fail", "")).toBe("buy-fail");
    // Anything odd in a part is stripped, so a path can never carry an address or a query.
    expect(eventPath("buy-click", "a@b.c?x=1")).toBe("buy-click/abcx1");
  });

  it("sends an event to GoatCounter when it is loaded and never throws when it is not", () => {
    expect(() => track("store-view")).not.toThrow();
    const count = vi.fn();
    vi.stubGlobal("window", { goatcounter: { count } });
    track("buy-login", "pass30");
    expect(count).toHaveBeenCalledWith({ path: "buy-login/pass30", event: true });
    count.mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => track("signup")).not.toThrow();
  });
});

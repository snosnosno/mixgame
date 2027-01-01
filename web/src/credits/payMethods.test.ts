import { describe, expect, it } from "vitest";
import { WINDOW_METHODS, waysFrom, windowFor } from "./payMethods";

const names = (list: string | undefined, key = "ch") => waysFrom(list, key).map((w) => w.method);

describe("ways to pay", () => {
  it("reads the build setting in its order, without repeats or unknown names", () => {
    expect(names("kakaopay, NaverPay,card,kakaopay,paypal")).toEqual(["kakaopay", "naverpay", "card"]);
  });
  it("an empty setting means cards", () => {
    for (const v of [undefined, "", "  "]) expect(names(v)).toEqual(["card"]);
  });
  it("a company's own channel works without the card one", () => {
    expect(waysFrom("card,kakaopay=ch-k,tosspay = ch-t", "")).toEqual([
      { method: "kakaopay", channelKey: "ch-k", own: true },
      { method: "tosspay", channelKey: "ch-t", own: true },
    ]);
    expect(waysFrom("card,kakaopay=ch-k", "ch")).toEqual([
      { method: "card", channelKey: "ch", own: false },
      { method: "kakaopay", channelKey: "ch-k", own: true },
    ]);
    // Not a company with a channel of its own here: a typing mistake, not a way to pay.
    expect(names("naverpay=ch-n,card")).toEqual(["card"]);
    expect(names("card", "")).toEqual([]);
  });
  it("opens the card window, or the easy pay window of one provider", () => {
    const shared = (method: (typeof WINDOW_METHODS)[number]) => windowFor({ method, own: false });
    expect(shared("card")).toEqual({ payMethod: "CARD" });
    expect(shared("kakaopay")).toEqual({ payMethod: "EASY_PAY", easyPay: { easyPayProvider: "KAKAOPAY" } });
    expect(shared("tosspay")).toEqual({ payMethod: "EASY_PAY", easyPay: { easyPayProvider: "TOSSPAY" } });
    // KICC refuses Naver Pay without this list, and with two in it.
    expect(shared("naverpay")).toEqual({ payMethod: "EASY_PAY", easyPay: { easyPayProvider: "NAVERPAY", availablePayMethods: ["CARD"] } });
    expect(windowFor({ method: "kakaopay", own: true })).toEqual({ payMethod: "EASY_PAY" });
    expect(WINDOW_METHODS.every((m) => shared(m).payMethod)).toBe(true);
  });
});

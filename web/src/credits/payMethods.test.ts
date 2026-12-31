import { describe, expect, it } from "vitest";
import { PAY_METHODS, payMethodsFrom, windowFor } from "./payMethods";

describe("ways to pay", () => {
  it("reads the build setting in its order, without repeats or unknown names", () => {
    expect(payMethodsFrom("kakaopay, NaverPay,card,kakaopay,paypal")).toEqual(["kakaopay", "naverpay", "card"]);
  });
  it("falls back to cards", () => {
    for (const v of [undefined, "", " , ", "paypal"]) expect(payMethodsFrom(v)).toEqual(["card"]);
  });
  it("opens the card window, or the easy pay window of one provider", () => {
    expect(windowFor("card")).toEqual({ payMethod: "CARD" });
    expect(windowFor("kakaopay")).toEqual({ payMethod: "EASY_PAY", easyPay: { easyPayProvider: "KAKAOPAY" } });
    expect(windowFor("tosspay")).toEqual({ payMethod: "EASY_PAY", easyPay: { easyPayProvider: "TOSSPAY" } });
    // KICC refuses Naver Pay without this list, and with two in it.
    expect(windowFor("naverpay")).toEqual({ payMethod: "EASY_PAY", easyPay: { easyPayProvider: "NAVERPAY", availablePayMethods: ["CARD"] } });
    expect(PAY_METHODS.every((m) => windowFor(m).payMethod)).toBe(true);
  });
});

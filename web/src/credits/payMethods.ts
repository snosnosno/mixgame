/**
 * The ways to pay the store offers. KICC opens one window per way (its card window has no easy pay), so the
 * player picks one first. Only what KICC contracted works: NEXT_PUBLIC_PORTONE_METHODS lists it ("card,kakaopay").
 */
export const PAY_METHODS = ["card", "kakaopay", "naverpay", "tosspay", "samsungpay"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

/** The listed ways, in the listed order. An unknown name is dropped; nothing usable means cards. */
export function payMethodsFrom(list: string | undefined): PayMethod[] {
  const names = (list ?? "").split(",").map((s) => s.trim().toLowerCase());
  const known = [...new Set(names)].filter((n): n is PayMethod => (PAY_METHODS as readonly string[]).includes(n));
  return known.length > 0 ? known : ["card"];
}

/** What PortOne's requestPayment needs to open the window of one way to pay. */
export function windowFor(method: PayMethod): Record<string, unknown> {
  if (method === "card") return { payMethod: "CARD" };
  const easyPay: Record<string, unknown> = { easyPayProvider: method.toUpperCase() };
  // Naver Pay takes exactly one: "CARD" (a card saved there) or "CHARGE" (points and money).
  if (method === "naverpay") easyPay.availablePayMethods = ["CARD"];
  return { payMethod: "EASY_PAY", easyPay };
}

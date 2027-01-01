/**
 * The ways to pay the store offers. KICC opens one window per way (its card window has no easy pay), so the
 * player picks one first. Only what is contracted works: NEXT_PUBLIC_PORTONE_METHODS lists it ("card,kakaopay").
 * An easy pay company with its own contract has its own channel: "kakaopay=channel-key-…" (plan/adr/0013-bank-transfer.md).
 * "transfer" is a bank transfer the operator confirms; it has no window (NEXT_PUBLIC_BANK_TRANSFER).
 */
export const WINDOW_METHODS = ["card", "kakaopay", "naverpay", "tosspay", "samsungpay"] as const;
export type WindowMethod = (typeof WINDOW_METHODS)[number];
export type PayMethod = WindowMethod | "transfer";

/** A way to pay and the PortOne channel it goes through. `own`: the company's own channel, not the card one. */
export interface Way {
  method: WindowMethod;
  channelKey: string;
  own: boolean;
}

/** The companies PortOne connects directly that this app has a window for. */
const OWN_CHANNEL: readonly WindowMethod[] = ["kakaopay", "tosspay"];

/**
 * The listed ways, in the listed order. An unknown name is dropped, and so is one without a channel; an empty
 * list means cards.
 */
export function waysFrom(list: string | undefined, channelKey: string): Way[] {
  const ways: Way[] = [];
  for (const item of (list?.trim() || "card").split(",")) {
    const [name, key = ""] = item.split("=").map((s) => s.trim());
    const method = WINDOW_METHODS.find((m) => m === name.toLowerCase());
    if (!method || ways.some((w) => w.method === method)) continue;
    const own = key !== "" && OWN_CHANNEL.includes(method);
    if (own || (key === "" && channelKey !== "")) ways.push({ method, channelKey: own ? key : channelKey, own });
  }
  return ways;
}

/** What PortOne's requestPayment needs to open the window of one way to pay. */
export function windowFor({ method, own }: Pick<Way, "method" | "own">): Record<string, unknown> {
  if (method === "card") return { payMethod: "CARD" };
  // The company's own channel opens nothing else, so there is nothing to name.
  if (own) return { payMethod: "EASY_PAY" };
  const easyPay: Record<string, unknown> = { easyPayProvider: method.toUpperCase() };
  // Naver Pay takes exactly one: "CARD" (a card saved there) or "CHARGE" (points and money).
  if (method === "naverpay") easyPay.availablePayMethods = ["CARD"];
  return { payMethod: "EASY_PAY", easyPay };
}

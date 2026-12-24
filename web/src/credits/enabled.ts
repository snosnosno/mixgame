/**
 * Per-play credits (ADR 0007: a pass, then 3 free rounds a day, then 1 credit a round) and the store.
 * Off unless NEXT_PUBLIC_CREDITS_ENABLED is "1": every round is free. The ad every few games
 * (src/ads/gate.ts) runs either way for players without a pass.
 */
export const CREDITS_ENABLED = process.env.NEXT_PUBLIC_CREDITS_ENABLED === "1";

/**
 * While credits are off: the day they start ("2027-01-15"), announced on the home page. The free
 * terms promise notice in the app before anything is sold. Anything but a date shows nothing.
 */
const from = process.env.NEXT_PUBLIC_CREDITS_FROM ?? "";
export const CREDITS_FROM = !CREDITS_ENABLED && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null;

/** Who takes the payments: "payapp", or Toss Payments when unset (plan/adr/0009-payapp.md). The server needs that provider's keys. */
export const PAYAPP = process.env.NEXT_PUBLIC_PAYMENT_PROVIDER === "payapp";

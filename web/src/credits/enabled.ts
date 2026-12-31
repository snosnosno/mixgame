/**
 * Per-play credits (ADR 0007: a pass, then 3 free rounds a day, then 1 credit a round) and the store.
 * Off unless NEXT_PUBLIC_CREDITS_ENABLED is "1": every round is free.
 */
export const CREDITS_ENABLED = process.env.NEXT_PUBLIC_CREDITS_ENABLED === "1";

/**
 * While credits are off: the day they start ("2027-01-15"), announced on the home page. The free
 * terms promise notice in the app before anything is sold. Anything but a date shows nothing.
 */
const from = process.env.NEXT_PUBLIC_CREDITS_FROM ?? "";
export const CREDITS_FROM = !CREDITS_ENABLED && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null;

/** Who takes the payments, chosen at build time (plan/adr/0009-payapp.md, 0011-toss-again.md): "payapp" or "toss". Anything else: products are shown but cannot be bought. */
const provider = process.env.NEXT_PUBLIC_PAYMENT_PROVIDER;
export const PAYAPP = provider === "payapp";
export const TOSS = provider === "toss";

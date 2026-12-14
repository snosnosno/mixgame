/**
 * Credits, pack locks and the store. Off unless NEXT_PUBLIC_CREDITS_ENABLED is "1": every game is
 * open and a rewarded ad comes up every few games instead (src/ads/gate.ts).
 */
export const CREDITS_ENABLED = process.env.NEXT_PUBLIC_CREDITS_ENABLED === "1";

/**
 * While credits are off: the day they start ("2027-01-15"), announced on the home page. The free
 * terms promise notice in the app before anything is sold. Anything but a date shows nothing.
 */
const from = process.env.NEXT_PUBLIC_CREDITS_FROM ?? "";
export const CREDITS_FROM = !CREDITS_ENABLED && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null;

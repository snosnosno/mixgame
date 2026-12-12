/**
 * Credits, pack locks and the store. Off unless NEXT_PUBLIC_CREDITS_ENABLED is "1": every game is
 * open and a rewarded ad comes up every few games instead (src/ads/gate.ts).
 */
export const CREDITS_ENABLED = process.env.NEXT_PUBLIC_CREDITS_ENABLED === "1";

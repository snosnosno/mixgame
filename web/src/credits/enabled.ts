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

/** Whether the store shows the skins sold for money. Off until the card companies know of them (plan/2027-01-01-skin-shop-design.md). */
export const SKINS_ENABLED = CREDITS_ENABLED && process.env.NEXT_PUBLIC_SKINS_ENABLED === "1";

/** Whether the store sells, through PortOne (plan/adr/0011-portone.md). Anything but "portone": products are shown but cannot be bought. */
export const PAYMENTS_ON = process.env.NEXT_PUBLIC_PAYMENT_PROVIDER === "portone";

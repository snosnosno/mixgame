import { waysFrom } from "./payMethods";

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
/** PortOne's card channel (public). An easy pay company with its own contract has its own key in NEXT_PUBLIC_PORTONE_METHODS. */
const CHANNEL_KEY = process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY ?? "";
export const STORE_ID = process.env.NEXT_PUBLIC_PORTONE_STORE_ID ?? "";
/** The ways to pay that open a window. Empty while the store sells nothing through PortOne. */
export const WAYS = PAYMENTS_ON && STORE_ID !== "" ? waysFrom(process.env.NEXT_PUBLIC_PORTONE_METHODS, CHANNEL_KEY) : [];
/** Whose contract the card channel is under: named in the terms. */
export const CARD_COMPANY = process.env.NEXT_PUBLIC_PORTONE_PG === "inicis" ? "inicis" : "kicc";

/** Whether the store takes bank transfers the operator confirms by hand (plan/adr/0013-bank-transfer.md). The server needs BANK_ACCOUNT too. */
export const TRANSFER_ON = CREDITS_ENABLED && process.env.NEXT_PUBLIC_BANK_TRANSFER === "1";

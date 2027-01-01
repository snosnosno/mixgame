/**
 * Credit catalogue (plan/08-business.md §3): what credits cost, where they come from and what they
 * buy. Shared by the app and the credits server (web/server), so this file and ledger.ts import
 * nothing outside src/credits (no "@/" paths, no React).
 */

export type ProductKind = "credits" | "pass" | "skin";

/** Where a skin shows: the backs of the cards, the cloth and the pages, the picture beside the player's rank. */
export type SkinSlot = "card" | "table" | "avatar";
/**
 * Skins sold for money (plan/2027-01-01-skin-shop-design.md). Never take one out of this list, or a product
 * out of PRODUCTS: players who bought it would lose it, and its order could not be refunded.
 */
export const SKINS = [
  { id: "midnight-card", slot: "card", series: "midnight" },
  { id: "midnight-table", slot: "table", series: "midnight" },
  { id: "midnight-owl", slot: "avatar", series: "midnight" },
  { id: "royal-card", slot: "card", series: "royal" },
  { id: "royal-table", slot: "table", series: "royal" },
  { id: "royal-fox", slot: "avatar", series: "royal" },
] as const satisfies readonly { id: string; slot: SkinSlot; series: string }[];
export const SKIN_SERIES = ["midnight", "royal"] as const;
export type SkinId = (typeof SKINS)[number]["id"];
export type CardSkinId = Extract<(typeof SKINS)[number], { slot: "card" }>["id"];
export type TableSkinId = Extract<(typeof SKINS)[number], { slot: "table" }>["id"];
export type AvatarId = Extract<(typeof SKINS)[number], { slot: "avatar" }>["id"];
const isSkin = (v: unknown, slot: SkinSlot) => SKINS.some((s) => s.id === v && s.slot === slot);
export const isCardSkinId = (v: unknown): v is CardSkinId => isSkin(v, "card");
export const isTableSkinId = (v: unknown): v is TableSkinId => isSkin(v, "table");
export const isAvatarId = (v: unknown): v is AvatarId => isSkin(v, "avatar");

/** Products sold for money (KRW). Prices are set here and on the server only. */
export const PRODUCTS = [
  { id: "c100", kind: "credits", credits: 100, price: 3900 },
  { id: "c270", kind: "credits", credits: 270, price: 9900 },
  { id: "pass30", kind: "pass", credits: 0, price: 6900 },
  // A skin is the thing sold, the credits come with it: always this many, never drawn by lot.
  { id: "midnight-card", kind: "skin", credits: 45, price: 2900, skins: ["midnight-card"] },
  { id: "midnight-table", kind: "skin", credits: 60, price: 3900, skins: ["midnight-table"] },
  { id: "midnight-owl", kind: "skin", credits: 30, price: 1900, skins: ["midnight-owl"] },
  { id: "midnight-set", kind: "skin", credits: 135, price: 7900, skins: ["midnight-card", "midnight-table", "midnight-owl"] },
  { id: "royal-card", kind: "skin", credits: 45, price: 2900, skins: ["royal-card"] },
  { id: "royal-table", kind: "skin", credits: 60, price: 3900, skins: ["royal-table"] },
  { id: "royal-fox", kind: "skin", credits: 30, price: 1900, skins: ["royal-fox"] },
  { id: "royal-set", kind: "skin", credits: 135, price: 7900, skins: ["royal-card", "royal-table", "royal-fox"] },
] as const satisfies readonly { id: string; kind: ProductKind; credits: number; price: number; skins?: readonly SkinId[] }[];

export type ProductId = (typeof PRODUCTS)[number]["id"];
export const productById = (id: unknown) => PRODUCTS.find((p) => p.id === id) ?? null;
export type SkinProduct = Extract<(typeof PRODUCTS)[number], { kind: "skin" }>;
export const SKIN_PRODUCTS = PRODUCTS.filter((p): p is SkinProduct => p.kind === "skin");

/** What one credit that came with a skin counts for when the skin is refunded after some were used: the price of a credit in the 100 pack (won). */
export const CREDIT_WON = 39;

/**
 * What credits buy: one practice round; a round without the clock (owner decision 2027-01-01); a
 * table theme, once per theme (owner decision 2026-12-22).
 */
export const COSTS = { play: 1, untimed: 2, theme: 50 } as const;

/** Credits an operator grants by hand for a ruling report found right (admin page, owner decision 2026-12-22). */
export const REPORT_REWARD = 20;

/** Table themes sold for credits; their colours are `[data-theme]` in globals.css. */
export const THEMES = ["navy", "burgundy"] as const;
/** A theme for credits, or a table skin for money: only one cloth lies on the table. */
export type ThemeId = (typeof THEMES)[number] | TableSkinId;
export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((id) => id === v) || isTableSkinId(v);

export type SinkId = keyof typeof COSTS;
/** The sinks that start a round. A pass or a free round covers either kind. */
export type RoundSink = Exclude<SinkId, "theme">;
export const isRoundSink = (v: unknown): v is RoundSink => v === "play" || v === "untimed";

/** Rounds a day that cost nothing (the server counts the day in Korea time). */
export const FREE_PLAYS = 3;
/** Days a pass runs from its approval. */
export const PASS_DAYS = 30;
/** Days after a payment in which it can be refunded. */
export const REFUND_DAYS = 7;

/**
 * Free credits a player earns. Amounts are fixed (never a share of a score, never random), so a
 * credit can never be "won": plan/08-business.md §3.1 and §5.
 */
export const EARN = {
  /** Once, with the sign-up. */
  welcome: 30,
  /** Today's mix finished, once a day. */
  daily: 3,
  /** A rewarded ad watched to the end: three credits, up to AD_CAP a day, AD_GAP_MS apart (owner decision 2026-12-27). */
  ad: 3,
} as const;

export const AD_CAP = 5;
/** Shortest time between two ad rewards (a rewarded ad runs ~15–30 s). */
export const AD_GAP_MS = 30_000;

export type EarnSource = keyof typeof EARN;

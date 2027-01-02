/**
 * Credit catalogue (plan/08-business.md §3): what credits cost, where they come from and what they
 * buy. Shared by the app and the credits server (web/server), so this file and ledger.ts import
 * nothing outside src/credits (no "@/" paths, no React).
 */

export type ProductKind = "credits" | "pass" | "skin";

/** Where a skin shows: the backs of the cards, the cloth and the pages, the chips, the picture beside the player's rank. */
export type SkinSlot = "card" | "table" | "chip" | "avatar";
/**
 * Skins sold for money (plan/2027-01-01-skin-shop-design.md). Never take one out of this list, or a product
 * out of PRODUCTS: players who bought it would lose it, and its order could not be refunded.
 */
export const SKINS = [
  { id: "midnight-card", slot: "card", series: "midnight" },
  { id: "midnight-table", slot: "table", series: "midnight" },
  { id: "midnight-chip", slot: "chip", series: "midnight" },
  { id: "midnight-owl", slot: "avatar", series: "midnight" },
  { id: "royal-card", slot: "card", series: "royal" },
  { id: "royal-table", slot: "table", series: "royal" },
  { id: "royal-chip", slot: "chip", series: "royal" },
  { id: "royal-fox", slot: "avatar", series: "royal" },
  { id: "dancheong-card", slot: "card", series: "dancheong" },
  { id: "dancheong-table", slot: "table", series: "dancheong" },
  { id: "dancheong-chip", slot: "chip", series: "dancheong" },
  { id: "dancheong-tiger", slot: "avatar", series: "dancheong" },
  { id: "neon-card", slot: "card", series: "neon" },
  { id: "neon-table", slot: "table", series: "neon" },
  { id: "neon-chip", slot: "chip", series: "neon" },
  { id: "neon-cat", slot: "avatar", series: "neon" },
  { id: "blossom-card", slot: "card", series: "blossom" },
  { id: "blossom-table", slot: "table", series: "blossom" },
  { id: "blossom-chip", slot: "chip", series: "blossom" },
  { id: "blossom-rabbit", slot: "avatar", series: "blossom" },
  { id: "ocean-card", slot: "card", series: "ocean" },
  { id: "ocean-table", slot: "table", series: "ocean" },
  { id: "ocean-chip", slot: "chip", series: "ocean" },
  { id: "ocean-penguin", slot: "avatar", series: "ocean" },
] as const satisfies readonly { id: string; slot: SkinSlot; series: string }[];
export const SKIN_SERIES = ["midnight", "royal", "dancheong", "neon", "blossom", "ocean"] as const;
export type SkinId = (typeof SKINS)[number]["id"];
export type CardSkinId = Extract<(typeof SKINS)[number], { slot: "card" }>["id"];
export type TableSkinId = Extract<(typeof SKINS)[number], { slot: "table" }>["id"];
export type ChipSkinId = Extract<(typeof SKINS)[number], { slot: "chip" }>["id"];
export type AvatarId = Extract<(typeof SKINS)[number], { slot: "avatar" }>["id"];
const isSkin = (v: unknown, slot: SkinSlot) => SKINS.some((s) => s.id === v && s.slot === slot);
export const isCardSkinId = (v: unknown): v is CardSkinId => isSkin(v, "card");
export const isTableSkinId = (v: unknown): v is TableSkinId => isSkin(v, "table");
export const isChipSkinId = (v: unknown): v is ChipSkinId => isSkin(v, "chip");
export const isAvatarId = (v: unknown): v is AvatarId => isSkin(v, "avatar");

/** How long a skin is sold for, in days from the payment (owner decision 2027-01-01). Nothing renews by itself. */
export const SKIN_DAYS = [1, 7, 30] as const;
export type SkinDays = (typeof SKIN_DAYS)[number];
/** What is named in the store: one skin, or the whole series. */
export type SkinItem = SkinId | `${(typeof SKIN_SERIES)[number]}-set`;
export interface SkinProduct {
  id: `${SkinItem}-${SkinDays}`;
  kind: "skin";
  item: SkinItem;
  days: SkinDays;
  skins: readonly SkinId[];
  /** The skin is the thing sold, the credits come with it: always this many, never drawn by lot. */
  credits: number;
  price: number;
}
/**
 * A credit always costs clearly more this way than in a credit pack, and the more so the shorter the pass:
 * buying short passes over and over is no cheap way to credits (ledger.test.ts holds these to it).
 */
// The 1-day prices are the owner's (2027-01-01); the longer ones follow from them.
const SKIN_PRICES: Record<SkinSlot | "set", Record<SkinDays, { price: number; credits: number }>> = {
  avatar: { 1: { price: 1500, credits: 15 }, 7: { price: 3900, credits: 40 }, 30: { price: 7900, credits: 90 } },
  chip: { 1: { price: 1500, credits: 15 }, 7: { price: 3900, credits: 40 }, 30: { price: 7900, credits: 90 } },
  card: { 1: { price: 1900, credits: 20 }, 7: { price: 4900, credits: 55 }, 30: { price: 9900, credits: 120 } },
  table: { 1: { price: 2900, credits: 30 }, 7: { price: 6900, credits: 75 }, 30: { price: 13900, credits: 170 } },
  set: { 1: { price: 5900, credits: 80 }, 7: { price: 13900, credits: 210 }, 30: { price: 29900, credits: 470 } },
};
const passesOf = (item: SkinItem, slot: SkinSlot | "set", skins: readonly SkinId[]) => SKIN_DAYS.map((days): SkinProduct => ({ id: `${item}-${days}`, kind: "skin", item, days, skins, ...SKIN_PRICES[slot][days] }));
export const SKIN_PRODUCTS: readonly SkinProduct[] = SKIN_SERIES.flatMap((series) => {
  const parts = SKINS.filter((s) => s.series === series);
  return [...parts.flatMap((s) => passesOf(s.id, s.slot, [s.id])), ...passesOf(`${series}-set`, "set", parts.map((s) => s.id))];
});
/** The passes for one skin or set, shortest first. */
export const passesFor = (item: SkinItem) => SKIN_PRODUCTS.filter((p) => p.item === item);

/** Products sold for money (KRW). Prices are set here and on the server only. */
const PLAIN_PRODUCTS = [
  { id: "c100", kind: "credits", credits: 100, price: 3900 },
  { id: "c270", kind: "credits", credits: 270, price: 9900 },
  { id: "pass30", kind: "pass", credits: 0, price: 6900 },
] as const satisfies readonly { id: string; kind: ProductKind; credits: number; price: number }[];
export type Product = (typeof PLAIN_PRODUCTS)[number] | SkinProduct;
export const PRODUCTS: readonly Product[] = [...PLAIN_PRODUCTS, ...SKIN_PRODUCTS];

export type ProductId = Product["id"];
export const productById = (id: unknown) => PRODUCTS.find((p) => p.id === id) ?? null;
/** A product's ID in the Google Play Console, which takes no "-". The price there has to be the one here. */
export const playSku = (id: ProductId) => id.replace(/-/g, "_");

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

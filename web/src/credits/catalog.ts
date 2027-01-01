/**
 * Credit catalogue (plan/08-business.md §3): what credits cost, where they come from and what they
 * buy. Shared by the app and the credits server (web/server), so this file and ledger.ts import
 * nothing outside src/credits (no "@/" paths, no React).
 */

export type ProductKind = "credits" | "pass";

/** Products sold for money (KRW). Prices are set here and on the server only. */
export const PRODUCTS = [
  { id: "c100", kind: "credits", credits: 100, price: 3900 },
  { id: "c270", kind: "credits", credits: 270, price: 9900 },
  { id: "pass30", kind: "pass", credits: 0, price: 6900 },
] as const satisfies readonly { id: string; kind: ProductKind; credits: number; price: number }[];

export type ProductId = (typeof PRODUCTS)[number]["id"];
export const productById = (id: unknown) => PRODUCTS.find((p) => p.id === id) ?? null;

/**
 * What credits buy: one practice round; a round without the clock (owner decision 2027-01-01); a
 * table theme, once per theme (owner decision 2026-12-22).
 */
export const COSTS = { play: 1, untimed: 2, theme: 50 } as const;

/** Credits an operator grants by hand for a ruling report found right (admin page, owner decision 2026-12-22). */
export const REPORT_REWARD = 20;

/** Table themes sold for credits; their colours are `[data-theme]` in globals.css. */
export const THEMES = ["navy", "burgundy"] as const;
export type ThemeId = (typeof THEMES)[number];
export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((id) => id === v);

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

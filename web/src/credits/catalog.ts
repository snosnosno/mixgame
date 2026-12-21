/**
 * Credit catalogue (plan/08-business.md §3): what credits cost, where they come from and what they
 * buy. Shared by the app and the credits server (web/server), so this file and ledger.ts import
 * nothing outside src/credits (no "@/" paths, no React).
 */

export type ProductKind = "credits" | "noAds" | "pass";

/** Products sold for money (KRW). Prices are set here and on the server only. */
export const PRODUCTS = [
  { id: "c100", kind: "credits", credits: 100, price: 3900 },
  { id: "c270", kind: "credits", credits: 270, price: 9900 },
  { id: "c600", kind: "credits", credits: 600, price: 19900 },
  { id: "noads", kind: "noAds", credits: 0, price: 4900 },
  { id: "pass30", kind: "pass", credits: 0, price: 6900 },
] as const satisfies readonly { id: string; kind: ProductKind; credits: number; price: number }[];

export type ProductId = (typeof PRODUCTS)[number]["id"];
export const productById = (id: unknown) => PRODUCTS.find((p) => p.id === id) ?? null;

/**
 * What credits buy: one practice round; a table theme, once per theme; a streak guard, which keeps
 * today's-mix streak over one missed day (owner decision 2026-12-22).
 */
export const COSTS = { play: 1, theme: 50, streakGuard: 10 } as const;

/** Credits an operator grants by hand for a ruling report found right (admin page, owner decision 2026-12-22). */
export const REPORT_REWARD = 20;

export type SinkId = keyof typeof COSTS;

/** Rounds a day that cost nothing (the server counts the day in Korea time). */
export const FREE_PLAYS = 3;
/** Days a pass runs from its approval. */
export const PASS_DAYS = 30;
/** Days after a payment in which it can be refunded. */
export const REFUND_DAYS = 7;

/** Badge ids that pay a reward (= stores/progress.ts BADGES; a test keeps them in step). */
export const BADGE_IDS = [
  "firstShift",
  "regular",
  "ironDealer",
  "points100",
  "points1000",
  "streak10",
  "streak25",
  "perfect",
  "speed20",
  "allGroups",
  "allGames",
  "daily3",
  "daily7",
  "daily30",
] as const;

/** Rank count (= stores/progress.ts RANKS). Reaching rank index 1.. pays EARN.rank once. */
export const RANK_COUNT = 8;

/**
 * Free credits a player earns. Amounts are fixed (never a share of a score, never random), so a
 * credit can never be "won": plan/08-business.md §3.1 and §5.
 */
export const EARN = {
  /** Once, on the first visit. */
  welcome: 30,
  /** Today's mix finished, once a day. */
  daily: 3,
  /** Every 7 days in a row of today's mix. */
  daily7: 10,
  /** Each badge, once. */
  badge: 5,
  /** Each rank reached, once. */
  rank: 10,
  /** A rewarded ad watched to the end, up to AD_CAP a day, AD_GAP_MS apart. */
  ad: 2,
} as const;

export const AD_CAP = 5;
/** Shortest time between two ad rewards (a rewarded ad runs ~15–30 s). */
export const AD_GAP_MS = 30_000;

/**
 * Badge and rank rewards a player can claim in 24 hours. The server cannot check the records behind
 * them (they stay on the device), so this slows a forged claim; a real player gets the rest later.
 */
export const MILESTONE_CAP = 5;

export type EarnSource = keyof typeof EARN;

/**
 * Credit catalogue (plan/08-business.md §3): what credits cost, where they come from and what they
 * buy. Shared by the app and the credits server (web/server), so this file and ledger.ts import
 * nothing outside src/credits (no "@/" paths, no React).
 */

/** Every game group is a pack opened with credits (ids = lib/groups.ts GROUPS). */
export const PACKS = {
  holdem: ["nlhe", "shortdeck"],
  omaha: ["plo", "plo5", "plo6"],
  omaha8: ["plo8", "bigo"],
  stud: ["stud", "stud8", "razz"],
  "27": ["27td", "27sd"],
  badugi: ["badugi", "badeucey", "badacey"],
} as const satisfies Record<string, readonly string[]>;

export type PackId = keyof typeof PACKS;
// Spelled out: Object.keys would put "27" first (integer-like keys sort ahead of the rest).
export const PACK_IDS: PackId[] = ["holdem", "omaha", "omaha8", "stud", "27", "badugi"];

const packOf = new Map<string, PackId>(PACK_IDS.flatMap((p) => PACKS[p].map((v) => [v, p] as const)));

/** The pack a game belongs to, or null for a game no pack sells (always open). */
export const packFor = (variant: string): PackId | null => packOf.get(variant) ?? null;
export const isPackId = (v: unknown): v is PackId => typeof v === "string" && (PACK_IDS as string[]).includes(v);

/** Credit products sold for money (KRW). Prices are set here and on the server only. */
export const PRODUCTS = [
  { id: "c100", credits: 100, price: 3900 },
  { id: "c270", credits: 270, price: 9900 },
  { id: "c600", credits: 600, price: 19900 },
] as const;

export type ProductId = (typeof PRODUCTS)[number]["id"];
export const productById = (id: unknown) => PRODUCTS.find((p) => p.id === id) ?? null;

/** What credits buy. "all" depends on the packs still closed: allPacksCost. */
export const COSTS = {
  /** Open a pack for good. */
  unlock: 100,
  /** Play a pack for the rest of today. */
  day: 10,
  /** Hide the ad banners for good. */
  noAds: 150,
} as const;

export type SinkId = keyof typeof COSTS | "all";

/** Opening every closed pack at once: one pack free, from three packs up. null = no bundle to offer. */
export const allPacksCost = (closed: number): number | null => (closed >= 3 ? (closed - 1) * COSTS.unlock : null);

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
  /** Once, with the welcome bonus, for players who already had records before credits came. */
  legacy: 70,
  /** Each finished practice, up to DRILL_CAP a day. */
  drill: 1,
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

export const DRILL_CAP = 5;
export const AD_CAP = 5;
/** Shortest time between two ad rewards (a rewarded ad runs ~15–30 s). */
export const AD_GAP_MS = 30_000;

/**
 * Badge and rank rewards a player can claim in 24 hours. The server cannot check the records behind
 * them (they stay on the device), so this slows a forged claim; a real player gets the rest later.
 */
export const MILESTONE_CAP = 5;

export type EarnSource = keyof typeof EARN;

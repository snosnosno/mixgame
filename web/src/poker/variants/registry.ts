import type { DrillId, VariantSpec } from "./spec";

const HOLDEM_BOARD = [3, 1, 1] as const;
const STUD_DEAL = { down: [2, 0, 0, 0, 1], up: [1, 1, 1, 1, 0] } as const;

/** Showdown first, then the variant's own drills. Stud has no payout drill (user decision 2026-12-27). */
const studDrills = (...extra: DrillId[]): DrillId[] => ["showdown", ...extra];
const drawDrills = (...extra: DrillId[]): DrillId[] => ["showdown", ...extra, "payout"];
const drills = (...extra: DrillId[]): DrillId[] => ["showdown", ...extra, "payout"];

/**
 * Every variant the app knows.
 * maxPlayers is the house table size: 8 at most, 7 for stud and the games dealt in mixed games
 * (limit hold'em), 6 for draw (a 52-card deck runs out sooner) and 6-card PLO 7.
 * P0 = first release (plan/01-product.md §3).
 */
export const VARIANTS: readonly VariantSpec[] = [
  // ── board games ──
  { id: "nlhe", name: { ko: "노리밋 홀덤", en: "No-Limit Hold'em" }, short: "NLH", family: "board", priority: "P0", deck: "standard", holeCards: 2, board: HOLDEM_BOARD, use: "any", high: "standard", low: null, betting: "NL", maxPlayers: 8, drills: [...drills("noLimit"), "sidePot", "showdownOrder"] },
  { id: "plo", name: { ko: "팟 리밋 오마하", en: "Pot-Limit Omaha" }, short: "PLO", family: "board", priority: "P0", deck: "standard", holeCards: 4, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: null, betting: "PL", maxPlayers: 8, drills: drills("potLimit") },
  { id: "plo8", name: { ko: "팟 리밋 오마하 HI/LO", en: "Pot-Limit Omaha HI/LO" }, short: "PLO8", family: "board", priority: "P0", deck: "standard", holeCards: 4, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: "a5-8", betting: "PL", maxPlayers: 8, drills: drills("potLimit") },
  // ── stud ──
  { id: "stud", name: { ko: "세븐 카드 스터드", en: "Seven Card Stud" }, short: "Stud", family: "stud", priority: "P0", deck: "standard", holeCards: 7, stud: STUD_DEAL, use: "any", high: "standard", low: null, betting: "FL", maxPlayers: 7, drills: [...studDrills("fixedLimit", "bringIn"), "showdownOrder"] },
  { id: "stud8", name: { ko: "스터드 HI/LO", en: "Stud HI/LO" }, short: "Stud8", family: "stud", priority: "P0", deck: "standard", holeCards: 7, stud: STUD_DEAL, use: "any", high: "standard", low: "a5-8", betting: "FL", maxPlayers: 7, drills: studDrills("fixedLimit", "bringIn") },
  { id: "razz", name: { ko: "라즈", en: "Razz" }, short: "Razz", family: "stud", priority: "P0", deck: "standard", holeCards: 7, stud: STUD_DEAL, use: "any", high: null, low: "a5", betting: "FL", maxPlayers: 7, drills: studDrills("fixedLimit", "bringIn") },
  // ── draw ──
  { id: "27td", name: { ko: "2-7 트리플 드로우", en: "2-7 Triple Draw" }, short: "2-7 TD", family: "draw", priority: "P0", deck: "standard", holeCards: 5, draws: 3, use: "any", high: null, low: "27", betting: "FL", maxPlayers: 6, drills: drawDrills("fixedLimit", "drawShortage") },
  { id: "badugi", name: { ko: "바두기", en: "Badugi" }, short: "Badugi", family: "draw", priority: "P0", deck: "standard", holeCards: 4, draws: 3, use: "any", high: null, low: "badugi", betting: "FL", maxPlayers: 6, drills: drawDrills("fixedLimit", "drawShortage") },
  // ── P1 / P2 (defined so evaluators and mixes can use them; drills arrive with their packs) ──
  { id: "shortdeck", name: { ko: "숏덱 홀덤", en: "Short Deck Hold'em" }, short: "6+", family: "board", priority: "P1", deck: "short", holeCards: 2, board: HOLDEM_BOARD, use: "any", high: "shortDeck", low: null, betting: "NL", maxPlayers: 8, drills: drills("noLimit") },
  { id: "plo5", name: { ko: "5카드 PLO", en: "5-Card PLO" }, short: "PLO5", family: "board", priority: "P1", deck: "standard", holeCards: 5, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: null, betting: "PL", maxPlayers: 8, drills: drills("potLimit") },
  { id: "plo6", name: { ko: "6카드 PLO", en: "6-Card PLO" }, short: "PLO6", family: "board", priority: "P1", deck: "standard", holeCards: 6, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: null, betting: "PL", maxPlayers: 7, drills: drills("potLimit") },
  { id: "bigo", name: { ko: "빅 O", en: "Big O" }, short: "Big O", family: "board", priority: "P1", deck: "standard", holeCards: 5, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: "a5-8", betting: "PL", maxPlayers: 8, drills: drills("potLimit") },
  // Double board (user decision 2026-12-16): showdown and payout only; betting is the same as the one-board game.
  { id: "nlhedb", name: { ko: "더블보드 노리밋 홀덤", en: "Double Board No-Limit Hold'em" }, short: "NLH DB", family: "board", priority: "P1", deck: "standard", holeCards: 2, board: HOLDEM_BOARD, boards: 2, use: "any", high: "standard", low: null, betting: "NL", maxPlayers: 8, drills: ["showdown", "payout"] },
  { id: "plodb", name: { ko: "더블보드 팟 리밋 오마하", en: "Double Board Pot-Limit Omaha" }, short: "PLO DB", family: "board", priority: "P1", deck: "standard", holeCards: 4, board: HOLDEM_BOARD, boards: 2, use: "omaha", high: "standard", low: null, betting: "PL", maxPlayers: 8, drills: ["showdown", "payout"] },
  { id: "plo8db", name: { ko: "더블보드 팟 리밋 오마하 HI/LO", en: "Double Board Pot-Limit Omaha HI/LO" }, short: "PLO8 DB", family: "board", priority: "P1", deck: "standard", holeCards: 4, board: HOLDEM_BOARD, boards: 2, use: "omaha", high: "standard", low: "a5-8", betting: "PL", maxPlayers: 8, drills: ["showdown", "payout"] },
  { id: "27sd", name: { ko: "2-7 싱글 드로우", en: "2-7 Single Draw" }, short: "2-7 SD", family: "draw", priority: "P1", deck: "standard", holeCards: 5, draws: 1, use: "any", high: null, low: "27", betting: "NL", maxPlayers: 6, drills: drawDrills("noLimit") },
  // Split draw games (APT badeucey / badacey): half to the 2-7 or A-5 low, half to the best badugi of the five cards.
  { id: "badeucey", name: { ko: "바듀시", en: "Badeucey" }, short: "Badeucey", family: "draw", priority: "P2", deck: "standard", holeCards: 5, draws: 3, use: "any", high: null, low: "27", badugi: "badugiAceHigh", betting: "FL", maxPlayers: 6, drills: drawDrills("fixedLimit", "drawShortage") },
  { id: "badacey", name: { ko: "바데시", en: "Badacey" }, short: "Badacey", family: "draw", priority: "P2", deck: "standard", holeCards: 5, draws: 3, use: "any", high: null, low: "a5", badugi: "badugi", betting: "FL", maxPlayers: 6, drills: drawDrills("fixedLimit", "drawShortage") },
];

const byId = new Map(VARIANTS.map((v) => [v.id, v]));

export function getVariant(id: string): VariantSpec {
  const spec = byId.get(id);
  if (!spec) throw new Error(`Unknown variant: ${id}`);
  return spec;
}

/**
 * Drills that ask the same questions in several games: they live once, under the first game, and the
 * others link there. Today's mix and the exam still name the game they drew.
 */
const SHARED: Partial<Record<DrillId, Record<string, string>>> = {
  potLimit: { plo8: "plo", plo5: "plo", plo6: "plo", bigo: "plo" },
  noLimit: { shortdeck: "nlhe", "27sd": "nlhe" },
  fixedLimit: { stud8: "stud", badugi: "27td", badeucey: "27td", badacey: "27td" },
  drawShortage: { badeucey: "27td", badacey: "27td" },
};

/** The game whose page and record this game's drill uses (itself unless shared). */
export const drillHome = (variant: string, drill: string): string => SHARED[drill as DrillId]?.[variant] ?? variant;

/** Practices that are part of the showdown now (user decision 2026-12-30), and the games that had them: their old pages forward to it. */
export const MERGED: readonly { drill: string; variants: readonly string[] }[] = [
  { drill: "handName", variants: ["nlhe", "plo", "plo8", "shortdeck", "plo5", "plo6", "bigo"] },
  { drill: "lowCompare", variants: ["plo8", "stud8", "razz", "bigo"] },
];
export const mergedInto = (variant: string, drill: string): DrillId | null => (MERGED.some((m) => m.drill === drill && m.variants.includes(variant)) ? "showdown" : null);

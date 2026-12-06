import type { DrillId, VariantSpec } from "./spec";

const HOLDEM_BOARD = [3, 1, 1] as const;
const STUD_DEAL = { down: [2, 0, 0, 0, 1], up: [1, 1, 1, 1, 0] } as const;

/** Showdown first, then the variant's own drills, then the drills every game has. */
const drills = (...extra: DrillId[]): DrillId[] => ["showdown", ...extra, "handName", "sidePot", "payout", "showdownOrder"];

/** Every variant the app knows. P0 = first release (plan/01-product.md §3). */
export const VARIANTS: readonly VariantSpec[] = [
  // ── board games ──
  { id: "nlhe", name: { ko: "노리밋 홀덤", en: "No-Limit Hold'em" }, short: "NLHE", family: "board", priority: "P0", deck: "standard", holeCards: 2, board: HOLDEM_BOARD, use: "any", high: "standard", low: null, betting: "NL", maxPlayers: 9, drills: drills("noLimit") },
  { id: "plo", name: { ko: "팟 리밋 오마하", en: "Pot-Limit Omaha" }, short: "PLO", family: "board", priority: "P0", deck: "standard", holeCards: 4, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: null, betting: "PL", maxPlayers: 9, drills: drills("potLimit") },
  { id: "o8", name: { ko: "오마하 하이로", en: "Omaha Hi-Lo" }, short: "O8", family: "board", priority: "P0", deck: "standard", holeCards: 4, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: "a5-8", betting: "FL", maxPlayers: 9, drills: drills("lowCompare", "fixedLimit") },
  { id: "plo8", name: { ko: "팟 리밋 오마하 하이로", en: "Pot-Limit Omaha Hi-Lo" }, short: "PLO8", family: "board", priority: "P0", deck: "standard", holeCards: 4, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: "a5-8", betting: "PL", maxPlayers: 9, drills: drills("lowCompare", "potLimit") },
  // ── stud ──
  { id: "stud", name: { ko: "세븐 카드 스터드", en: "Seven Card Stud" }, short: "Stud", family: "stud", priority: "P0", deck: "standard", holeCards: 7, stud: STUD_DEAL, use: "any", high: "standard", low: null, betting: "FL", maxPlayers: 8, drills: drills("fixedLimit", "bringIn", "cardShortage") },
  { id: "stud8", name: { ko: "스터드 하이로", en: "Stud Hi-Lo" }, short: "Stud8", family: "stud", priority: "P0", deck: "standard", holeCards: 7, stud: STUD_DEAL, use: "any", high: "standard", low: "a5-8", betting: "FL", maxPlayers: 8, drills: drills("lowCompare", "fixedLimit", "bringIn", "cardShortage") },
  { id: "razz", name: { ko: "라즈", en: "Razz" }, short: "Razz", family: "stud", priority: "P0", deck: "standard", holeCards: 7, stud: STUD_DEAL, use: "any", high: null, low: "a5", betting: "FL", maxPlayers: 8, drills: drills("lowCompare", "fixedLimit", "bringIn", "cardShortage") },
  // ── draw ──
  { id: "27td", name: { ko: "2-7 트리플 드로우", en: "2-7 Triple Draw" }, short: "2-7 TD", family: "draw", priority: "P0", deck: "standard", holeCards: 5, draws: 3, use: "any", high: null, low: "27", betting: "FL", maxPlayers: 6, drills: drills("lowCompare", "fixedLimit") },
  { id: "badugi", name: { ko: "배두기", en: "Badugi" }, short: "Badugi", family: "draw", priority: "P0", deck: "standard", holeCards: 4, draws: 3, use: "any", high: null, low: "badugi", betting: "FL", maxPlayers: 6, drills: drills("lowCompare", "fixedLimit") },
  // ── P1 / P2 (defined so evaluators and mixes can use them; drills arrive with their packs) ──
  { id: "lhe", name: { ko: "리밋 홀덤", en: "Limit Hold'em" }, short: "LHE", family: "board", priority: "P1", deck: "standard", holeCards: 2, board: HOLDEM_BOARD, use: "any", high: "standard", low: null, betting: "FL", maxPlayers: 9, drills: drills("fixedLimit") },
  { id: "shortdeck", name: { ko: "숏덱 홀덤", en: "Short Deck Hold'em" }, short: "6+", family: "board", priority: "P1", deck: "short", holeCards: 2, board: HOLDEM_BOARD, use: "any", high: "shortDeck", low: null, betting: "NL", maxPlayers: 9, drills: drills("noLimit") },
  { id: "plo5", name: { ko: "5카드 PLO", en: "5-Card PLO" }, short: "PLO5", family: "board", priority: "P1", deck: "standard", holeCards: 5, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: null, betting: "PL", maxPlayers: 9, drills: drills("potLimit") },
  { id: "plo6", name: { ko: "6카드 PLO", en: "6-Card PLO" }, short: "PLO6", family: "board", priority: "P1", deck: "standard", holeCards: 6, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: null, betting: "PL", maxPlayers: 7, drills: drills("potLimit") },
  { id: "bigo", name: { ko: "빅 O", en: "Big O" }, short: "Big O", family: "board", priority: "P1", deck: "standard", holeCards: 5, board: HOLDEM_BOARD, use: "omaha", high: "standard", low: "a5-8", betting: "PL", maxPlayers: 9, drills: drills("lowCompare", "potLimit") },
  { id: "27sd", name: { ko: "2-7 싱글 드로우", en: "2-7 Single Draw" }, short: "2-7 SD", family: "draw", priority: "P1", deck: "standard", holeCards: 5, draws: 1, use: "any", high: null, low: "27", betting: "NL", maxPlayers: 6, drills: drills("lowCompare", "noLimit") },
  // Split draw games (APT badeucey / badacey): half to the 2-7 or A-5 low, half to the best badugi of the five cards.
  { id: "badeucey", name: { ko: "배드듀시", en: "Badeucey" }, short: "Badeucey", family: "draw", priority: "P2", deck: "standard", holeCards: 5, draws: 3, use: "any", high: null, low: "27", badugi: "badugiAceHigh", betting: "FL", maxPlayers: 6, drills: drills("lowCompare", "fixedLimit") },
  { id: "badacey", name: { ko: "배드에이시", en: "Badacey" }, short: "Badacey", family: "draw", priority: "P2", deck: "standard", holeCards: 5, draws: 3, use: "any", high: null, low: "a5", badugi: "badugi", betting: "FL", maxPlayers: 6, drills: drills("lowCompare", "fixedLimit") },
];

const byId = new Map(VARIANTS.map((v) => [v.id, v]));

export function getVariant(id: string): VariantSpec {
  const spec = byId.get(id);
  if (!spec) throw new Error(`Unknown variant: ${id}`);
  return spec;
}

export const P0_VARIANTS = VARIANTS.filter((v) => v.priority === "P0");

/** Mixed-game rotations (game order as dealt). */
export const MIXES = {
  horse: ["lhe", "o8", "razz", "stud", "stud8"],
  eightGame: ["27td", "lhe", "o8", "razz", "stud", "stud8", "nlhe", "plo"],
} as const satisfies Record<string, readonly string[]>;

/**
 * Independent reference ("oracle") hand evaluators used only by tests.
 *
 * These are written straight from the rules, favouring brute force and
 * readability over speed. They deliberately share no code with the
 * production evaluators so they can act as a second opinion.
 *
 * Every key returned here follows the same convention:
 *   compare two keys lexicographically, LARGER = BETTER, equal = tie.
 *
 * Card format: rank label (2..10, J, Q, K, A) followed by one suit letter
 * (S, H, D, C), e.g. "AS", "10H", "7D".
 */

export interface ParsedCard {
  label: string;
  suit: string;
  /** Rank with ace HIGH: 2..14. */
  high: number;
}

const RANK_VALUES: Record<string, number> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const SUITS = ["S", "H", "D", "C"];

export function parseCard(card: string): ParsedCard {
  const suit = card.slice(-1);
  const label = card.slice(0, -1);
  const high = RANK_VALUES[label];
  if (high === undefined || !SUITS.includes(suit)) {
    throw new Error(`Bad card: ${card}`);
  }
  return { label, suit, high };
}

/** Lexicographic comparison; positive if a is better. */
export function compareKeys(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

/** All k-element subsets of items (order preserved). */
export function combinations<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  const pick = (start: number, chosen: T[]) => {
    if (chosen.length === k) {
      out.push([...chosen]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      chosen.push(items[i]);
      pick(i + 1, chosen);
      chosen.pop();
    }
  };
  pick(0, []);
  return out;
}

/** All non-empty subsets of items. */
function allSubsets<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let k = 1; k <= items.length; k++) out.push(...combinations(items, k));
  return out;
}

function assertNoDuplicates(cards: string[]): void {
  if (new Set(cards).size !== cards.length) {
    throw new Error(`Duplicate cards: ${cards.join(" ")}`);
  }
}

/**
 * Values grouped for tie-breaking: sorted by group size descending, then by
 * value descending, with each value repeated as many times as it appears.
 * E.g. K K 4 4 9 -> [13, 13, 4, 4, 9]; 7 7 7 2 2 -> [7, 7, 7, 2, 2].
 */
function groupedDescending(values: number[]): number[] {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((x, y) => {
    if (y[1] !== x[1]) return y[1] - x[1];
    return y[0] - x[0];
  });
  const out: number[] = [];
  for (const [value, count] of groups) {
    for (let i = 0; i < count; i++) out.push(value);
  }
  return out;
}

/** Sorted multiset of group sizes, descending, e.g. full house -> [3, 2]. */
function groupShape(values: number[]): number[] {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.values()].sort((a, b) => b - a);
}

function sameShape(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

// ---------------------------------------------------------------------------
// Generic 5-card HIGH hand classification
// ---------------------------------------------------------------------------

type HighCategory =
  | "highCard"
  | "pair"
  | "twoPair"
  | "trips"
  | "straight"
  | "flush"
  | "fullHouse"
  | "quads"
  | "straightFlush";

interface HighClassification {
  category: HighCategory;
  /** Tie-break values within the category, always length 5, larger = better. */
  tiebreak: number[];
}

/**
 * Classify 5 cards as a high hand.
 * @param straights list of allowed straights, each as a sorted (ascending)
 *   list of 5 ace-high values, paired with the value of its "top" card used
 *   for ranking straights against each other.
 */
function classifyHigh(
  cards5: string[],
  straights: { values: number[]; top: number }[],
): HighClassification {
  if (cards5.length !== 5) throw new Error("Need exactly 5 cards");
  assertNoDuplicates(cards5);
  const parsed = cards5.map(parseCard);
  const values = parsed.map((c) => c.high);
  const isFlush = parsed.every((c) => c.suit === parsed[0].suit);

  const sortedAsc = [...values].sort((a, b) => a - b);
  let straightTop: number | null = null;
  for (const s of straights) {
    if (s.values.every((v, i) => v === sortedAsc[i])) straightTop = s.top;
  }

  const shape = groupShape(values);
  const grouped = groupedDescending(values);

  if (straightTop !== null && isFlush) {
    return { category: "straightFlush", tiebreak: [straightTop, 0, 0, 0, 0] };
  }
  if (sameShape(shape, [4, 1])) return { category: "quads", tiebreak: grouped };
  if (sameShape(shape, [3, 2])) return { category: "fullHouse", tiebreak: grouped };
  if (isFlush) return { category: "flush", tiebreak: grouped };
  if (straightTop !== null) {
    return { category: "straight", tiebreak: [straightTop, 0, 0, 0, 0] };
  }
  if (sameShape(shape, [3, 1, 1])) return { category: "trips", tiebreak: grouped };
  if (sameShape(shape, [2, 2, 1])) return { category: "twoPair", tiebreak: grouped };
  if (sameShape(shape, [2, 1, 1, 1])) return { category: "pair", tiebreak: grouped };
  return { category: "highCard", tiebreak: grouped };
}

/** Five consecutive ace-high values ending at `top`, e.g. 9 -> [5,6,7,8,9]. */
function run(top: number): number[] {
  return [top - 4, top - 3, top - 2, top - 1, top];
}

// ---------------------------------------------------------------------------
// 1. Short deck (6..A) high
// ---------------------------------------------------------------------------

export interface ShortDeckOpts {
  flushBeatsFullHouse: boolean;
  tripsBeatStraight: boolean;
}

/** Straights possible in a 6..A deck: A-6-7-8-9 (9-high) up to 10-J-Q-K-A. */
const SHORT_DECK_STRAIGHTS = [
  { values: [6, 7, 8, 9, 14], top: 9 },
  ...[10, 11, 12, 13, 14].map((top) => ({ values: run(top), top })),
];

function shortDeckOrder(opts: ShortDeckOpts): HighCategory[] {
  // Worst to best.
  const order: HighCategory[] = ["highCard", "pair", "twoPair"];
  if (opts.tripsBeatStraight) order.push("straight", "trips");
  else order.push("trips", "straight");
  if (opts.flushBeatsFullHouse) order.push("fullHouse", "flush");
  else order.push("flush", "fullHouse");
  order.push("quads", "straightFlush");
  return order;
}

export function shortDeckKey(cards5: string[], opts: ShortDeckOpts): number[] {
  for (const c of cards5) {
    const v = parseCard(c).high;
    if (v < 6) throw new Error(`Card not in short deck: ${c}`);
  }
  const { category, tiebreak } = classifyHigh(cards5, SHORT_DECK_STRAIGHTS);
  const categoryRank = shortDeckOrder(opts).indexOf(category);
  return [categoryRank, ...tiebreak];
}

export function bestShortDeck(
  cards: string[],
  opts: ShortDeckOpts,
): { key: number[]; cards: string[] } {
  if (cards.length < 5 || cards.length > 7) throw new Error("Need 5..7 cards");
  assertNoDuplicates(cards);
  let best: { key: number[]; cards: string[] } | null = null;
  for (const combo of combinations(cards, 5)) {
    const key = shortDeckKey(combo, opts);
    if (best === null || compareKeys(key, best.key) > 0) best = { key, cards: combo };
  }
  return best!;
}

// ---------------------------------------------------------------------------
// 2. Deuce-to-seven lowball
// ---------------------------------------------------------------------------

/** Standard-deck straights with the ace ONLY high: 2-3-4-5-6 .. 10-J-Q-K-A. */
const ACE_HIGH_ONLY_STRAIGHTS = [6, 7, 8, 9, 10, 11, 12, 13, 14].map((top) => ({
  values: run(top),
  top,
}));

const STANDARD_ORDER: HighCategory[] = [
  "highCard",
  "pair",
  "twoPair",
  "trips",
  "straight",
  "flush",
  "fullHouse",
  "quads",
  "straightFlush",
];

/**
 * 2-7 lowball: the best low is the worst ordinary high hand (ace high only,
 * no wheel). So compute the ordinary high key and negate every entry.
 */
export function low27Key(cards5: string[]): number[] {
  const { category, tiebreak } = classifyHigh(cards5, ACE_HIGH_ONLY_STRAIGHTS);
  const highKey = [STANDARD_ORDER.indexOf(category), ...tiebreak];
  return highKey.map((x) => -x);
}

// ---------------------------------------------------------------------------
// 3. Badugi
// ---------------------------------------------------------------------------

const BADUGI_KEY_LENGTH = 5; // count + up to 4 card values

export function badugiKey(
  cards: string[],
  aceHigh: boolean,
): { key: number[]; used: string[] } {
  if (cards.length !== 4 && cards.length !== 5) throw new Error("Need 4 or 5 cards");
  assertNoDuplicates(cards);
  const value = (c: string) => {
    const v = parseCard(c).high;
    return v === 14 && !aceHigh ? 1 : v;
  };

  let best: { key: number[]; used: string[] } | null = null;
  for (const subset of allSubsets(cards)) {
    const ranks = subset.map(value);
    const suits = subset.map((c) => parseCard(c).suit);
    if (new Set(ranks).size !== subset.length) continue;
    if (new Set(suits).size !== subset.length) continue;
    // Usable badugi subset. More cards better; then highest card lower better.
    const desc = [...ranks].sort((a, b) => b - a);
    const key = [subset.length, ...desc.map((v) => -v)];
    while (key.length < BADUGI_KEY_LENGTH) key.push(0);
    if (best === null || compareKeys(key, best.key) > 0) best = { key, used: subset };
  }
  return best!;
}

// ---------------------------------------------------------------------------
// 4. Ace-to-five lowball (Razz / 8-or-better low)
// ---------------------------------------------------------------------------

/** Group shapes from best (index 0) to worst for A-5 low. */
const A5_SHAPES_BEST_FIRST: number[][] = [
  [1, 1, 1, 1, 1],
  [2, 1, 1, 1],
  [2, 2, 1],
  [3, 1, 1],
  [3, 2],
  [4, 1],
];

export function lowA5Key(cards5: string[], qualifier8: boolean): number[] | null {
  if (cards5.length !== 5) throw new Error("Need exactly 5 cards");
  assertNoDuplicates(cards5);
  const values = cards5.map((c) => {
    const v = parseCard(c).high;
    return v === 14 ? 1 : v;
  });
  const shape = groupShape(values);
  if (qualifier8) {
    if (shape.length !== 5) return null;
    if (values.some((v) => v > 8)) return null;
  }
  const shapeIndex = A5_SHAPES_BEST_FIRST.findIndex((s) => sameShape(s, shape));
  if (shapeIndex < 0) throw new Error("Impossible shape");
  const shapeScore = A5_SHAPES_BEST_FIRST.length - 1 - shapeIndex;
  // Larger groups first, within same group size higher value first; lower = better.
  return [shapeScore, ...groupedDescending(values).map((v) => -v)];
}

export function bestLowA5(cards: string[], qualifier8: boolean): number[] | null {
  if (cards.length < 5 || cards.length > 7) throw new Error("Need 5..7 cards");
  assertNoDuplicates(cards);
  let best: number[] | null = null;
  for (const combo of combinations(cards, 5)) {
    const key = lowA5Key(combo, qualifier8);
    if (key === null) continue;
    if (best === null || compareKeys(key, best) > 0) best = key;
  }
  return best;
}

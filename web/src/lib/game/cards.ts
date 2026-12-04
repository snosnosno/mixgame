/**
 * Card primitives. Cards are strings like "AS", "10H", "7D", "QC"
 * (rank + suit letter), the same format the Flutter app used.
 */

export type Suit = "S" | "H" | "D" | "C";

/** Rank index: 0 = two ... 12 = ace (same order as the Flutter Rank enum). */
export type RankIndex = number;

export interface Card {
  rank: RankIndex;
  suit: Suit;
}

export const RANK_LABELS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;
export const ACE = 12;
export const FIVE = 3;

export const SUITS: Suit[] = ["S", "H", "D", "C"];

export const SUIT_SYMBOLS: Record<Suit, string> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
};

export const FULL_DECK: readonly string[] = SUITS.flatMap((suit) =>
  ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"].map((r) => `${r}${suit}`),
);

const cache = new Map<string, Card>();

export function parseCard(code: string): Card {
  const hit = cache.get(code);
  if (hit) return hit;
  if (code.length < 2) throw new Error(`Invalid card: ${code}`);
  const rankStr = code.slice(0, -1);
  const suit = code.slice(-1) as Suit;
  if (!SUITS.includes(suit)) throw new Error(`Invalid suit: ${code}`);
  const rank = RANK_LABELS.indexOf(rankStr as (typeof RANK_LABELS)[number]);
  if (rank < 0) throw new Error(`Invalid rank: ${code}`);
  const card = { rank, suit };
  cache.set(code, card);
  return card;
}

export function isRed(code: string): boolean {
  const suit = code.slice(-1);
  return suit === "H" || suit === "D";
}

export function rankLabel(code: string): string {
  return code.slice(0, -1);
}

export function suitSymbol(code: string): string {
  return SUIT_SYMBOLS[code.slice(-1) as Suit];
}

/** "AS" -> "A♠" */
export function prettyCard(code: string): string {
  return `${rankLabel(code)}${suitSymbol(code)}`;
}

/** Cards sorted high to low, pretty-printed: "A♠ K♠ Q♥ 7♦ 2♣" */
export function describeCards(codes: string[]): string {
  return [...codes]
    .sort((a, b) => parseCard(b).rank - parseCard(a).rank)
    .map(prettyCard)
    .join(" ");
}

export type Rng = () => number;

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface Deal {
  board: string[];
  hands: string[][];
}

/** Deals 5 community cards and 4 hole cards to each player (PLO). */
export function dealPLO(numberOfPlayers: number, rng: Rng = Math.random): Deal {
  const deck = shuffle(FULL_DECK, rng);
  const board = deck.slice(0, 5);
  const hands = Array.from({ length: numberOfPlayers }, (_, i) => deck.slice(5 + i * 4, 5 + (i + 1) * 4));
  return { board, hands };
}

/** All r-element combinations of items, in order. */
export function combinations<T>(items: readonly T[], r: number): T[][] {
  if (r === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i <= items.length - r; i++) {
    for (const tail of combinations(items.slice(i + 1), r - 1)) {
      out.push([items[i], ...tail]);
    }
  }
  return out;
}

/**
 * Every legal 5-card PLO hand: exactly 2 hole cards + exactly 3 board cards.
 * 4 hole cards and 5 board cards give 6 x 10 = 60 hands.
 */
export function ploHands(hole: readonly string[], board: readonly string[]): string[][] {
  const holePairs = combinations(hole, 2);
  const boardTriples = combinations(board, 3);
  const out: string[][] = [];
  for (const h of holePairs) for (const b of boardTriples) out.push([...h, ...b]);
  return out;
}

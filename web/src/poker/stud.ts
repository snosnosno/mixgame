import { ACE, parseCard, SUIT_ORDER } from "./core/cards";
import type { Side } from "./showdown";

/**
 * Stud helpers (06-house-rules, stud family). Suits rank clubs < diamonds < hearts < spades.
 * A stud hand is kept in deal order: down, down, up (door card), up, up, up, down.
 */
export const STUD_DOWN = [0, 1, 6] as const;
export const STUD_UP = [2, 3, 4, 5] as const;

/** The face-up cards of a stud hand dealt so far (3rd street = 1 up card … 6th/7th = 4). */
export const upCards = (hand: readonly string[]) => STUD_UP.filter((i) => i < hand.length).map((i) => hand[i]);
export const isDownCard = (index: number) => (STUD_DOWN as readonly number[]).includes(index);

/** Card value for "highest card, suit included": rank first, then suit. aceLow for razz (A is the lowest). */
export function cardValue(code: string, aceLow = false): number {
  const { rank, suit } = parseCard(code);
  const r = aceLow && rank === ACE ? -1 : rank;
  return r * 4 + SUIT_ORDER.indexOf(suit);
}

/** Highest card of a set of cards, suit included. */
export const highestCard = (cards: readonly string[], aceLow = false) =>
  cards.reduce((best, c) => (cardValue(c, aceLow) > cardValue(best, aceLow) ? c : best));

/**
 * Odd-chip order in stud (06 §2): among the winners of a half, the player whose winning five holds
 * the highest card (suit included) gets the odd chip first.
 */
export function studOddChipOrder(side: Side): number[] {
  const aceLow = side.half === "low";
  const top = (p: number) => {
    const h = side.perPlayer[p];
    return h ? cardValue(highestCard(h.cards, aceLow), aceLow) : -Infinity;
  };
  return [...side.winners].sort((a, b) => top(b) - top(a));
}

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
 * Who gets an odd chip first among the tied winners of a stud half (06 §2). Tied fives match rank for
 * rank, so the suit of the top card settles it: a high half goes to the higher suit, a low half (razz,
 * the stud8 low; A is the lowest card) to the lower one.
 */
export function oddChipByCard(winners: readonly number[], five: (seat: number) => readonly string[], low: boolean): number[] {
  const top = (seat: number) => cardValue(highestCard(five(seat), low), low);
  return [...winners].sort((a, b) => (low ? top(a) - top(b) : top(b) - top(a)));
}

/** oddChipByCard for a judged side. */
export const studOddChipOrder = (side: Side): number[] => oddChipByCard(side.winners, (p) => side.perPlayer[p]!.cards, side.half === "low");

// ── Who acts first (06-house-rules, stud family; APT 7-Card Stud / Razz pages) ──

/** Stud and Stud8 play the high hand showing; razz plays the low (A is the lowest card). */
export type StudDirection = "high" | "low";
export const studDirection = (low: boolean, high: boolean): StudDirection => (high ? "high" : low ? "low" : "high");

/** Pairs, trips and quads among the face-up cards; straights and flushes showing do not count. */
export enum ShowingKind {
  HighCard = 0,
  Pair = 1,
  TwoPair = 2,
  Trips = 3,
  Quads = 4,
}

export interface Showing {
  kind: ShowingKind;
  /** Ranks by group (bigger groups first, then higher; razz: A = 0, so lower is better there). */
  ranks: number[];
}

const rankOf = (code: string, aceLow: boolean) => {
  const { rank } = parseCard(code);
  return aceLow && rank === ACE ? -1 : rank;
};

/** The face-up hand as a dealer reads it: pair, two pair … or high cards. */
export function showing(up: readonly string[], aceLow = false): Showing {
  const counts = new Map<number, number>();
  for (const c of up) counts.set(rankOf(c, aceLow), (counts.get(rankOf(c, aceLow)) ?? 0) + 1);
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const sizes = groups.map(([, n]) => n);
  const kind =
    sizes[0] === 4 ? ShowingKind.Quads : sizes[0] === 3 ? ShowingKind.Trips : sizes[0] === 2 && sizes[1] === 2 ? ShowingKind.TwoPair : sizes[0] === 2 ? ShowingKind.Pair : ShowingKind.HighCard;
  return { kind, ranks: groups.map(([r]) => r) };
}

/** > 0 when a shows the better hand: high plays the bigger hand, low (razz) the smaller unpaired one. */
export function compareShowing(a: Showing, b: Showing, dir: StudDirection): number {
  const sign = dir === "high" ? 1 : -1;
  if (a.kind !== b.kind) return sign * (a.kind - b.kind);
  for (let i = 0; i < Math.max(a.ranks.length, b.ranks.length); i++) {
    const d = (a.ranks[i] ?? -2) - (b.ranks[i] ?? -2);
    if (d !== 0) return sign * d;
  }
  return 0;
}

export interface FirstToAct {
  /** The seat that brings in (3rd street) or acts first (4th street on). */
  seat: number;
  /** "bringIn" on 3rd street, "showing" after. */
  reason: "bringIn" | "showing";
  /** Seats level before suits were looked at (the seat itself included); one seat means no tie. */
  tied: number[];
  /** The card whose suit settled it (the seat's own). */
  card: string;
}

/**
 * Who acts first on this street. `up` holds each seat's face-up cards (null = folded).
 * 3rd street, one card each: stud brings in the lowest door card, a tie going to the lower suit
 * (clubs); razz brings in the highest door card (A is low). APT does not say how razz breaks a
 * tie here: the mirror of stud is taken (the higher suit brings in).
 * 4th street on: the best hand showing acts first, a tie going to the highest card by suit;
 * razz: the lowest hand showing, a tie going to the lowest card by suit.
 */
export function firstToAct(up: readonly (readonly string[] | null)[], dir: StudDirection): FirstToAct {
  const live = up.flatMap((cards, seat) => (cards && cards.length > 0 ? [{ seat, cards }] : []));
  if (live.length === 0) throw new Error("No live seats");
  const aceLow = dir === "low";
  if (live[0].cards.length === 1) {
    // Stud: the worst door card for high is the lowest; razz: the highest.
    const worse = (a: string, b: string) => (dir === "high" ? cardValue(a) < cardValue(b) : cardValue(a, true) > cardValue(b, true));
    const pick = live.reduce((best, x) => (worse(x.cards[0], best.cards[0]) ? x : best));
    const r = rankOf(pick.cards[0], aceLow);
    return { seat: pick.seat, reason: "bringIn", tied: live.filter((x) => rankOf(x.cards[0], aceLow) === r).map((x) => x.seat), card: pick.cards[0] };
  }
  const shows = live.map((x) => ({ ...x, show: showing(x.cards, aceLow) }));
  const top = shows.reduce((best, x) => (compareShowing(x.show, best.show, dir) > 0 ? x : best));
  const tied = shows.filter((x) => compareShowing(x.show, top.show, dir) === 0);
  // Highest card by suit (stud) or lowest card by suit (razz) among the tied hands.
  const key = (cards: readonly string[]) => (dir === "high" ? cardValue(highestCard(cards)) : -cardValue(lowestCard(cards, true), true));
  const pick = tied.reduce((best, x) => (key(x.cards) > key(best.cards) ? x : best));
  return { seat: pick.seat, reason: "showing", tied: tied.map((x) => x.seat), card: dir === "high" ? highestCard(pick.cards) : lowestCard(pick.cards, true) };
}

/** Lowest card of a set of cards, suit included. */
export const lowestCard = (cards: readonly string[], aceLow = false) =>
  cards.reduce((best, c) => (cardValue(c, aceLow) < cardValue(best, aceLow) ? c : best));

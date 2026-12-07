import { FULL_DECK, shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Running out of cards in stud (APT 7-Card Stud, "Additional Stud Rule"; 06-house-rules):
 * before 7th street the dealer checks the stub. Enough for a burn and a card each → deal as usual.
 * Not enough → scramble the stub with the burn cards, burn one, deal. Still not enough → burn one
 * and turn a single community card that every player shares.
 * Folded hands are dead and never go back into play; only the stub and the burns are used.
 */
export type ShortageAction = "normal" | "scramble" | "muck" | "community";
/** "muck" (scramble the folded cards back in too) is never right: it is there because it is the usual mistake. */
export const SHORTAGE_ACTIONS: readonly ShortageAction[] = ["normal", "scramble", "muck", "community"];
/** The answers a hand can actually have. */
export const SHORTAGE_ANSWERS: readonly ShortageAction[] = ["normal", "scramble", "community"];

export const DECK_SIZE = 52;
/** 4th, 5th and 6th street are each dealt after a burn; 3rd street is dealt without one. */
export const BURNS_BEFORE_7TH = 3;

/** A seat as the dealer sees it before 7th street. */
export interface ShortageSeat {
  /** Cards dealt to this seat, in order (stud: down, down, up, then up on 4th–6th). */
  cards: string[];
  /** Street index (1 = 4th … 4 = 7th) before which the seat folded; null = still in. */
  foldedBefore: number | null;
}

export interface ShortageQuestion {
  variant: string;
  /** The table: who is still in with which cards; folded hands are in the muck. */
  seats: ShortageSeat[];
  /** Cards in the muck (every card of the folded hands). */
  muck: number;
  /** Players dealt in on 3rd street, then still in on 4th, 5th, 6th and 7th street. */
  live: [number, number, number, number, number];
  /** Cards dealt to players so far (3 each on 3rd, then 1 per live player on 4th–6th). */
  dealt: number;
  burns: number;
  stub: number;
  /** For "scramble": the stub plus the burns, less the new burn. */
  scrambled: number;
  answer: ShortageAction;
}

export interface ShortageAnswer {
  pick: ShortageAction | null;
}

export const MIN_SHORTAGE_PLAYERS = 7;
export const MAX_SHORTAGE_PLAYERS = 8;
const TRIES = 200;

export const cardShortageDrill: DrillDefinition<ShortageQuestion> = {
  id: "cardShortage",
  supports: (spec) => spec.family === "stud" && spec.drills.includes("cardShortage"),
  // Stud tables seat 7, but the drill also offers 8 handed: only there can the stub run out so far
  // that 7th street goes to one community card.
  playerRange: () => [MIN_SHORTAGE_PLAYERS, MAX_SHORTAGE_PLAYERS],
  generate: (spec, rng, opts) => generateShortage(spec, rng, opts),
};

/** The dealer's count before 7th street. */
export function judgeShortage(live: ShortageQuestion["live"]): Omit<ShortageQuestion, "variant" | "live" | "seats" | "muck"> {
  const [p3, p4, p5, p6, p7] = live;
  const dealt = 3 * p3 + p4 + p5 + p6;
  const burns = BURNS_BEFORE_7TH;
  const stub = DECK_SIZE - dealt - burns;
  const scrambled = stub + burns - 1;
  const answer: ShortageAction = stub - 1 >= p7 ? "normal" : scrambled >= p7 ? "scramble" : "community";
  return { dealt, burns, stub, scrambled, answer };
}

/** Players fold street by street (each with `foldChance`), at least two reach 7th street. */
function dealLive(rng: Rng, players: number, foldChance: number): ShortageQuestion["live"] {
  const live = [players];
  for (let s = 1; s < 5; s++) {
    let n = live[s - 1];
    const start = n;
    for (let p = 0; p < start; p++) if (n > 2 && rng() < foldChance) n--;
    live.push(n);
  }
  return live as ShortageQuestion["live"];
}

/**
 * Each answer that can happen at this table comes up about as often as the others. Seven players
 * never need a community card (stub + burns covers them), so it is only dealt at eight.
 */
export function generateShortage(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">): ShortageQuestion {
  const possible = players >= 8 ? SHORTAGE_ANSWERS : SHORTAGE_ANSWERS.slice(0, 2);
  const want = possible[Math.floor(rng() * possible.length)];
  // Few folds make a shortage; a community card needs (almost) nobody folding.
  const foldChance = want === "community" ? 0.01 : want === "scramble" ? 0.05 : 0.2;
  let live = dealLive(rng, players, foldChance);
  for (let i = 1; i < TRIES && judgeShortage(live).answer !== want; i++) live = dealLive(rng, players, foldChance);
  const seats = dealSeats(rng, live);
  const muck = seats.reduce((n, s) => n + (s.foldedBefore === null ? 0 : s.cards.length), 0);
  return { variant: spec.id, live, seats, muck, ...judgeShortage(live) };
}

/**
 * Real cards for the table: 3rd street to everyone, then before each later street the players who
 * fold are picked at random and the rest get a card (the burns come off the same deck).
 */
export function dealSeats(rng: Rng, live: ShortageQuestion["live"]): ShortageSeat[] {
  const deck = shuffle(FULL_DECK, rng);
  const seats: ShortageSeat[] = Array.from({ length: live[0] }, () => ({ cards: [], foldedBefore: null }));
  for (let k = 0; k < 3; k++) for (const s of seats) s.cards.push(deck.pop()!);
  for (let street = 1; street < 5; street++) {
    const inHand = seats.filter((s) => s.foldedBefore === null);
    for (const s of shuffle(inHand, rng).slice(0, inHand.length - live[street])) s.foldedBefore = street;
    if (street === 4) break;
    deck.pop(); // burn
    for (const s of seats) if (s.foldedBefore === null) s.cards.push(deck.pop()!);
  }
  return seats;
}

export const startShortage = (): ShortageAnswer => ({ pick: null });
export const shortagePoints = (q: ShortageQuestion, a: ShortageAnswer) => (a.pick === q.answer ? 1 : 0);

/** The street a seat folded on (0 = 3rd street): the betting round before the card it never got. */
export const foldedOn = (seat: ShortageSeat) => (seat.foldedBefore === null ? null : seat.foldedBefore - 1);

/** 7th street on this table: what goes where once the dealer acts. */
export interface SeventhStreet {
  /** Cards the dealer deals from after the burn (stub, or stub + burns scrambled). */
  pool: number;
  /** One down card each, or none when a community card is turned. */
  eachGetsOne: boolean;
  community: boolean;
  /** Cards left in the dealer's hand afterwards. */
  left: number;
}

export function seventhStreet(q: Pick<ShortageQuestion, "answer" | "stub" | "scrambled" | "live">): SeventhStreet {
  const p7 = q.live[4];
  if (q.answer === "normal") return { pool: q.stub - 1, eachGetsOne: true, community: false, left: q.stub - 1 - p7 };
  if (q.answer === "scramble") return { pool: q.scrambled, eachGetsOne: true, community: false, left: q.scrambled - p7 };
  return { pool: q.scrambled, eachGetsOne: false, community: true, left: q.scrambled - 1 };
}

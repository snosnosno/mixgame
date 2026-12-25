import type { DeckKind } from "../core/cards";

/** A poker game described as data; drills read only this (plan/02-architecture.md §4). */
export type Family = "board" | "stud" | "draw";
export type Betting = "NL" | "PL" | "FL";
export type HighRule = "standard" | "shortDeck";
/** a5-8: A-5 low, 8-or-better. a5: A-5 low, no qualifier (razz). 27: deuce-to-seven. badugi / badugiAceHigh. */
export type LowRule = "a5-8" | "a5" | "27" | "badugi" | "badugiAceHigh";
/** The badugi half of a split draw game: badacey aces low, badeucey aces high (06-house-rules §3). */
export type BadugiRule = "badugi" | "badugiAceHigh";
export type Priority = "P0" | "P1" | "P2";

export type DrillId =
  | "showdown"
  | "lowCompare"
  | "handName"
  | "potLimit"
  | "noLimit"
  | "fixedLimit"
  | "sidePot"
  | "payout"
  | "showdownOrder"
  | "bringIn"
  | "drawShortage"
  | "allInHand";

export interface VariantSpec {
  id: string;
  name: { ko: string; en: string };
  /** Short label for chips/tags, e.g. "PLO", "PLO8", "2-7 TD". */
  short: string;
  family: Family;
  priority: Priority;
  deck: DeckKind;
  /** Private cards per player: hold'em 2, PLO 4, stud 7 (3 down + 4 up), 2-7 draw 5, badugi 4. */
  holeCards: number;
  /** Community cards revealed per street, hold'em [3, 1, 1]. */
  board?: readonly number[];
  /** Double board: two boards dealt the same way; each takes half the pot (06-house-rules §2). */
  boards?: 2;
  /** Stud deal per street (3rd..7th). */
  stud?: { down: readonly number[]; up: readonly number[] };
  /** Number of draws (triple draw 3, single draw 1). */
  draws?: number;
  /** "omaha" = exactly 2 hole + 3 board; "any" = best 5 of all available (badugi: best of its cards). */
  use: "omaha" | "any";
  high: HighRule | null;
  low: LowRule | null;
  /** Split draw games (badeucey, badacey): the pot's other half goes to the best badugi of the hand. */
  badugi?: BadugiRule;
  betting: Betting;
  maxPlayers: number;
  drills: readonly DrillId[];
}

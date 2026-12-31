import type { ChipStack } from "@/drills/payout/payout";
import { BOARD_STEP, CARD, JUMBO } from "../layout";
import type { Vec } from "../pitch";

/** A card that lies face down. */
export const DOWN = "";

/** What lies on the table in a question about a betting round or a draw: the players sit round it. */
export interface Round {
  /** The seat with the dealer button; none in stud. */
  button?: number;
  /** Chips in front of each seat. */
  bets: readonly number[];
  /** Cards in a full hand of the game. */
  holeCards: number;
  /** The stub, spread face down to be counted. */
  stub: number;
  burns: number;
  muck: number;
  /** What was bet in earlier rounds lies in the middle. */
  pot?: number;
  /** Seats whose chips are not part of the question now: they stand back. */
  dim?: readonly number[];
  /** Only to be looked at: no names stand at the seats. */
  plain?: boolean;
}

/** A pot being cut into stacks and pushed to its winners: no cards, the players close round the chips. */
export interface PotCut {
  players: number;
  button: number;
  /** The colours the pot is made of, biggest first: each keeps its place when its chips are gone. */
  colours: readonly number[];
  pot: readonly ChipStack[];
  /** The dealer's stacks in front of the pot. */
  stacks: readonly (readonly ChipStack[])[];
  /** What each seat has been pushed. */
  paid: readonly (readonly ChipStack[])[];
}

/** Chips put out by a player, each to be read: those that were out, those taken back, and the new ones. */
export interface ChipsClose {
  prior: readonly number[];
  pulled: readonly number[];
  added: readonly number[];
}

/** The cards of a question: a hand for each seat (null: folded), and the boards. */
export interface QuizCards {
  hands: readonly (readonly string[] | null)[];
  boards: readonly (readonly string[])[];
  /** Seven cards: down 2, up 4, down 1, a little apart. */
  stud: boolean;
  /** Without it the hands lie in rows, as big as they can be. */
  round?: Round;
  potCut?: PotCut;
  close?: ChipsClose;
}

/** Where the middle of each card lies on the cloth, in cm from the middle of the table (z grows towards the dealer). A folded seat keeps the room of a hand. */
export interface Spread {
  hands: Vec[][];
  boards: Vec[][];
}

/** From one row of hands to the next: a card, and room for the player's name. */
const ROW = 13.2;
/** Seven stud hands one under the other move closer, to stay on the cloth. */
const DEEPEST = 88;
const BOARD_ROW = 10.4;
/** Between hands side by side, and between two boards. */
const GAP = 1.6;
/** Of a card under another at least its index stays in sight; at most the cards lie side by side. */
const STEP = { min: JUMBO, max: CARD.w + 0.35 };
/** How much it is worth to lay the cards side by side instead of bigger: less with the big indexes of stud, which stay in sight anyway. */
const OPEN = { plain: 0.35, jumbo: 0.2 };
/** Room between the down and up cards of a stud hand, and after which cards it comes. */
const STUD = { gap: 0.9, after: [2, 6] };
/** The far cards are seen at this slant: a cm of depth takes less of the screen than a cm of width. */
const SLANT = 0.92;

const breaks = (stud: boolean, k: number) => (stud ? STUD.after.filter((n) => k >= n).length * STUD.gap : 0);
const span = (n: number, step: number, stud: boolean) => (n - 1) * step + breaks(stud, n - 1) + CARD.w;
const line = (n: number, mid: number, z: number, step: number, stud = false): Vec[] => Array.from({ length: n }, (_, k) => ({ x: mid - span(n, step, stud) / 2 + CARD.w / 2 + k * step + breaks(stud, k), z }));

/**
 * Hands in rows in the order of the seats, seat 1 at the dealer's far left, and the board in front of the dealer:
 * as many in a row, and as wide open, as makes the cards biggest on a screen of this shape (width / height).
 */
export function spread({ hands, boards, stud }: QuizCards, aspect: number): Spread {
  const cards = Math.max(...hands.map((h) => h?.length ?? 0));
  const row = boards.length === 0 ? 0 : span(boards[0].length, BOARD_STEP, false);
  const least = span(cards, STEP.min, stud) + GAP;
  const open = stud ? OPEN.jumbo : OPEN.plain;
  const plans = Array.from({ length: hands.length }, (_, i) => i + 1).flatMap((per) =>
    (boards.length === 2 ? [1, 2] : [1]).map((side) => {
      const rows = Math.ceil(hands.length / per);
      const pitch = Math.min(ROW, (DEEPEST - Math.ceil(boards.length / side) * BOARD_ROW) / rows);
      const depth = rows * pitch + Math.ceil(boards.length / side) * BOARD_ROW;
      const boardWidth = side * row + (side - 1) * GAP * 2;
      const room = Math.max(aspect * depth * SLANT, boardWidth, per * least) / per - GAP;
      const step = Math.min(STEP.max, (room - CARD.w - breaks(stud, cards - 1)) / Math.max(cards - 1, 1));
      const width = Math.max(boardWidth, per * (span(cards, step, stud) + GAP));
      const scale = Math.min(aspect / width, 1 / (depth * SLANT));
      return { per, side, rows, pitch, depth, step, score: scale * (1 - open + (open * step) / STEP.max) };
    }),
  );
  const best = plans.reduce((a, b) => (b.score > a.score + 1e-9 ? b : a));
  const cell = span(cards, best.step, stud) + GAP;
  const top = -best.depth / 2;
  return {
    hands: hands.map((h, seat) => {
      const r = Math.floor(seat / best.per);
      const inRow = Math.min(best.per, hands.length - r * best.per);
      return line(h?.length ?? cards, ((seat % best.per) - (inRow - 1) / 2) * cell, top + (r + 0.5) * best.pitch + (best.pitch - CARD.h) / 2, best.step, stud);
    }),
    boards: boards.map((b, i) => {
      const mid = best.side === 2 ? (i - 0.5) * (row + GAP * 2) : 0;
      return line(b.length, mid, top + best.rows * best.pitch + (best.side === 2 ? 0.5 : i + 0.5) * BOARD_ROW + 0.4, BOARD_STEP);
    }),
  };
}

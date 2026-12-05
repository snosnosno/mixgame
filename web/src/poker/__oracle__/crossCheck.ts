/**
 * Shared helpers for the oracle cross-checks (ADR-0004): seeded random deals, handranker
 * adapters and a pairwise comparison that fails with the seed and the cards.
 * We compare the full pairwise order of players (who beats whom, who ties), not just the winner.
 * Scale up with ORACLE_SCALE=10 npm test (or ORACLE_ROUNDS=n for every game).
 */
import Ranker from "handranker";
import { expect } from "vitest";
import { deckFor, shuffle } from "../core/cards";
import { createRng } from "../core/rng";
import { compareScore } from "../eval/score";
import type { Side } from "../showdown";
import { getVariant } from "../variants/registry";

/**
 * Deals per game: the per-game default (sized so CI stays fast; handranker is slow on Omaha)
 * times ORACLE_SCALE, or ORACLE_ROUNDS for every game.
 */
export function rounds(base: number): number {
  if (process.env.ORACLE_ROUNDS) return Number(process.env.ORACLE_ROUNDS);
  return Math.round(base * Number(process.env.ORACLE_SCALE ?? 1));
}

/** "10H" → "Th", "AS" → "As" (handranker format). */
export const toHR = (c: string) => `${c.slice(0, -1) === "10" ? "T" : c.slice(0, -1)}${c.slice(-1).toLowerCase()}`;

export interface OracleDeal {
  seed: string;
  hands: string[][];
  board: string[];
}

export function deal(variantId: string, round: number): OracleDeal {
  const spec = getVariant(variantId);
  const seed = `${variantId}-${round}`;
  const rng = createRng(seed);
  const deck = shuffle(deckFor(spec.deck), rng);
  const players = 2 + Math.floor(rng() * (Math.min(spec.maxPlayers, 6) - 1));
  const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const board = deck.slice(0, boardCount);
  const hands = Array.from({ length: players }, (_, i) => deck.slice(boardCount + i * spec.holeCards, boardCount + (i + 1) * spec.holeCards));
  return { seed, hands, board };
}

/** Group index per player (0 = best) from handranker's grouped output. */
export function hrRanks(groups: { id: number }[][] | false, players: number): (number | null)[] {
  const out: (number | null)[] = Array(players).fill(null);
  if (!groups) return out;
  groups.forEach((g, rank) => g.forEach((hand) => (out[hand.id] = rank)));
  return out;
}

/** Sign of "a is better than b" from group ranks (null = no hand, e.g. no qualifying low). */
export function signFromRanks(ranks: (number | null)[], a: number, b: number): number {
  const ra = ranks[a];
  const rb = ranks[b];
  if (ra === null && rb === null) return 0;
  if (ra === null) return -1;
  if (rb === null) return 1;
  return Math.sign(rb - ra);
}

function signFromSide(side: Side, a: number, b: number): number {
  const ha = side.perPlayer[a];
  const hb = side.perPlayer[b];
  if (!ha && !hb) return 0;
  if (!ha) return -1;
  if (!hb) return 1;
  return Math.sign(compareScore(ha.score, hb.score));
}

export function expectSameOrder(d: OracleDeal, side: Side, oracleSign: (a: number, b: number) => number, label: string) {
  for (let a = 0; a < d.hands.length; a++) {
    for (let b = a + 1; b < d.hands.length; b++) {
      const ours = signFromSide(side, a, b);
      const theirs = oracleSign(a, b);
      if (ours !== theirs) {
        const detail = `${label} seed=${d.seed} board=[${d.board.join(" ")}] P${a}=[${d.hands[a].join(" ")}] P${b}=[${d.hands[b].join(" ")}] ours=${ours} oracle=${theirs}`;
        expect.fail(detail);
      }
    }
  }
}

export function hrOrder(d: OracleDeal, gameType: string) {
  return Ranker.orderHands(
    d.hands.map((cards, id) => ({ id, cards: cards.map(toHR) })),
    d.board.map(toHR),
    gameType,
  );
}

export const isWheel = (cards: string[]) => ["A", "2", "3", "4", "5"].every((r) => cards.some((c) => c.slice(0, -1) === r));


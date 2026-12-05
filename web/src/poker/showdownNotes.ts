import { parseCard } from "./core/cards";
import { combinations } from "./core/combos";
import { HandCategory, type HighHand } from "./eval/high";
import { compareScore } from "./eval/score";
import { APT_HOUSE_RULES, type HouseRules } from "./rules/houseRules";
import { bestHandFor, type Deal, type ShowdownResult, type Side } from "./showdown";
import type { VariantSpec } from "./variants/spec";

/**
 * What a dealer should notice about the high half of a hold'em-style showdown (any 5 of 7):
 * the board plays, a kicker decides, or equal hands split. Pure data; the UI words it.
 */
export interface KickerNote {
  winner: number;
  /** The best player who lost on the kicker. */
  loser: number;
  /** Rank indexes (0 = 2 … 12 = A) of the deciding kicker. */
  winnerRank: number;
  loserRank: number;
}

export interface HighNotes {
  /** The five board cards are the best hand: everyone still in plays them and splits. */
  boardPlays: boolean;
  kicker: KickerNote | null;
  split: boolean;
  /** Hole cards each winner's hand uses (0–2 in hold'em), by winner seat. */
  holeCardsUsed: Record<number, number>;
}

/** Categories where unpaired side cards (kickers) can break a tie. */
const KICKER_CATEGORIES = new Set([HandCategory.HighCard, HandCategory.OnePair, HandCategory.TwoPair, HandCategory.ThreeOfAKind, HandCategory.FourOfAKind]);

/**
 * Ranks in the order a tie is broken: groups first (biggest, then highest), then single cards.
 * Also returns how many leading entries are groups (pairs, trips, quads).
 */
export function tieBreakRanks(cards: readonly string[]): { ranks: number[]; grouped: number } {
  const counts = new Map<number, number>();
  for (const c of cards) {
    const r = parseCard(c).rank;
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  return { ranks: groups.map(([r]) => r), grouped: groups.filter(([, n]) => n >= 2).length };
}

/**
 * The kicker that separates two hands of the same category, or null when something else decides
 * (a different category, a higher pair / trips, or a straight or flush).
 */
export function decidingKicker(win: HighHand, lose: HighHand): { winnerRank: number; loserRank: number } | null {
  if (win.category !== lose.category || !KICKER_CATEGORIES.has(win.category)) return null;
  const a = tieBreakRanks(win.cards);
  const b = tieBreakRanks(lose.cards);
  const i = a.ranks.findIndex((r, k) => r !== b.ranks[k]);
  // A plain high-card hand that differs on its top card is just "higher card", not a kicker.
  if (i < 0 || i < Math.max(a.grouped, 1)) return null;
  return { winnerRank: a.ranks[i], loserRank: b.ranks[i] };
}

/** Notes for the high side of a showdown, for games that play any five cards (not Omaha). */
export function highNotes(spec: VariantSpec, deal: Deal, result: ShowdownResult, rules: HouseRules = APT_HOUSE_RULES): HighNotes | null {
  const side = result.high as Side<HighHand> | undefined;
  if (!side || !side.best || spec.use !== "any") return null;
  const board = deal.board ?? [];
  const boardHand = board.length === 5 && spec.high ? bestHandFor(spec.high, spec, [], board, rules) : null;
  const boardPlays = !!boardHand && compareScore(boardHand.score, side.best.score) === 0;

  // Runner-up: the best hand among players who did not win.
  let loser = -1;
  side.perPlayer.forEach((h, i) => {
    if (!h || side.winners.includes(i)) return;
    const cur = loser >= 0 ? side.perPlayer[loser] : null;
    if (!cur || compareScore(h.score, cur.score) > 0) loser = i;
  });
  const k = loser >= 0 ? decidingKicker(side.best, side.perPlayer[loser]!) : null;

  // Fewest hole cards that make the winning hand (a tie between combinations counts the smaller).
  const holeCardsUsed: Record<number, number> = {};
  for (const w of side.winners) {
    const hole = deal.hands[w];
    const target = side.best.score;
    const makes = (subset: readonly string[]) => {
      const h = bestHandFor(spec.high!, spec, subset, board, rules);
      return !!h && compareScore(h.score, target) === 0;
    };
    const sizes = Array.from({ length: hole.length + 1 }, (_, k) => k);
    holeCardsUsed[w] = sizes.find((k) => k + board.length >= 5 && combinations(hole, k).some(makes)) ?? hole.length;
  }
  return {
    boardPlays,
    kicker: k ? { winner: side.winners[0], loser, ...k } : null,
    split: side.winners.length > 1,
    holeCardsUsed,
  };
}

export type HoldemFocus = "boardPlays" | "kicker";

/** Does this showdown show the situation a focused question asks for? */
export function hasFocus(notes: HighNotes | null, focus: HoldemFocus): boolean {
  if (!notes) return false;
  return focus === "boardPlays" ? notes.boardPlays : notes.kicker !== null;
}

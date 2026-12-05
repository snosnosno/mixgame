import { deckFor, parseCard, RANK_LABELS, shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import { describeRuleHand, type Lang } from "@/poker/eval/describe";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { HandCategory, type HighHand } from "@/poker/eval/high";
import { compareScore } from "@/poker/eval/score";
import { bestHandFor, showdown, type EvalRule, type ShowdownResult, type Side } from "@/poker/showdown";
import { getVariant } from "@/poker/variants/registry";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Showdown drill: the board and every hand are face up; the dealer names the winner(s) of each
 * half of the pot in order (high, then low). Split pots need every winner; "no low" must be
 * declared when nobody qualifies (8-or-better), as a dealer would announce it.
 */
export interface ShowdownQuestion {
  variant: string;
  hands: string[][];
  board: string[];
  result: ShowdownResult;
  /** Rules the result was judged under; absent = APT. */
  rules?: HouseRules;
}

export type SideStatus = "open" | "correct" | "wrong";

export interface SideAnswer {
  picks: number[];
  declaredNone: boolean;
  status: SideStatus;
}

export interface ShowdownAttempt {
  /** Index into result.sides of the half being answered; equals sides.length when done. */
  stage: number;
  answers: SideAnswer[];
}

/**
 * Board games only for now: stud and draw tables arrive with their packs (Phase 5–6).
 * Two-card games seat a full ring of 9; four or more hole cards stay at 6 to keep the cards readable.
 */
export const MAX_TABLE_PLAYERS = 6;
export const MAX_HOLDEM_PLAYERS = 9;
export const tableMax = (spec: VariantSpec) => Math.min(spec.maxPlayers, spec.holeCards <= 2 ? MAX_HOLDEM_PLAYERS : MAX_TABLE_PLAYERS);

/** Columns of player tiles: three for a big two-card table, else two. */
export const tableColumns = (holeCards: number, players: number) => (holeCards <= 2 && players > 4 ? 3 : 2);

export const showdownDrill: DrillDefinition<ShowdownQuestion> = {
  id: "showdown",
  supports: (spec) => spec.family === "board" && spec.drills.includes("showdown"),
  playerRange: (spec) => [2, tableMax(spec)],
  generate: (spec, rng, opts) => (hasHoldemNotes(spec) ? generateFocused(spec, rng, opts, HOLDEM_FOCUS) : generateShowdown(spec, rng, opts)),
};

export function generateShowdown(spec: VariantSpec, rng: Rng, { players, rules = APT_HOUSE_RULES }: DrillOptions): ShowdownQuestion {
  const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const deck = shuffle(deckFor(spec.deck), rng);
  if (players * spec.holeCards + boardCount > deck.length) throw new Error(`Not enough cards for ${players} players`);
  const board = deck.slice(0, boardCount);
  const hands = Array.from({ length: players }, (_, i) => deck.slice(boardCount + i * spec.holeCards, boardCount + (i + 1) * spec.holeCards));
  return { variant: spec.id, hands, board, result: showdown(spec, { hands, board }, rules), rules };
}

/** Share of hold'em questions dealt until they show a kicker decision or the board playing. */
export const HOLDEM_FOCUS: Readonly<Partial<Record<ShowdownNote["kind"], number>>> = { kicker: 0.3, boardPlays: 0.15 };
const FOCUS_TRIES = 300;

/** Hold'em-style games (any five of hole + board, high hand) get board-play / kicker notes. */
export const hasHoldemNotes = (spec: VariantSpec) => spec.family === "board" && spec.use === "any" && (spec.high === "standard" || spec.high === "shortDeck") && !spec.low;

/**
 * Like generateShowdown, but with the given chance per note kind it re-deals (same rng stream, so
 * still reproducible) until the question shows that situation — so kicker fights and the board
 * playing come up far more often than in random deals.
 */
export function generateFocused(spec: VariantSpec, rng: Rng, opts: DrillOptions, focus: Partial<Record<ShowdownNote["kind"], number>>): ShowdownQuestion {
  let x = rng();
  const target = (Object.entries(focus) as [ShowdownNote["kind"], number][]).find(([, p]) => (x -= p) < 0)?.[0];
  let q = generateShowdown(spec, rng, opts);
  for (let i = 0; target && i < FOCUS_TRIES && !showdownNotes(q)[0].some((n) => n.kind === target); i++) q = generateShowdown(spec, rng, opts);
  return q;
}

/** Things a dealer should say out loud about one half of the pot. */
export type ShowdownNote =
  /** The winning hand is the board itself: everyone still in at least ties with it. */
  | { kind: "boardPlays"; seats: number[] }
  /** Same hand as the runner-up; the first kicker that differs decides. */
  | { kind: "kicker"; winner: number; loser: number; category: HandCategory; winnerKicker: string; loserKicker: string }
  /** Equal hands share this half. */
  | { kind: "split"; seats: number[] };

/** Ranks grouped by count (pairs before kickers), high to low: [made ranks, kicker ranks]. */
function madeAndKickers(hand: HighHand): [number[], number[]] {
  const counts = new Map<number, number>();
  for (const c of hand.cards) counts.set(parseCard(c).rank, (counts.get(parseCard(c).rank) ?? 0) + 1);
  const ranks = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const made = ranks.filter(([, n]) => n > 1).map(([r]) => r);
  const kickers = ranks.filter(([, n]) => n === 1).map(([r]) => r);
  // High card: the top card is the "hand", the rest are kickers.
  return made.length ? [made, kickers] : [kickers.slice(0, 1), kickers.slice(1)];
}

const KICKER_CATEGORIES = new Set([HandCategory.HighCard, HandCategory.OnePair, HandCategory.TwoPair, HandCategory.ThreeOfAKind, HandCategory.FourOfAKind]);

function kickerNote(side: Side): ShowdownNote | null {
  const top = side.best as HighHand | null;
  if (!top || side.winners.length !== 1 || !KICKER_CATEGORIES.has(top.category)) return null;
  const [made, kick] = madeAndKickers(top);
  // The strongest losing hand with the same made part.
  let loser = -1;
  side.perPlayer.forEach((h, seat) => {
    const hand = h as HighHand | null;
    if (!hand || seat === side.winners[0] || hand.category !== top.category) return;
    if (madeAndKickers(hand)[0].join() !== made.join()) return;
    if (loser < 0 || compareScore(hand.score, side.perPlayer[loser]!.score) > 0) loser = seat;
  });
  if (loser < 0) return null;
  const theirs = madeAndKickers(side.perPlayer[loser] as HighHand)[1];
  const i = kick.findIndex((r, k) => r !== theirs[k]);
  if (i < 0) return null;
  return { kind: "kicker", winner: side.winners[0], loser, category: top.category, winnerKicker: RANK_LABELS[kick[i]], loserKicker: RANK_LABELS[theirs[i]] };
}

/** Notes for each side of the pot, in result.sides order (pure; the UI words them). */
export function showdownNotes(q: ShowdownQuestion): ShowdownNote[][] {
  const rules = q.rules ?? APT_HOUSE_RULES;
  const spec = getVariant(q.variant);
  return q.result.sides.map((side) => {
    const notes: ShowdownNote[] = [];
    if (!side.best) return notes;
    if (hasHoldemNotes(spec) && side.half === "high") {
      const board = bestHandFor(side.rule, spec, [], q.board, rules);
      if (board && compareScore(board.score, side.best.score) === 0) notes.push({ kind: "boardPlays", seats: side.winners });
      else {
        const kicker = kickerNote(side);
        if (kicker) notes.push(kicker);
      }
    }
    if (side.winners.length > 1) notes.push({ kind: "split", seats: side.winners });
    return notes;
  });
}

/** Only a qualifier rule can leave a half unawarded. */
export const canHaveNoWinner = (rule: EvalRule) => rule === "a5-8";

export function startAttempt(q: ShowdownQuestion): ShowdownAttempt {
  return { stage: 0, answers: q.result.sides.map(() => ({ picks: [], declaredNone: false, status: "open" })) };
}

export const isDone = (q: ShowdownQuestion, a: ShowdownAttempt) => a.stage >= q.result.sides.length;

const sameSet = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x) => b.includes(x));

function resolve(a: ShowdownAttempt, answer: SideAnswer): ShowdownAttempt {
  const answers = a.answers.map((x, i) => (i === a.stage ? answer : x));
  return { stage: answer.status === "open" ? a.stage : a.stage + 1, answers };
}

/** Tap a seat for the current half: a wrong seat ends the half; the full winner set completes it. */
export function pickSeat(q: ShowdownQuestion, a: ShowdownAttempt, seat: number): ShowdownAttempt {
  if (isDone(q, a)) return a;
  const side = q.result.sides[a.stage];
  const current = a.answers[a.stage];
  if (current.picks.includes(seat)) return resolve(a, { ...current, picks: current.picks.filter((s) => s !== seat) });
  const picks = [...current.picks, seat];
  if (!side.winners.includes(seat)) return resolve(a, { ...current, picks, status: "wrong" });
  return resolve(a, { ...current, picks, status: sameSet(picks, side.winners) ? "correct" : "open" });
}

/** Announce that nobody qualifies for the current half. */
export function declareNoWinner(q: ShowdownQuestion, a: ShowdownAttempt): ShowdownAttempt {
  if (isDone(q, a)) return a;
  const side = q.result.sides[a.stage];
  return resolve(a, { ...a.answers[a.stage], declaredNone: true, status: side.winners.length === 0 ? "correct" : "wrong" });
}

/** One point per half answered correctly. */
export const points = (a: ShowdownAttempt) => a.answers.filter((x) => x.status === "correct").length;
export const possiblePoints = (q: ShowdownQuestion) => q.result.sides.length;

export interface SideExplanation {
  half: Side["half"];
  rule: EvalRule;
  winners: number[];
  /** Winning hand, e.g. "풀하우스 · K♠ K♥ K♦ 7♣ 7♦"; null when nobody qualifies. */
  best: string | null;
  /** Cards the winning hand uses (to highlight). */
  bestCards: string[];
  /** Each player's best hand for this half, or null if it does not qualify. */
  perPlayer: (string | null)[];
  perPlayerCards: (string[] | null)[];
  notes: ShowdownNote[];
}

/** Explanation data for the review sheet (the UI decides how to show it). */
export function explainShowdown(q: ShowdownQuestion, lang: Lang): SideExplanation[] {
  const notes = showdownNotes(q);
  return q.result.sides.map((s, i) => ({
    half: s.half,
    rule: s.rule,
    winners: s.winners,
    best: s.best ? describeRuleHand(s.rule, s.best, lang) : null,
    bestCards: s.best ? [...s.best.cards] : [],
    perPlayer: s.perPlayer.map((h) => (h ? describeRuleHand(s.rule, h, lang) : null)),
    perPlayerCards: s.perPlayer.map((h) => (h ? [...h.cards] : null)),
    notes: notes[i],
  }));
}

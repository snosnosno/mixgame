import { deckFor, shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { cardsInOrder, describeRuleHand, type Lang } from "@/poker/eval/describe";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { bestHandFor, showdown, type EvalRule, type ShowdownResult, type Side } from "@/poker/showdown";
import { hasFocus, highNotes, type HighNotes, type HoldemFocus } from "@/poker/showdownNotes";
import type { LowRule, VariantSpec } from "@/poker/variants/spec";
import { getVariant } from "@/poker/variants/registry";
import { oddChipSideFor, splitPot } from "@/poker/betting/payout";
import { studOddChipOrder } from "@/poker/stud";
import { lowDecider, lowHandNotes, type LowAnyHand, type LowDecider, type LowHandNote } from "@/poker/lowNotes";
import { dealDraw } from "./drawDeal";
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
  /** Double board games: the second board. */
  board2?: string[];
  /** House rules the question was judged by, when not APT (short-deck options). */
  rules?: HouseRules;
  /** Draw games: cards each player drew on each draw (0 = stood pat), `draws[player][draw]`. */
  draws?: number[][];
  result: ShowdownResult;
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
 * Players at the table: two-card games seat a full nine-handed table; games with 4–6 hole cards
 * stay at six so every hand stays readable on a phone. Stud deals seven cards each, and eight
 * players would need 56 cards: the drill stops at seven so every hand is dealt from the deck
 * (the community-card rule for a short deck is its own quiz). Draw games (5 cards, badugi 4) seat six.
 */
export const MAX_TABLE_PLAYERS = 6;
export const MAX_HOLDEM_PLAYERS = 9;
export const MAX_STUD_PLAYERS = 7;

export const maxTablePlayers = (spec: VariantSpec) =>
  Math.min(spec.maxPlayers, spec.family === "stud" ? MAX_STUD_PLAYERS : spec.holeCards <= 2 ? MAX_HOLDEM_PLAYERS : MAX_TABLE_PLAYERS);

/**
 * Share of hold'em questions dealt so a dealer meets the situations that trip them up: the board
 * plays (everyone chops) and a kicker decides. The rest are ordinary random deals.
 */
export type HoldemMix = Record<HoldemFocus, number>;
export const HOLDEM_MIX: HoldemMix = { boardPlays: 0.15, kicker: 0.3 };
/** Deals tried before giving up on a focus and keeping the last deal (board plays is rare). */
export const FOCUS_TRIES = 400;

/** Hold'em-style games (any five of seven) get the mix; Omaha cannot play the board. */
export const defaultMix = (spec: VariantSpec): HoldemMix | null => (spec.use === "any" && spec.family === "board" && spec.high && !spec.boards ? HOLDEM_MIX : null);

export const showdownDrill: DrillDefinition<ShowdownQuestion> = {
  id: "showdown",
  supports: (spec) => spec.drills.includes("showdown"),
  playerRange: (spec) => [2, maxTablePlayers(spec)],
  generate: (spec, rng, opts) => generateShowdown(spec, rng, opts, opts.rules, defaultMix(spec)),
};

/** Picks a focus with the mix's odds (or none), then deals until the showdown shows it. */
export function generateShowdown(
  spec: VariantSpec,
  rng: Rng,
  opts: Pick<DrillOptions, "players">,
  rules: HouseRules = APT_HOUSE_RULES,
  mix: HoldemMix | null = null,
): ShowdownQuestion {
  const r = mix ? rng() : 1;
  const focus: HoldemFocus | null = !mix ? null : r < mix.boardPlays ? "boardPlays" : r < mix.boardPlays + mix.kicker ? "kicker" : null;
  if (focus === "boardPlays") {
    for (let i = 0; i < FOCUS_TRIES; i++) {
      const q = dealBoardPlays(spec, rng, opts, rules);
      if (q) return q;
    }
  }
  let q = dealShowdown(spec, rng, opts, rules);
  for (let i = 1; focus === "kicker" && i < FOCUS_TRIES && !hasFocus(highNotes(spec, q, q.result, rules), focus); i++) q = dealShowdown(spec, rng, opts, rules);
  return q;
}

/** Hands per board before trying another board. */
const HAND_TRIES = 30;

/**
 * A deal where the board plays: deal the board, then give each player hole cards that do not beat
 * it (redrawing a few times). Null when this board is too weak for that.
 */
export function dealBoardPlays(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">, rules: HouseRules = APT_HOUSE_RULES): ShowdownQuestion | null {
  if (!spec.high || spec.use !== "any") return null;
  const deck = shuffle(deckFor(spec.deck), rng);
  const board = deck.slice(0, 5);
  const boardHand = bestHandFor(spec.high, spec, [], board, rules)!;
  const pool = deck.slice(5);
  const hands: string[][] = [];
  for (let p = 0; p < players; p++) {
    let hand: string[] | null = null;
    for (let i = 0; i < HAND_TRIES && !hand; i++) {
      if (pool.length < spec.holeCards) return null;
      const picks = shuffle(pool, rng).slice(0, spec.holeCards);
      const h = bestHandFor(spec.high, spec, picks, board, rules)!;
      if (compareScore(h.score, boardHand.score) === 0) hand = picks;
    }
    if (!hand) return null;
    for (const c of hand) pool.splice(pool.indexOf(c), 1);
    hands.push(hand);
  }
  return question(spec, hands, board, rules);
}

/** One random deal and its judgement. */
export function dealShowdown(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">, rules: HouseRules = APT_HOUSE_RULES): ShowdownQuestion {
  if (spec.family === "draw") {
    // Draw games: the hand is played through its draws, so the final hands look like real lows.
    const { hands, draws } = dealDraw(spec, rng, players);
    return { ...question(spec, hands, [], rules), draws };
  }
  const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const used = boardCount * (spec.boards ?? 1);
  const deck = shuffle(deckFor(spec.deck), rng);
  if (players * spec.holeCards + used > deck.length) throw new Error(`Not enough cards for ${players} players`);
  const board = deck.slice(0, boardCount);
  const board2 = spec.boards === 2 ? deck.slice(boardCount, used) : undefined;
  const hands = Array.from({ length: players }, (_, i) => deck.slice(used + i * spec.holeCards, used + (i + 1) * spec.holeCards));
  return question(spec, hands, board, rules, board2);
}

function question(spec: VariantSpec, hands: string[][], board: string[], rules: HouseRules, board2?: string[]): ShowdownQuestion {
  return {
    variant: spec.id,
    hands,
    board,
    ...(board2 && { board2 }),
    rules: rules.id === APT_HOUSE_RULES.id ? undefined : rules,
    result: showdown(spec, { hands, board, board2 }, rules),
  };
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

/** Tap a seat for the current half: it is picked, or unpicked if it was. Nothing is judged yet. */
export function pickSeat(q: ShowdownQuestion, a: ShowdownAttempt, seat: number): ShowdownAttempt {
  if (isDone(q, a)) return a;
  const current = a.answers[a.stage];
  const picks = current.picks.includes(seat) ? current.picks.filter((s) => s !== seat) : [...current.picks, seat];
  return resolve(a, { ...current, picks });
}

/**
 * Award the current half to the picked seats. Right only when they are exactly the winners, so a
 * split has to be spotted: picking one of two winners is wrong.
 */
export function confirmPicks(q: ShowdownQuestion, a: ShowdownAttempt): ShowdownAttempt {
  if (isDone(q, a)) return a;
  const current = a.answers[a.stage];
  if (current.picks.length === 0) return a;
  return resolve(a, { ...current, status: sameSet(current.picks, q.result.sides[a.stage].winners) ? "correct" : "wrong" });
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
  /** Double board games: the board this half is judged on. */
  board?: 1 | 2;
  rule: EvalRule;
  winners: number[];
  /** Winning hand, e.g. "풀하우스 · K♠ K♥ K♦ 7♣ 7♦"; null when nobody qualifies. */
  best: string | null;
  /** Cards the winning hand uses (to highlight). */
  bestCards: string[];
  /** Each player's best hand for this half, or null if it does not qualify. */
  perPlayer: (string | null)[];
  perPlayerCards: (string[] | null)[];
  /** Hold'em notes for the high side: board plays, kicker, split, hole cards used. */
  notes: HighNotes | null;
  /** Lowball-only games (razz, 2-7, badugi): why the winner beat the best losing hand, when there is one. */
  decider: { loser: number; why: LowDecider } | null;
  /** Lowball-only games: hands a dealer misreads easily (2-7 straights and aces, badugi duplicates). */
  lowNotes: { seat: number; note: LowHandNote }[];
}

/** Explanation data for the review sheet (the UI decides how to show it). */
export function explainShowdown(q: ShowdownQuestion, lang: Lang, spec: VariantSpec = getVariant(q.variant)): SideExplanation[] {
  // Board plays / hole cards used only mean something with community cards.
  const notesFor = (board?: 1 | 2) => {
    if (spec.family !== "board") return null;
    if (!board) return highNotes(spec, q, q.result, q.rules);
    const one = { ...spec, boards: undefined };
    return highNotes(one, { hands: q.hands, board: board === 2 ? q.board2 : q.board }, q.result.boards![board - 1], q.rules);
  };
  // Only lowball-only games get low notes: in hi-lo games the low half is about qualifying.
  const lowball = !spec.high && !!spec.low;
  return q.result.sides.map((s): SideExplanation => {
    const decider = lowball ? sideDecider(s) : null;
    // Notes only for the hands that matter: the winners and the best losing hand.
    const shown = (seat: number) => s.winners.includes(seat) || decider?.loser === seat;
    return {
    half: s.half,
    ...(s.board && { board: s.board }),
    rule: s.rule,
    winners: s.winners,
    best: s.best ? describeRuleHand(s.rule, s.best, lang) : null,
    bestCards: s.best ? cardsInOrder(s.rule, s.best) : [],
    perPlayer: s.perPlayer.map((h) => (h ? describeRuleHand(s.rule, h, lang) : null)),
    perPlayerCards: s.perPlayer.map((h) => (h ? cardsInOrder(s.rule, h) : null)),
    notes: s.half === "high" ? notesFor(s.board) : null,
      decider,
      lowNotes: lowball ? s.perPlayer.flatMap((h, seat) => (shown(seat) ? lowHandNotes(s.rule as LowRule, q.hands[seat], h as LowAnyHand | null).map((note) => ({ seat, note })) : [])) : [],
    };
  });
}

/** The best hand that lost, and why the winning hand beats it (null if everyone won). */
function sideDecider(s: Side): { loser: number; why: LowDecider } | null {
  const loser = runnerUp(s);
  if (loser < 0 || !s.best) return null;
  return { loser, why: lowDecider(s.rule as LowRule, s.best as LowAnyHand, s.perPlayer[loser] as LowAnyHand) };
}

/** Seat of the best losing hand of a side (for the explanation), or -1. */
export function runnerUp(s: Side): number {
  let seat = -1;
  s.perPlayer.forEach((h, i) => {
    if (!h || s.winners.includes(i)) return;
    const cur = seat >= 0 ? s.perPlayer[seat]! : null;
    if (!cur || compareScore(h.score, cur.score) > 0) seat = i;
  });
  return seat;
}

// ── Payout (06-house-rules §2) ──

/** Example pot for the explanation: 101 chips of 10, so odd chips show when the pot is cut. */
export const EXAMPLE_POT = 1010;
export const EXAMPLE_UNIT = 10;

/**
 * Who gets what from this showdown. Board games: the button is taken to be in front of the last
 * player, so Player 1 is first to its left and gets an odd chip first. Stud: the suit of the top card
 * decides, higher in a high half, lower in a low half (oddChipByCard). Split draw games: the odd chip between
 * halves goes to the 2-7 (badeucey) or A-5 (badacey) half (06 §2).
 */
export const showdownPayout = (q: ShowdownQuestion, spec: VariantSpec = getVariant(q.variant)) =>
  splitPot(q.result, q.hands.length, EXAMPLE_POT, EXAMPLE_UNIT, spec.family === "stud" ? studOddChipOrder : undefined, { oddChipTo: oddChipSideFor(q.result.sides) });

/** Per half, how a seat's pick went: right, a wrong pick, a missed winner, or nothing to show. */
export type HalfMark = "hit" | "wrong" | "missed" | null;

export function halfMark(q: ShowdownQuestion, a: ShowdownAttempt, seat: number, half: number): HalfMark {
  const side = q.result.sides[half];
  const ans = a.answers[half];
  if (!side || !ans || ans.status === "open") return null;
  const picked = ans.picks.includes(seat);
  const won = side.winners.includes(seat);
  return picked ? (won ? "hit" : "wrong") : won ? "missed" : null;
}

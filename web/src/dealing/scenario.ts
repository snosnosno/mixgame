import { deckFor, shuffle } from "@/poker/core/cards";
import { MIN_CHIP } from "@/poker/core/chips";
import { createRng, randomInt, type Rng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { bestHandFor } from "@/poker/showdown";
import type { HighRule, LowRule, VariantSpec } from "@/poker/variants/spec";
import { BLINDS, live } from "./betting";
import { boardCards } from "./boards";
import { bigChipTurns, expectedAction, perform, ranOut, startDeal, type DealState } from "./deal";
import { drawSplit } from "./drawSplit";
import { potsOf } from "./showdown";
import { isStud, STRUCTURES, type LimitStakes } from "./stud";
import { startSplit } from "./studSplit";

export const SCENARIOS = ["showdown", "allFold", "allIn", "sidePot", "split"] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** Longer rounds of betting than this only tire. Stud has a round more, and limit bets are small. */
const MAX_TURNS = { board: 30, limit: 38 };
const MAX_POTS = 3;
const TRIES = 20_000;

/** Runs the hand to the end without a mistake. Seven stud players, or six who change nearly everything, can run out of cards: it stops there. */
export function playOut(start: DealState): DealState {
  let s = start;
  for (let a = expectedAction(s); a && !ranOut(s, a); a = expectedAction(s)) s = perform(s, a).state;
  return s;
}

/** What kind of hand it turned out to be, or null for one not worth dealing. */
export function kindOf(end: DealState): Scenario | null {
  if (end.step !== "done") return null;
  const pots = potsOf(end);
  const stud = isStud(end.spec);
  if (end.turns > (end.stakes ? MAX_TURNS.limit : MAX_TURNS.board) || pots.length > MAX_POTS) return null;
  const { seats } = end.table;
  const left = live(end.table);
  // Fewer turns than players: everybody folded to the big blind, and there was nothing to deal. The bring-in is a turn of its own.
  if (left.length === 1) return end.turns < end.players + (stud ? 1 : 0) ? null : "allFold";
  if (pots.some((p) => p.eligible.length < 2)) return null;
  // Cut for boards, halves and ties, a small pot leaves somebody without a chip: nothing to push.
  if (end.won.some((w) => w.amount === 0)) return null;
  if (pots.length > 1) return "sidePot";
  if (left.some((i) => seats[i].allIn)) return "allIn";
  // A high and a low winner, or one for each board, are no split; two winners of the same part are.
  return end.won.some((a, i) => end.won.slice(i + 1).some((b) => a.half === b.half && a.board === b.board)) ? "split" : "showdown";
}

function stacksFor(kind: Scenario, players: number, rng: Rng): number[] {
  const short = kind === "allIn" || kind === "sidePot";
  return Array.from({ length: players }, () => (short && rng() < 0.7 ? 1500 + 100 * randomInt(rng, 60) : 20_000 + 100 * randomInt(rng, 200)));
}

/** Limit: nobody can lose more than 20 big bets and the ante in a hand, short stacks up to five. */
function limitStacks(kind: Scenario, players: number, { ante, small }: LimitStakes, rng: Rng): number[] {
  const short = kind === "allIn" || kind === "sidePot";
  // The big blind of a draw game is a small bet: a chip more, or it is all in before the cards.
  return Array.from({ length: players }, () => Math.max(ante, MIN_CHIP) + (short && rng() < 0.7 ? small + 100 * randomInt(rng, (small * 9) / 100) : small * 40 + 100 * randomInt(rng, (small * 40) / 100)));
}

/** Stud, and draws with limit bets. */
function startLimit(spec: VariantSpec, players: number, kind: Scenario, rng: Rng, button?: number): DealState | null {
  const level = STRUCTURES[randomInt(rng, STRUCTURES.length)];
  // A draw game has blinds instead of an ante and a bring-in.
  const stakes = isStud(spec) ? level : { ...level, ante: 0, bringIn: 0 };
  const start = startDeal(spec, players, rng, { button, stakes, stacks: limitStacks(kind, players, stakes, rng), deck: shuffle(deckFor(spec.deck), rng) });
  return kind !== "split" ? start : isStud(spec) ? startSplit(start, rng) : drawSplit(start, rng);
}

/** Whether any two hands tie on a board to come, for the high or for the low. Without a tie no pot is shared, and the hand need not be played out to know it. */
function anyTie(start: DealState): boolean {
  const { players, spec, stub } = start;
  const hands = Array.from({ length: players }, (_, i) => Array.from({ length: spec.holeCards }, (_, round) => stub[round * players + i]));
  const tie = (rule: HighRule | LowRule | null, board: readonly string[]) => {
    if (!rule) return false;
    const scores = hands.map((hand) => bestHandFor(rule, spec, hand, board)?.score);
    return scores.some((a, i) => a && scores.slice(i + 1).some((b) => b && compareScore(a, b) === 0));
  };
  const boards = [boardCards(start), ...(spec.boards === 2 ? [boardCards(start, "board2")] : [])];
  return boards.some((board) => tie(spec.high, board) || tie(spec.low, board));
}

/** A table that goes on from the last hand: who has how much, and whether the big blind pays an ante. */
export interface Table {
  stacks?: readonly number[];
  bigAnte?: boolean;
  /** How many hands are looked through for the wanted kind. */
  tries?: number;
}

/** Tournament hold'em and the no-limit draw: in pot limit the ante would blur what a pot bet is, and short deck has its own way of paying antes. */
export const paysBigAnte = (spec: VariantSpec) => spec.betting === "NL" && spec.deck === "standard";

/** Less than ten big blinds: that player is out, and another one sits down. */
const OUT = 10 * BLINDS.big;
const SHORT = 7500;
/** More than this is a tower of chips nobody can read: the player is moved to another table. */
const MOST = 100_000;
/** The stacks for the next hand: they go on, but for players who are out or moved. For an all-in two of them have to be short: others move to this table. */
export function nextStacks(stacks: readonly number[], kind: Scenario, rng: Rng): number[] {
  const deep = stacksFor("showdown", stacks.length, rng);
  const next = stacks.map((n, i) => (n < OUT || n > MOST ? deep[i] : n));
  if (kind !== "allIn" && kind !== "sidePot") return next;
  const short = () => next.filter((n) => n <= SHORT).length;
  while (short() < Math.min(2, next.length)) {
    const rich = next.flatMap((n, i) => (n > SHORT ? [i] : []));
    next[rich[randomInt(rng, rich.length)]] = OUT + 100 * randomInt(rng, (SHORT - OUT) / 100);
  }
  return next;
}

/** Hands from the seed, one after the other: null for each that does not end the wanted way. */
function* tries(spec: VariantSpec, players: number, kind: Scenario, seed: string, button?: number, table: Table = {}): Generator<DealState | null> {
  // Two players cannot make a side pot.
  const want = kind === "sidePot" && players < 3 ? "allIn" : kind;
  for (let i = 0; i < (table.tries ?? TRIES); i++) {
    const rng = createRng(`${seed}:${i}`);
    if (spec.betting === "FL") {
      const start = startLimit(spec, players, want, rng, button);
      yield start && kindOf(playOut(start)) === want ? start : null;
      continue;
    }
    const start = startDeal(spec, players, rng, { button, stacks: table.stacks ? nextStacks(table.stacks, want, rng) : stacksFor(want, players, rng), bigAnte: table.bigAnte, deck: shuffle(deckFor(spec.deck), rng) });
    if (want === "split" && start.draw) {
      const tied = drawSplit(start, rng);
      yield tied && kindOf(playOut(tied)) === want ? tied : null;
      continue;
    }
    yield (want !== "split" || anyTie(start)) && kindOf(playOut(start)) === want ? start : null;
  }
  throw new Error(`No ${want} hand for ${players} players from seed ${seed}`);
}

/** In one hand out of ten a player calls with one big chip, whatever the game (user decision 2026-12-30). */
const CHANGE = 0.1;
/** Some kinds of hands hardly ever have such a call: after this many without one, the next hand goes without change. */
const CHANGE_TRIES = 12;

/** The same hands, some of them with change to be given. */
function* hands(...wanted: Parameters<typeof tries>): Generator<DealState | null> {
  const rng = createRng(`${wanted[3]}:change`);
  const change = rng() < CHANGE;
  let left = CHANGE_TRIES;
  for (const start of tries(...wanted)) {
    const turns = change && start && left > 0 ? bigChipTurns(start) : [];
    if (turns.length > 0) yield { ...start!, bigChip: turns[randomInt(rng, turns.length)] };
    else if (change && start && left > 0) {
      left -= 1;
      yield null;
    } else yield start;
  }
}

/** A hand that ends the wanted way when it is dealt right. The button is anywhere unless it is given. */
export function dealHand(...wanted: Parameters<typeof tries>): DealState {
  for (const start of hands(...wanted)) if (start) return start;
  throw new Error("Out of hands");
}

/** The same hand, looked for a frame's time at a go: a shared pot in Omaha can take a phone seconds. */
export async function dealHandSoon(...wanted: Parameters<typeof tries>): Promise<DealState> {
  let since = performance.now();
  for (const start of hands(...wanted)) {
    if (start) return start;
    if (performance.now() - since < 16) continue;
    await new Promise((go) => setTimeout(go));
    since = performance.now();
  }
  throw new Error("Out of hands");
}

/** How often each kind comes up when any will do, in percent. Ties are rare at a real table: one showdown in 14 to 20 in hold'em and Omaha (user decision 2026-12-29). */
const OFTEN: Record<Scenario, number> = { showdown: 42, allFold: 20, allIn: 18, sidePot: 15, split: 5 };

/** Any kind of hand. */
export function anyKind(rng: Rng): Scenario {
  let left = randomInt(rng, 100);
  return SCENARIOS.find((kind) => (left -= OFTEN[kind]) < 0)!;
}

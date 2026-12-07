import type { Rng } from "@/poker/core/rng";
import { limitBetSize, type Stakes } from "@/poker/betting/fixedLimit";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import type { VariantSpec } from "@/poker/variants/spec";
import { actionOrder } from "../noLimit/noLimit";
import type { DrillDefinition, DrillOptions } from "../types";
import { boardCards } from "../board";
import { deckFor, shuffle } from "@/poker/core/cards";
import { firstToAct, studDirection } from "@/poker/stud";
import { upCount, type StudStreet } from "../bringIn/bringIn";

/**
 * Limit bet sizes (06-house-rules §1): the betting of one round plays out; someone wants to bet,
 * complete or raise, and the dealer says how much it is in total, or that the betting is capped.
 * - Unit: small bet in the first two rounds (board: preflop and flop; stud: 3rd and 4th street;
 *   triple draw: before and after the first draw), big bet after; single draw doubles after the draw.
 * - Cap: one bet + four raises = five bets. Preflop the big blind is the first bet.
 * - Stud 3rd street: the bring-in is not a bet; completing to the small bet is the first bet.
 * Heads-up is left out (some rooms lift the cap there): a capped question always has 3+ players in.
 */
export type FLFamily = "board" | "stud" | "draw";
export type FLKind = "post" | "bringIn" | "check" | "call" | "fold" | "bet" | "complete" | "raise";
export type FLAsk = "bet" | "complete" | "raise";

export interface FLStep {
  seat: number;
  kind: FLKind;
  /** Chips the seat has in this round after the action. */
  to: number;
  /** For bets, completes and raises: which bet of the round this was (1 = the opening bet). */
  level?: number;
}

export interface FLStakes extends Stakes {
  /** Stud only. */
  bringIn?: number;
  ante?: number;
}

export interface FLQuestion {
  variant: string;
  family: FLFamily;
  players: number;
  stakes: FLStakes;
  /** 0 = first betting round. */
  round: number;
  rounds: number;
  /** Board games after the flop: the cards on the table (scenery only, dealt after the question). */
  board?: string[];
  /**
   * Stud: each seat's face-up cards on this street. They decide who acts first (the bring-in on
   * 3rd street, the best hand showing after), so `order[0]` is always the seat they point to.
   */
  up?: string[][];
  unit: number;
  /** Seats in acting order for this round (the first is the bring-in in stud, UTG preflop …). */
  order: number[];
  /** Blinds or the bring-in first, then the actions. */
  actions: FLStep[];
  target: number;
  ask: FLAsk;
  /** Bets made so far this round (bring-in not counted, the big blind counted). */
  bets: number;
  currentBet: number;
  /** What the target already has in this round. */
  own: number;
  answer: number | "cap";
  cap: number;
}

export interface FLAnswer {
  value: number | "cap" | null;
}

export const BOARD_STAKES: readonly FLStakes[] = [
  { small: 200, big: 400 },
  { small: 600, big: 1200 },
  { small: 1000, big: 2000 },
  { small: 2000, big: 4000 },
];
export const STUD_STAKES: readonly FLStakes[] = [
  { small: 200, big: 400, bringIn: 100, ante: 100 },
  { small: 400, big: 800, bringIn: 100, ante: 100 },
  { small: 1000, big: 2000, bringIn: 300, ante: 200 },
  { small: 2000, big: 4000, bringIn: 500, ante: 500 },
];

/** Share of questions that run the round up to the cap. */
export const CAP_SHARE = 0.3;
export const MIN_FL_PLAYERS = 3;
/** A player facing a bet folds with this chance (never below three players in). */
export const FOLD_CHANCE = 0.25;
const TRIES = 300;

export const familyOf = (spec: VariantSpec): FLFamily => (spec.family === "stud" ? "stud" : spec.family === "draw" ? "draw" : "board");
export const roundsOf = (spec: VariantSpec) => (spec.family === "stud" ? 5 : spec.family === "draw" ? (spec.draws ?? 1) + 1 : 4);

export const fixedLimitDrill: DrillDefinition<FLQuestion> = {
  id: "fixedLimit",
  supports: (spec) => spec.betting === "FL" && spec.drills.includes("fixedLimit"),
  playerRange: (spec) => [MIN_FL_PLAYERS, Math.min(spec.maxPlayers, spec.family === "stud" ? 8 : 9)],
  generate: (spec, rng, opts) => {
    const q = generateFixedLimit(spec, rng, opts, opts.rules);
    return { ...q, board: spec.family === "board" && q.round > 0 ? boardCards(rng, Math.min(5, q.round + 2)) : [] };
  },
};

const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];

/** Stakes the dealer reads off the structure sheet; the blinds are half a small bet and a small bet. */
export const blindsOf = (s: FLStakes) => ({ sb: s.small / 2, bb: s.small });

/** What the target wants to do and the total it comes to (or the cap). */
export function answerFor(family: FLFamily, round: number, unit: number, bets: number, currentBet: number, small: number, rules: HouseRules = APT_HOUSE_RULES): { ask: FLAsk; answer: number | "cap" } {
  if (bets >= rules.limitCap) return { ask: "raise", answer: "cap" };
  if (family === "stud" && round === 0 && bets === 0) return { ask: "complete", answer: small };
  if (currentBet === 0) return { ask: "bet", answer: unit };
  return { ask: "raise", answer: currentBet + unit };
}

/** One attempt at a round; null when the round closed before anyone was asked. */
function dealRound(spec: VariantSpec, rng: Rng, players: number, capFocus: boolean, rules: HouseRules): FLQuestion | null {
  const family = familyOf(spec);
  const rounds = roundsOf(spec);
  const round = Math.floor(rng() * rounds);
  const stakes = pick(rng, family === "stud" ? STUD_STAKES : BOARD_STAKES);
  const unit = limitBetSize(round, stakes, rounds);
  const blindRound = family !== "stud" && round === 0;

  let order: number[];
  let up: string[][] | undefined;
  if (family === "stud") {
    const deck = shuffle(deckFor(spec.deck), rng);
    const n = upCount((round + 3) as StudStreet);
    up = Array.from({ length: players }, (_, p) => deck.slice(p * n, (p + 1) * n));
    const first = firstToAct(up, studDirection(spec.low !== null, spec.high !== null)).seat;
    order = Array.from({ length: players }, (_, i) => (first + i) % players);
  } else order = actionOrder(players, blindRound ? "preflop" : "postflop");

  const committed = Array<number>(players).fill(0);
  const folded = new Set<number>();
  const actions: FLStep[] = [];
  let currentBet = 0;
  let bets = 0;
  if (blindRound) {
    const { sb, bb } = blindsOf(stakes);
    committed[0] = sb;
    committed[1] = bb;
    actions.push({ seat: 0, kind: "post", to: sb }, { seat: 1, kind: "post", to: bb, level: 1 });
    currentBet = bb;
    bets = 1;
  }
  // Seats that have acted since the last bet or raise (the round closes when all live seats have).
  let acted = new Set<number>();
  let turn = 0;
  if (family === "stud" && round === 0) {
    const s = order[0];
    committed[s] = stakes.bringIn!;
    currentBet = stakes.bringIn!;
    actions.push({ seat: s, kind: "bringIn", to: currentBet });
    acted.add(s);
    turn = 1;
  }
  const raiseChance = capFocus ? 0.85 : 0.4;
  for (let step = 0; step < 40; step++) {
    const seat = order[turn % players];
    turn++;
    if (folded.has(seat)) continue;
    const live = players - folded.size;
    // Everyone in has acted and matched the bet: the round is over (the bring-in has no option,
    // unlike the big blind, which never counts as having acted until it does).
    if ((acted.has(seat) && committed[seat] === currentBet) || live < 2) return null;
    const minBefore = capFocus ? (bets >= rules.limitCap ? 0 : 99) : 0;
    const stop = actions.filter((a) => a.kind !== "post" && a.kind !== "bringIn").length >= minBefore && rng() < (capFocus ? 0.9 : 0.35);
    if (stop) {
      const { ask, answer } = answerFor(family, round, unit, bets, currentBet, stakes.small, rules);
      if (answer === "cap" && live < 3) return null;
      return { variant: spec.id, family, players, stakes, round, rounds, unit, order, ...(up ? { up } : {}), actions, target: seat, ask, bets, currentBet, own: committed[seat], answer, cap: rules.limitCap };
    }
    const facing = currentBet > committed[seat];
    if (bets < rules.limitCap && rng() < raiseChance) {
      const { ask, answer } = answerFor(family, round, unit, bets, currentBet, stakes.small, rules);
      currentBet = answer as number;
      committed[seat] = currentBet;
      bets++;
      actions.push({ seat, kind: ask, to: currentBet, level: bets });
      acted = new Set([seat]);
    } else if (facing && live > 3 && rng() < FOLD_CHANCE) {
      folded.add(seat);
      actions.push({ seat, kind: "fold", to: committed[seat] });
    } else {
      committed[seat] = currentBet;
      actions.push({ seat, kind: facing ? "call" : "check", to: currentBet });
      acted.add(seat);
    }
  }
  return null;
}

export function generateFixedLimit(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">, rules: HouseRules = APT_HOUSE_RULES): FLQuestion {
  const capFocus = rng() < CAP_SHARE;
  for (let i = 0; i < TRIES; i++) {
    const q = dealRound(spec, rng, players, capFocus && i < TRIES / 2, rules);
    if (q) return q;
  }
  throw new Error("Could not deal a limit round");
}

export const startFixedLimit = (): FLAnswer => ({ value: null });
export const fixedLimitPoints = (q: FLQuestion, a: FLAnswer) => (a.value !== null && a.value === q.answer ? 1 : 0);

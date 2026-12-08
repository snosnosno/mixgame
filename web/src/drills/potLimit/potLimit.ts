import { randomInt, type Rng } from "@/poker/core/rng";
import { act, canRaise, minRaiseTo, raiseEffect, startTable, toCall, type NLAction, type NLTable } from "@/poker/betting/noLimit";
import { potRaiseTo } from "@/poker/betting/potLimit";
import { actionOrder, BLIND_LEVELS, type Blinds, type NLStep } from "../noLimit/noLimit";
import type { DrillDefinition } from "../types";
import { boardCards } from "../board";

/**
 * Pot-limit POT! drill (06-house-rules, PL maximum raise): players act, someone says "POT!",
 * and the dealer names the total that seat may raise to.
 * - "first": the first POT! of the round (often from a blind, whose blind is part of the call).
 * - "reraise": a player who already bet faces a raise and goes POT!; their own chips count once.
 * Some targets are short and go all-in for less than the pot; now and then another seat goes all-in short
 * along the way (see SHORT_ALL_IN_CHANCE).
 *
 * A question is one betting round, as in the original app: the players act one by one at random
 * (raise, call, fold) until someone says POT!. Preflop or after the flop (with the pot so far in the middle).
 */
export type PLQuestionKind = "first" | "reraise";

export interface PLQuestion {
  kind: PLQuestionKind;
  street: "preflop" | "postflop";
  players: number;
  blinds: Blinds;
  /** Pot from earlier streets (0 preflop). */
  deadPot: number;
  actions: NLStep[];
  /** The seat that says POT!. */
  target: number;
  /** Chips behind (not yet bet) for each seat when the target says POT!. */
  behind: number[];
  currentBet: number;
  /** The target's own chips on this street. */
  own: number;
  /** Postflop in a board game: the flop on the table (scenery only). */
  board?: string[];
  /** Seats that folded on an earlier street of the hand. */
  out?: number[];
  /** Uncapped pot raise (raise-to total). */
  potMax: number;
  /** The answer: the pot raise, or all-in when the stack is shorter. */
  answer: number;
  allIn: boolean;
}

export interface PLAnswer {
  value: number | null;
}

const TRIES = 200;
const MAX_ACTIONS = 14;
/** Actions before a first POT!, so the dealer has a round to follow. */
const MIN_BEFORE_POT = 3;
/**
 * Now and then a seat facing a bet goes all-in short: for less than the call, or for more than the
 * call but less than a full raise. Its chips count in the pot; a short raise lifts the bet to call
 * but does not reopen the betting for anyone who already acted (TDA 49-A), so they cannot say POT!.
 */
export const SHORT_ALL_IN_CHANCE = 0.05;

/** Raise sizes are multiples of the small blind; a third of the raises are full pot. */
function raiseTo(t: NLTable, seat: number, deadPot: number, unit: number, rng: Rng): number {
  const min = minRaiseTo(t.round);
  const max = potRaiseTo(t, seat, deadPot);
  if (max <= min || rng() < 0.35) return max;
  return min + unit * randomInt(rng, Math.floor((max - min) / unit) + 1);
}

/**
 * A short all-in for a seat facing a bet: below the call, or (betting open to it) above the call
 * but below a full raise. Multiples of the small blind; null when there is no room for either.
 */
function shortAllInTo(t: NLTable, seat: number, unit: number, open: boolean, rng: Rng): number | null {
  const own = t.seats[seat].committed;
  const bet = t.round.currentBet;
  const under = Math.floor((bet - own) / unit) - 1; // own + unit … bet − unit
  const over = open ? Math.floor((minRaiseTo(t.round) - bet) / unit) - 1 : 0; // bet + unit … min raise − unit
  if (under <= 0 && over <= 0) return null;
  const pickOver = over > 0 && (under <= 0 || rng() < 0.6);
  return pickOver ? bet + unit * (1 + randomInt(rng, over)) : own + unit * (1 + randomInt(rng, under));
}

/** Where a betting round starts: the street, blinds, earlier pot, who is out and (in a hand) the stacks. */
interface RoundStart {
  street: PLQuestion["street"];
  blinds: Blinds;
  deadPot: number;
  out: number[];
  /** Chips each seat has at the start of this street; null = deep, made up when asked. */
  stacks: number[] | null;
}

/** After the flop, each seat folded on an earlier street with this chance (at least two stay in). */
export const EARLIER_FOLD_CHANCE = 0.3;

/** big: the blind level picked on the start screen (its big blind); undefined = a random level. */
function randomStart(rng: Rng, players: number, big?: number): RoundStart {
  const street = rng() < 0.6 ? "preflop" : "postflop";
  // Draw the level even when one is picked, so a seed deals the same betting at any level.
  const drawn = BLIND_LEVELS[randomInt(rng, BLIND_LEVELS.length)];
  const blinds = BLIND_LEVELS.find((b) => b.big === big) ?? drawn;
  const deadPot = street === "postflop" ? blinds.big * (2 + randomInt(rng, 24)) : 0;
  const out: number[] = [];
  if (street === "postflop") for (let k = 0; k < players; k++) if (players - out.length > 2 && rng() < EARLIER_FOLD_CHANCE) out.push(k);
  return { street, blinds, deadPot, out, stacks: null };
}

function attempt(rng: Rng, players: number, kind: PLQuestionKind, big?: number, start: RoundStart = randomStart(rng, players, big)): PLQuestion | null {
  const { street, blinds, deadPot, stacks } = start;
  const unit = blinds.small;
  const order = actionOrder(players, street);
  let t = startTable(players, blinds, street);
  for (const seat of start.out) t.seats[seat].folded = true;
  const room = (seat: number) => (stacks ? stacks[seat] - t.seats[seat].committed : Infinity);
  const steps: NLStep[] = [];
  const play = (a: NLAction) => {
    const effect = a.kind === "bet" || a.kind === "raise" || a.kind === "allIn" ? raiseEffect(t.round, a.to!) : null;
    const before = t.round.currentBet;
    t = act(t, a);
    steps.push({ ...a, effect, increase: t.round.currentBet - before });
  };
  let raised = false;
  let shortAllIn = false;
  for (let i = 0; steps.length < MAX_ACTIONS && i < 10 * MAX_ACTIONS; i++) {
    const seat = order[i % order.length];
    const s = t.seats[seat];
    // Folded and all-in seats have nothing more to do this round.
    if (s.folded || s.allIn) continue;
    const due = toCall(t, seat);
    // Round over: everyone in has acted and matched the bet (the big blind's option counts as acting).
    if (s.actedAt !== null && due === 0) return null;
    const live = t.seats.filter((x) => !x.folded).length;
    // Seats still able to act besides this one (an all-in seat is done).
    const others = t.seats.filter((x, k) => k !== seat && !x.folded && !x.allIn).length;
    // Only a seat the betting is open to may say POT! (a short all-in does not reopen it).
    const open = canRaise(t, seat);
    const ask =
      open &&
      (kind === "first"
        ? // A few actions first (as many as the table has), then POT! can come any time.
          steps.length >= Math.min(MIN_BEFORE_POT, order.length - 1) && (rng() < 0.35 || i >= order.length - 1)
        : s.actedAt !== null && s.committed > 0 && due > 0);
    if (ask) return finish(rng, kind, start, players, steps, t, seat);
    if (due > 0 && !shortAllIn && !stacks && others >= 2 && rng() < SHORT_ALL_IN_CHANCE) {
      const to = shortAllInTo(t, seat, unit, open, rng);
      if (to) {
        play({ seat, kind: "allIn", to });
        shortAllIn = true;
        continue;
      }
    }
    const r = rng();
    const aggressive = kind === "reraise" ? (raised ? 0.5 : 0.8) : 0.3;
    const to = open && r < aggressive && t.round.currentBet < 40 * blinds.big ? raiseTo(t, seat, deadPot, unit, rng) : 0;
    if (to && to - s.committed <= room(seat)) {
      play({ seat, kind: t.round.currentBet === 0 ? "bet" : "raise", to });
      raised = true;
    } else if (due > 0 && live > 2 && (r < aggressive + 0.3 || due > room(seat))) play({ seat, kind: "fold" });
    else if (due > room(seat)) return null;
    else play({ seat, kind: due > 0 ? "call" : "check" });
  }
  return null;
}

function finish(rng: Rng, kind: PLQuestionKind, start: RoundStart, players: number, actions: NLStep[], t: NLTable, target: number): PLQuestion {
  const { street, blinds, deadPot, stacks } = start;
  const unit = blinds.small;
  const potMax = potRaiseTo(t, target, deadPot);
  const own = t.seats[target].committed;
  const currentBet = t.round.currentBet;
  let behind: number[];
  if (stacks) behind = t.seats.map((s, i) => (s.folded || s.allIn ? 0 : stacks[i] - s.committed));
  else {
    // Deep stacks behind, in big blinds; the target is sometimes short of a full pot raise.
    behind = t.seats.map((s) => (s.folded || s.allIn ? 0 : blinds.big * (20 + randomInt(rng, 180))));
    behind[target] = Math.max(behind[target], potMax - own + blinds.big * (5 + randomInt(rng, 40)));
    const room = (potMax - currentBet) / unit;
    if (room >= 3 && rng() < 0.2) behind[target] = currentBet + unit * (1 + randomInt(rng, room - 1)) - own;
  }
  const answer = Math.min(potMax, own + behind[target]);
  const out = start.out.length ? { out: start.out } : {};
  return { kind, street, players, blinds, deadPot, actions, target, behind, currentBet, own, potMax, answer, allIn: answer < potMax, ...out };
}

export function generatePotLimit(rng: Rng, players: number, big?: number): PLQuestion {
  const kind: PLQuestionKind = rng() < 0.5 ? "first" : "reraise";
  for (let i = 0; i < TRIES; i++) {
    const q = attempt(rng, players, kind, big);
    if (q) return q;
  }
  for (let i = 0; i < TRIES; i++) {
    const q = attempt(rng, players, "first", big);
    if (q) return q;
  }
  throw new Error(`No pot-limit scenario for ${players} players`);
}

export const potLimitDrill: DrillDefinition<PLQuestion> = {
  id: "potLimit",
  supports: (spec) => spec.betting === "PL" && spec.drills.includes("potLimit"),
  playerRange: (spec) => [2, Math.min(spec.maxPlayers, 9)],
  blindLevels: BLIND_LEVELS,
  generate: (spec, rng, opts) => {
    const q = generatePotLimit(rng, opts.players, opts.bigBlind);
    // The board is scenery (flop, turn or river), dealt after the betting so the seed's betting stays the same.
    if (spec.board && q.street === "postflop") q.board = boardCards(rng, 3 + randomInt(rng, 3));
    return q;
  },
};

export const startPotLimit = (): PLAnswer => ({ value: null });
export const potLimitPoints = (q: PLQuestion, a: PLAnswer) => (a.value === q.answer ? 1 : 0);

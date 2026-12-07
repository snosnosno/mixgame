import { randomInt, type Rng } from "@/poker/core/rng";
import { act, actAll, minRaiseTo, raiseEffect, startTable, toCall, type NLAction, type NLTable } from "@/poker/betting/noLimit";
import { potRaiseTo } from "@/poker/betting/potLimit";
import { actionOrder, BLIND_LEVELS, type Blinds, type NLStep } from "../noLimit/noLimit";
import type { DrillDefinition } from "../types";
import { boardCards } from "../board";

/**
 * Pot-limit POT! drill (06-house-rules, PL maximum raise): players act, someone says "POT!",
 * and the dealer names the total that seat may raise to.
 * - "first": the first POT! of the round (often from a blind, whose blind is part of the call).
 * - "reraise": a player who already bet faces a raise and goes POT!; their own chips count once.
 * Some targets are short and go all-in for less than the pot.
 *
 * A question is one hand played on (3.2): a POT! preflop, the rest of the preflop round, then the
 * flop with that pot in the middle and a second POT!. Stacks carry over, so a flop POT! can be an all-in.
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

/** One hand: the preflop POT!, how the preflop round closed, then the flop POT!. */
export interface PLHand {
  players: number;
  blinds: Blinds;
  stages: [PLQuestion, PLQuestion];
  /** After the preflop POT!: the raise itself, then everyone else calling or folding. */
  closing: NLStep[];
}

export interface PLAnswer {
  /** One answer per stage, in order; null = not answered yet. */
  values: (number | null)[];
}

const TRIES = 200;
const MAX_ACTIONS = 14;

/** Raise sizes are multiples of the small blind; a third of the raises are full pot. */
function raiseTo(t: NLTable, seat: number, deadPot: number, unit: number, rng: Rng): number {
  const min = minRaiseTo(t.round);
  const max = potRaiseTo(t, seat, deadPot);
  if (max <= min || rng() < 0.35) return max;
  return min + unit * randomInt(rng, Math.floor((max - min) / unit) + 1);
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

function randomStart(rng: Rng): RoundStart {
  const street = rng() < 0.6 ? "preflop" : "postflop";
  const blinds = BLIND_LEVELS[randomInt(rng, BLIND_LEVELS.length)];
  const deadPot = street === "postflop" ? blinds.big * (2 + randomInt(rng, 24)) : 0;
  return { street, blinds, deadPot, out: [], stacks: null };
}

function attempt(rng: Rng, players: number, kind: PLQuestionKind, start: RoundStart = randomStart(rng)): PLQuestion | null {
  const { street, blinds, deadPot, stacks } = start;
  const unit = blinds.small;
  const order = actionOrder(players, street);
  let t = startTable(players, blinds, street);
  for (const seat of start.out) t.seats[seat].folded = true;
  const room = (seat: number) => (stacks ? stacks[seat] - t.seats[seat].committed : Infinity);
  const steps: NLStep[] = [];
  const play = (a: NLAction) => {
    const effect = a.kind === "bet" || a.kind === "raise" ? raiseEffect(t.round, a.to!) : null;
    const before = t.round.currentBet;
    t = act(t, a);
    steps.push({ ...a, effect, increase: t.round.currentBet - before });
  };
  let raised = false;
  for (let i = 0; steps.length < MAX_ACTIONS; i++) {
    const seat = order[i % order.length];
    const s = t.seats[seat];
    if (s.folded) continue;
    const due = toCall(t, seat);
    // Round over: everyone in has acted and matched the bet (the big blind's option counts as acting).
    if (s.actedAt !== null && due === 0) return null;
    const live = t.seats.filter((x) => !x.folded).length;
    const ask =
      kind === "first"
        ? steps.length > 0 && (rng() < 0.4 || i >= order.length - 1)
        : s.actedAt !== null && s.committed > 0 && due > 0;
    if (ask) return finish(rng, kind, start, players, steps, t, seat);
    const r = rng();
    const aggressive = kind === "reraise" ? (raised ? 0.5 : 0.8) : 0.3;
    const to = r < aggressive && t.round.currentBet < 40 * blinds.big ? raiseTo(t, seat, deadPot, unit, rng) : 0;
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
  if (stacks) behind = t.seats.map((s, i) => (s.folded ? 0 : stacks[i] - s.committed));
  else {
    // Deep stacks behind, in big blinds; the target is sometimes short of a full pot raise.
    behind = t.seats.map((s) => (s.folded ? 0 : blinds.big * (20 + randomInt(rng, 180))));
    behind[target] = Math.max(behind[target], potMax - own + blinds.big * (5 + randomInt(rng, 40)));
    const room = (potMax - currentBet) / unit;
    if (room >= 3 && rng() < 0.2) behind[target] = currentBet + unit * (1 + randomInt(rng, room - 1)) - own;
  }
  const answer = Math.min(potMax, own + behind[target]);
  const out = start.out.length ? { out: start.out } : {};
  return { kind, street, players, blinds, deadPot, actions, target, behind, currentBet, own, potMax, answer, allIn: answer < potMax, ...out };
}

export function generatePotLimit(rng: Rng, players: number): PLQuestion {
  const kind: PLQuestionKind = rng() < 0.5 ? "first" : "reraise";
  for (let i = 0; i < TRIES; i++) {
    const q = attempt(rng, players, kind);
    if (q) return q;
  }
  for (let i = 0; i < TRIES; i++) {
    const q = attempt(rng, players, "first");
    if (q) return q;
  }
  throw new Error(`No pot-limit scenario for ${players} players`);
}

const pickKind = (rng: Rng): PLQuestionKind => (rng() < 0.5 ? "first" : "reraise");

/**
 * The rest of the preflop round after the POT!: everyone still to match it calls or folds (a stack
 * that cannot cover the call folds), at least one calls. Null if nobody can.
 */
function closeRound(rng: Rng, t: NLTable, q: PLQuestion, stacks: number[]): { steps: NLStep[]; table: NLTable } | null {
  const order = actionOrder(q.players, "preflop");
  const at = order.indexOf(q.target);
  const steps: NLStep[] = [{ seat: q.target, kind: "raise", to: q.answer, effect: raiseEffect(t.round, q.answer), increase: q.answer - t.round.currentBet }];
  let table = act(t, steps[0]);
  const pending = [...order.slice(at + 1), ...order.slice(0, at)].filter((seat) => !table.seats[seat].folded && toCall(table, seat) > 0);
  let callers = 0;
  pending.forEach((seat, k) => {
    const due = toCall(table, seat);
    const can = stacks[seat] - table.seats[seat].committed >= due;
    const last = k === pending.length - 1;
    const call = can && (rng() < 0.5 || (last && callers === 0));
    const step: NLStep = { seat, kind: call ? "call" : "fold", effect: null, increase: 0 };
    table = act(table, step);
    steps.push(step);
    if (call) callers++;
  });
  return callers > 0 ? { steps, table } : null;
}

/** Preflop POT!, the preflop round closing, then a POT! on the flop of the same hand. */
export function generatePotHand(rng: Rng, players: number): PLHand {
  for (let i = 0; i < TRIES; i++) {
    const blinds = BLIND_LEVELS[randomInt(rng, BLIND_LEVELS.length)];
    const stacks = Array.from({ length: players }, () => blinds.big * (60 + randomInt(rng, 190)));
    const pre = attempt(rng, players, pickKind(rng), { street: "preflop", blinds, deadPot: 0, out: [], stacks });
    if (!pre || pre.allIn) continue;
    let closed: ReturnType<typeof closeRound>;
    try {
      closed = closeRound(rng, actAll(startTable(players, blinds, "preflop"), pre.actions), pre, stacks);
    } catch {
      continue; // the engine refused the POT! (the betting was not reopened): deal again
    }
    if (!closed) continue;
    const seats = closed.table.seats;
    const start: RoundStart = {
      street: "postflop",
      blinds,
      deadPot: seats.reduce((n, s) => n + s.committed, 0),
      out: seats.flatMap((s, k) => (s.folded ? [k] : [])),
      stacks: stacks.map((n, k) => n - seats[k].committed),
    };
    for (let j = 0; j < 20; j++) {
      const flop = attempt(rng, players, pickKind(rng), start);
      if (flop) return { players, blinds, stages: [pre, flop], closing: closed.steps };
    }
  }
  throw new Error(`No pot-limit hand for ${players} players`);
}

export const potLimitDrill: DrillDefinition<PLHand> = {
  id: "potLimit",
  supports: (spec) => spec.betting === "PL" && spec.drills.includes("potLimit"),
  playerRange: (spec) => [2, Math.min(spec.maxPlayers, 9)],
  generate: (spec, rng, opts) => {
    const hand = generatePotHand(rng, opts.players);
    // The flop is scenery, dealt after the betting so the seed's betting stays the same.
    if (spec.board) hand.stages[1].board = boardCards(rng, 3);
    return hand;
  },
};

export const startPotLimit = (): PLAnswer => ({ values: [null, null] });
export const stagePoints = (q: PLQuestion, value: number | null) => (value === q.answer ? 1 : 0);
export const potLimitPoints = (h: PLHand, a: PLAnswer) => h.stages.reduce((n, q, k) => n + stagePoints(q, a.values[k] ?? null), 0);
export const potLimitPossible = (h: PLHand) => h.stages.length;
/** The stage being asked: the first without an answer (stages.length when both are answered). */
export const currentStage = (a: PLAnswer) => {
  const k = a.values.findIndex((v) => v === null);
  return k < 0 ? a.values.length : k;
};

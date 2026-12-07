import { randomInt, type Rng } from "@/poker/core/rng";
import { act, minRaiseTo, raiseEffect, startTable, toCall, type NLAction, type NLTable } from "@/poker/betting/noLimit";
import { potRaiseTo } from "@/poker/betting/potLimit";
import { actionOrder, BLIND_LEVELS, type Blinds, type NLStep } from "../noLimit/noLimit";
import type { DrillDefinition } from "../types";
import { sceneBoard } from "../board";

/**
 * Pot-limit POT! drill (06-house-rules, PL maximum raise): players act, someone says "POT!",
 * and the dealer names the total that seat may raise to.
 * - "first": the first POT! of the round (often from a blind, whose blind is part of the call).
 * - "reraise": a player who already bet faces a raise and goes POT!; their own chips count once.
 * Some targets are short and go all-in for less than the pot.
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
  /** Postflop in a board game: the flop, turn or river on the table (scenery only). */
  board?: string[];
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

/** Raise sizes are multiples of the small blind; a third of the raises are full pot. */
function raiseTo(t: NLTable, seat: number, deadPot: number, unit: number, rng: Rng): number {
  const min = minRaiseTo(t.round);
  const max = potRaiseTo(t, seat, deadPot);
  if (max <= min || rng() < 0.35) return max;
  return min + unit * randomInt(rng, Math.floor((max - min) / unit) + 1);
}

function attempt(rng: Rng, players: number, kind: PLQuestionKind): PLQuestion | null {
  const street = rng() < 0.6 ? "preflop" : "postflop";
  const blinds = BLIND_LEVELS[randomInt(rng, BLIND_LEVELS.length)];
  const unit = blinds.small;
  const deadPot = street === "postflop" ? blinds.big * (2 + randomInt(rng, 24)) : 0;
  const order = actionOrder(players, street);
  let t = startTable(players, blinds, street);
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
    if (ask) return finish(rng, kind, street, players, blinds, deadPot, steps, t, seat);
    const r = rng();
    const aggressive = kind === "reraise" ? (raised ? 0.5 : 0.8) : 0.3;
    if (r < aggressive && t.round.currentBet < 40 * blinds.big) {
      play({ seat, kind: t.round.currentBet === 0 ? "bet" : "raise", to: raiseTo(t, seat, deadPot, unit, rng) });
      raised = true;
    } else if (due > 0 && live > 2 && r < aggressive + 0.3) play({ seat, kind: "fold" });
    else play({ seat, kind: due > 0 ? "call" : "check" });
  }
  return null;
}

function finish(
  rng: Rng,
  kind: PLQuestionKind,
  street: PLQuestion["street"],
  players: number,
  blinds: Blinds,
  deadPot: number,
  actions: NLStep[],
  t: NLTable,
  target: number,
): PLQuestion {
  const unit = blinds.small;
  const potMax = potRaiseTo(t, target, deadPot);
  const own = t.seats[target].committed;
  const currentBet = t.round.currentBet;
  // Deep stacks behind, in big blinds; the target is sometimes short of a full pot raise.
  const behind = t.seats.map((s) => (s.folded ? 0 : blinds.big * (20 + randomInt(rng, 180))));
  behind[target] = Math.max(behind[target], potMax - own + blinds.big * (5 + randomInt(rng, 40)));
  const room = (potMax - currentBet) / unit;
  if (room >= 3 && rng() < 0.2) behind[target] = currentBet + unit * (1 + randomInt(rng, room - 1)) - own;
  const answer = Math.min(potMax, own + behind[target]);
  return { kind, street, players, blinds, deadPot, actions, target, behind, currentBet, own, potMax, answer, allIn: answer < potMax };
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

export const potLimitDrill: DrillDefinition<PLQuestion> = {
  id: "potLimit",
  supports: (spec) => spec.betting === "PL" && spec.drills.includes("potLimit"),
  playerRange: (spec) => [2, Math.min(spec.maxPlayers, 9)],
  generate: (spec, rng, opts) => {
    const q = generatePotLimit(rng, opts.players);
    return { ...q, board: sceneBoard(spec, q.street, rng) };
  },
};

export const startPotLimit = (): PLAnswer => ({ value: null });
export const potLimitPoints = (q: PLQuestion, a: PLAnswer) => (a.value === q.answer ? 1 : 0);

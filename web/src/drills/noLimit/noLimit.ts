import type { Rng } from "@/poker/core/rng";
import {
  afterAllIn,
  afterRaise,
  canRaise,
  fullRaiseSize,
  isFullRaise,
  minRaiseTo,
  preflopRound,
  streetRound,
  type NoLimitRound,
} from "@/poker/betting/noLimit";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * No-limit raise drill (TDA 2026 Rules 45-A and 49-A, plan/06-house-rules.md §1).
 * One betting round is played out action by action, then the dealer answers one of:
 * - "minRaise": the player to act wants to raise: what is the smallest total they may raise to?
 * - "reopen": the action is back on a player who already acted, after all-ins: may they raise?
 */
export type NlActionKind = "check" | "bet" | "raise" | "call" | "fold" | "allIn";

export interface NlAction {
  seat: number;
  kind: NlActionKind;
  /** Total bet of this player on the round after the action (0 for check and fold). */
  to: number;
  /** The bet to call before the action. */
  before: number;
  /** A full bet or raise (re-opens the action). False for calls and short all-ins. */
  full: boolean;
}

export type NoLimitKind = "minRaise" | "reopen";

export interface NoLimitQuestion {
  kind: NoLimitKind;
  /** First round (blinds in) or a later one (after the flop / the draw). */
  street: "preflop" | "postflop";
  /** Board games say "preflop" / "after the flop"; draw games "before" / "after the draw". */
  family: "board" | "draw";
  smallBlind: number;
  bigBlind: number;
  players: number;
  actions: NlAction[];
  /** Seat to act now (the question is about them). */
  actor: number;
  /** What the actor already put in on this round by acting, or null if they have not acted. */
  actorActedAt: number | null;
  round: NoLimitRound;
  answer: number | boolean;
}

export interface NoLimitAttempt {
  input: number | boolean | null;
  status: "open" | "correct" | "wrong";
}

const BIG_BLINDS = [100, 200, 400, 1000, 2000] as const;
const MAX_TRIES = 400;

export const noLimitDrill: DrillDefinition<NoLimitQuestion> = {
  id: "noLimit",
  supports: (spec) => spec.betting === "NL" && spec.drills.includes("noLimit"),
  playerRange: (spec) => [3, Math.min(spec.maxPlayers, 9)],
  generate: (spec, rng, opts) => generateNoLimit(rng, opts, spec.family === "draw" ? "draw" : "board"),
};

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pickWeighted = <T extends string>(rng: Rng, weights: Partial<Record<T, number>>): T => {
  const entries = Object.entries(weights) as [T, number][];
  let x = rng() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of entries) if ((x -= w) < 0) return k;
  return entries[entries.length - 1][0];
};

interface Sim {
  round: NoLimitRound;
  actions: NlAction[];
  actedAt: (number | null)[];
  out: boolean[]; // folded or all-in: no more decisions
}

/** One player's action, chosen at random but always legal for a first decision on the round. */
function act(sim: Sim, seat: number, rng: Rng, bb: number, preflop: boolean): void {
  const { round } = sim;
  const unit = bb / 4;
  const posted = preflop && seat === sim.actedAt.length - 1 ? bb : preflop && seat === sim.actedAt.length - 2 ? bb / 2 : 0;
  const owes = round.currentBet > posted;
  const kind = owes
    ? pickWeighted<NlActionKind | "shortAllIn">(rng, { fold: 20, call: 25, raise: 20, shortAllIn: 25, allIn: 10 })
    : pickWeighted<NlActionKind | "shortAllIn">(rng, round.currentBet === 0 ? { check: 35, bet: 50, allIn: 15 } : { check: 45, raise: 40, allIn: 15 });
  const before = round.currentBet;
  const push = (k: NlActionKind, to: number, next: NoLimitRound) => {
    sim.actions.push({ seat, kind: k, to, before, full: to > before && isFullRaise(round, to) });
    sim.round = next;
  };
  switch (kind) {
    case "fold":
      push("fold", 0, round);
      sim.out[seat] = true;
      return;
    case "check":
      push("check", before, round);
      break;
    case "call":
      push("call", before, round);
      break;
    case "bet":
    case "raise": {
      const to = minRaiseTo(round) + (bb / 2) * int(rng, 0, 4);
      push(before === 0 ? "bet" : "raise", to, afterRaise(round, to));
      break;
    }
    case "shortAllIn": {
      const steps = fullRaiseSize(round) / unit;
      const to = before + unit * int(rng, 1, Math.max(1, steps - 1));
      push("allIn", to, afterAllIn(round, to));
      sim.out[seat] = true;
      return;
    }
    case "allIn": {
      const to = minRaiseTo(round) + unit * int(rng, 0, 8);
      push("allIn", to, afterAllIn(round, to));
      sim.out[seat] = true;
      return;
    }
  }
  sim.actedAt[seat] = sim.round.currentBet;
}

/** Plays seats 0..upTo-1 once each (preflop: the blinds are the last two seats). */
function simulate(rng: Rng, players: number, bb: number, preflop: boolean, upTo: number): Sim {
  const sim: Sim = {
    round: preflop ? preflopRound(bb) : streetRound(bb),
    actions: [],
    actedAt: Array(players).fill(null),
    out: Array(players).fill(false),
  };
  for (let seat = 0; seat < upTo; seat++) act(sim, seat, rng, bb, preflop);
  return sim;
}

const aggressive = (a: NlAction) => a.to > a.before;

function minRaiseQuestion(rng: Rng, players: number, bb: number, preflop: boolean): Omit<NoLimitQuestion, "street" | "family" | "smallBlind" | "bigBlind" | "players"> | null {
  const actor = int(rng, 1, players - 1);
  const sim = simulate(rng, players, bb, preflop, actor);
  if (!sim.actions.some(aggressive)) return null;
  // Someone besides the actor must still be able to call a raise.
  const othersLive = sim.out.some((o, s) => s !== actor && !o);
  if (!othersLive) return null;
  return { kind: "minRaise", actions: sim.actions, actor, actorActedAt: null, round: sim.round, answer: minRaiseTo(sim.round) };
}

function reopenQuestion(rng: Rng, players: number, bb: number, preflop: boolean): Omit<NoLimitQuestion, "street" | "family" | "smallBlind" | "bigBlind" | "players"> | null {
  const sim = simulate(rng, players, bb, preflop, players);
  // Action returns to the first player still in who owes more.
  const actor = sim.actedAt.findIndex((at, s) => at !== null && !sim.out[s] && at < sim.round.currentBet);
  if (actor < 0) return null;
  // With every opponent all-in or folded there is nobody to raise: only call or fold remain.
  if (!sim.out.some((o, s) => s !== actor && !o)) return null;
  const actedAt = sim.actedAt[actor]!;
  const since = sim.actions.slice(sim.actions.findIndex((a) => a.seat === actor) + 1);
  if (!since.some((a) => a.kind === "allIn" && aggressive(a))) return null;
  return { kind: "reopen", actions: sim.actions, actor, actorActedAt: actedAt, round: sim.round, answer: canRaise(sim.round, actedAt) };
}

/**
 * Same rng sequence → same question. Half the questions are about re-opening, and those are
 * balanced between "yes" and "no" so guessing does not pay.
 */
export function generateNoLimit(rng: Rng, { players }: DrillOptions, family: NoLimitQuestion["family"] = "board"): NoLimitQuestion {
  if (players < 3) throw new Error("The no-limit drill needs at least 3 players");
  const bigBlind = BIG_BLINDS[int(rng, 0, BIG_BLINDS.length - 1)];
  const preflop = rng() < 0.5;
  const kind: NoLimitKind = rng() < 0.5 ? "minRaise" : "reopen";
  const wantYes = rng() < 0.5;
  const base = { street: preflop ? "preflop" : "postflop", family, smallBlind: bigBlind / 2, bigBlind, players } as const;
  for (let i = 0; i < MAX_TRIES; i++) {
    const q = kind === "minRaise" ? minRaiseQuestion(rng, players, bigBlind, preflop) : reopenQuestion(rng, players, bigBlind, preflop);
    if (q && (kind === "minRaise" || q.answer === wantYes)) return { ...base, ...q };
  }
  // Practically unreachable; a min-raise question with the first player to act always exists.
  const sim = simulate(rng, players, bigBlind, preflop, 0);
  return { ...base, kind: "minRaise", actions: [], actor: 0, actorActedAt: null, round: sim.round, answer: minRaiseTo(sim.round) };
}

export const startAttempt = (): NoLimitAttempt => ({ input: null, status: "open" });
export const isDone = (_q: NoLimitQuestion, a: NoLimitAttempt) => a.status !== "open";

/** Submit a raise-to amount (minRaise) or yes/no (reopen). */
export function answerNoLimit(q: NoLimitQuestion, a: NoLimitAttempt, input: number | boolean): NoLimitAttempt {
  if (isDone(q, a) || typeof input !== typeof q.answer) return a;
  return { input, status: input === q.answer ? "correct" : "wrong" };
}

export const points = (a: NoLimitAttempt) => (a.status === "correct" ? 1 : 0);
export const possiblePoints = () => 1;

export interface NoLimitExplanation {
  currentBet: number;
  /** The last full bet or raise: who made it (null = the big blind / minimum bet) and its size. */
  lastFull: { seat: number | null; from: number; to: number };
  fullRaise: number;
  minRaiseTo: number;
  /** Actions that were all-ins for less than a full raise. */
  shortAllIns: NlAction[];
  /** reopen only: how much more the actor faces now than when they acted. */
  facing: number | null;
}

export function explainNoLimit(q: NoLimitQuestion): NoLimitExplanation {
  const full = [...q.actions].reverse().find((a) => a.full);
  const fullRaise = fullRaiseSize(q.round);
  return {
    currentBet: q.round.currentBet,
    lastFull: full ? { seat: full.seat, from: full.before, to: full.to } : { seat: null, from: 0, to: q.bigBlind },
    fullRaise,
    minRaiseTo: minRaiseTo(q.round),
    shortAllIns: q.actions.filter((a) => a.kind === "allIn" && a.to > a.before && !a.full),
    facing: q.actorActedAt === null ? null : q.round.currentBet - q.actorActedAt,
  };
}

import type { Rng } from "../core/cards";
import { potLimit } from "./potLimit";

/**
 * Pot-limit practice game: six players act at random preflop until someone
 * says "POT!"; the user then has to name the amount of that pot-sized raise.
 *
 * Rules carried over from the Flutter version:
 * - Random blinds come from BLIND_LEVELS (BB = SB x 2) unless custom blinds are set.
 * - Action order UTG, HJ, CO, D, SB, BB. The BB, or a player with no one
 *   left to act after them, always goes POT!; everyone else raises 30%,
 *   calls 20%, folds 20% and goes POT! 30% of the time.
 * - A guess within 5% of the answer counts as correct.
 */

export type Position = "D" | "SB" | "BB" | "UTG" | "HJ" | "CO";

/** Seat order around the table; seat i gets SEAT_POSITIONS[i]. */
export const SEAT_POSITIONS: Position[] = ["D", "SB", "BB", "UTG", "HJ", "CO"];
const ACTION_ORDER: Position[] = ["UTG", "HJ", "CO", "D", "SB", "BB"];

export const BLIND_LEVELS = [100, 200, 400, 600, 1500, 3000];
export const GUESS_TOLERANCE = 0.05;

export interface Seat {
  position: Position;
  /** Stack at the start of the hand. */
  stack: number;
  /** Chips put in on this street. */
  bet: number;
  folded: boolean;
  allIn: boolean;
  history: string[];
}

export interface PotQuestion {
  actor: number;
  /** The correct answer: what POT! raises to (capped by the actor's stack). */
  answer: number;
  /** Uncapped pot limit. */
  potLimit: number;
  currentPot: number;
  callAmount: number;
  /** Bets from the other players that make up the current pot. */
  contributions: { position: Position; amount: number }[];
  isAllIn: boolean;
}

export interface PotGameState {
  sb: number;
  bb: number;
  seats: Seat[];
  /** Seat index whose turn it is. */
  toAct: number;
  /** Size of the last full raise (the minimum raise increment). */
  lastRaiseSize: number;
  question: PotQuestion | null;
  /** True once every player is folded or all-in without a POT!; deal a new hand. */
  stalled: boolean;
}

export function randomBlinds(rng: Rng = Math.random): { sb: number; bb: number } {
  const sb = BLIND_LEVELS[Math.floor(rng() * BLIND_LEVELS.length)];
  return { sb, bb: sb * 2 };
}

/** Normalises user-entered blinds the same way the Flutter app did. */
export function sanitizeBlinds(sb: number, bb: number): { sb: number; bb: number } {
  const s = Math.max(10, Math.floor(sb) || 10);
  let b = Math.max(10, Math.floor(bb) || 10);
  if (s >= b) b = s * 2;
  return { sb: s, bb: b };
}

function amountStep(sb: number): number {
  if (sb >= 4000) return 1000;
  if (sb >= 1500) return 500;
  return 100;
}

const maxBet = (s: PotGameState) => Math.max(...s.seats.map((p) => p.bet));
const isActive = (p: Seat) => !p.folded && !p.allIn;

export function newHand(sb: number, bb: number, numberOfPlayers = 6, rng: Rng = Math.random): PotGameState {
  const seats: Seat[] = Array.from({ length: numberOfPlayers }, (_, i) => ({
    position: SEAT_POSITIONS[i % SEAT_POSITIONS.length],
    stack: Math.max(Math.floor(rng() * 599) * 500 + 500, sb * 5, bb * 2),
    bet: 0,
    folded: false,
    allIn: false,
    history: [],
  }));
  for (const [pos, amount] of [["SB", sb], ["BB", bb]] as const) {
    const seat = seats.find((p) => p.position === pos);
    if (seat) {
      seat.bet = amount;
      seat.history.push(`${pos}: ${amount.toLocaleString("en-US")}`);
    }
  }
  const state: PotGameState = { sb, bb, seats, toAct: 0, lastRaiseSize: bb, question: null, stalled: false };
  state.toAct = firstToAct(state, null);
  return state;
}

/** Next active seat in action order after `from` (or the first one when from is null); -1 if none. */
function firstToAct(state: PotGameState, from: number | null): number {
  const start = from === null ? -1 : ACTION_ORDER.indexOf(state.seats[from].position);
  for (let k = 1; k <= ACTION_ORDER.length; k++) {
    const pos = ACTION_ORDER[(start + k + ACTION_ORDER.length) % ACTION_ORDER.length];
    const idx = state.seats.findIndex((p) => p.position === pos && isActive(p));
    if (idx !== -1) return idx;
  }
  return -1;
}

/** The POT! question for the seat about to act. */
export function potQuestionFor(state: PotGameState, actor: number): PotQuestion {
  const others = state.seats.filter((_, i) => i !== actor);
  const currentPot = others.reduce((s, p) => s + p.bet, 0);
  const callAmount = maxBet(state);
  const limit = potLimit(currentPot, callAmount);
  const stack = state.seats[actor].stack;
  return {
    actor,
    answer: Math.min(limit, stack),
    potLimit: limit,
    currentPot,
    callAmount,
    contributions: others.filter((p) => p.bet > 0).map((p) => ({ position: p.position, amount: p.bet })),
    isAllIn: stack <= limit,
  };
}

function putIn(seat: Seat, total: number) {
  seat.bet = Math.min(total, seat.stack);
  if (seat.bet >= seat.stack) seat.allIn = true;
}

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Plays one action for the seat to act. Mutates and returns `state`.
 * After a POT! the state carries `question`; the hand stops there.
 */
export function step(state: PotGameState, rng: Rng = Math.random): PotGameState {
  if (state.question || state.stalled) return state;
  const actor = state.toAct;
  if (actor < 0) {
    state.stalled = true;
    return state;
  }
  const seat = state.seats[actor];
  const othersActive = state.seats.some((p, i) => i !== actor && isActive(p));
  const top = maxBet(state);

  const goPot = () => {
    const q = potQuestionFor(state, actor);
    putIn(seat, q.answer);
    seat.history.push("POT!");
    state.question = q;
  };

  if (seat.position === "BB" || !othersActive) {
    goPot();
    return state;
  }

  const roll = Math.floor(rng() * 100);
  if (roll < 30) {
    const limit = potQuestionFor(state, actor).answer;
    const minTo = top + state.lastRaiseSize;
    if (limit < minTo) {
      // Not enough room for a full raise: shove if that is all they have, else just call.
      if (seat.stack <= limit) {
        putIn(seat, seat.stack);
        seat.history.push(`ALL-IN: ${fmt(seat.bet)}`);
      } else {
        putIn(seat, top);
        seat.history.push(`CALL: ${fmt(top)}`);
      }
    } else {
      const unit = amountStep(state.sb);
      const steps = Math.floor((limit - minTo) / unit) + 1;
      const raiseTo = minTo + Math.floor(rng() * steps) * unit;
      state.lastRaiseSize = Math.max(state.lastRaiseSize, raiseTo - top);
      putIn(seat, raiseTo);
      seat.history.push(seat.allIn ? `ALL-IN: ${fmt(seat.bet)}` : `RAISE: ${fmt(raiseTo)}`);
    }
  } else if (roll < 50) {
    putIn(seat, top);
    if (seat.allIn && seat.bet < top) seat.history.push(`ALL-IN: ${fmt(seat.bet)}`);
    else if (seat.position === "SB") seat.history.splice(0, seat.history.length, `CALL: ${fmt(top)}`);
    else seat.history.push(`CALL: ${fmt(top)}`);
  } else if (roll < 70) {
    seat.folded = true;
    seat.history.push("FOLD");
  } else {
    goPot();
    return state;
  }

  state.toAct = firstToAct(state, actor);
  if (state.toAct < 0) state.stalled = true;
  return state;
}

export function isGuessCorrect(guess: number, answer: number): boolean {
  if (guess === answer) return true;
  return answer > 0 && guess >= answer * (1 - GUESS_TOLERANCE) && guess <= answer * (1 + GUESS_TOLERANCE);
}

/** Deep copy, so React state updates see a new object. */
export function cloneState(state: PotGameState): PotGameState {
  return {
    ...state,
    seats: state.seats.map((s) => ({ ...s, history: [...s.history] })),
    question: state.question ? { ...state.question, contributions: [...state.question.contributions] } : null,
  };
}

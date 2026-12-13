import { randomInt, type Rng } from "@/poker/core/rng";
import {
  act,
  canRaise,
  facedIncrease,
  minRaiseTo,
  raiseEffect,
  startTable,
  toCall,
  type NLAction,
  type NLTable,
  type RaiseEffect,
} from "@/poker/betting/noLimit";
import type { DrillDefinition } from "../types";
import { sceneBoard } from "../board";
import { generateChips, type ChipQuestion } from "./chips";

/**
 * NL minimum raise / re-open drill (TDA 45, 49-A; APT minimum raise example).
 * - "minRaise": after some action, what is the smallest total the next player may raise to?
 * - "reopen": after short or full all-ins, the action is back on the first bettor: may they raise?
 * - "chips": a player with chips already out adds more without a word: call or raise (./chips)?
 */
export type NLQuestionKind = "minRaise" | "reopen" | "chips";

export interface Blinds {
  small: number;
  big: number;
}

export interface NLStep extends NLAction {
  /** Effect of a bet / raise / all-in on the round (null for calls, checks and folds). */
  effect: RaiseEffect | null;
  /** How much this action raised the highest bet (0 for calls, checks, folds). */
  increase: number;
}

export interface NLQuestion {
  kind: NLQuestionKind;
  street: "preflop" | "postflop";
  players: number;
  blinds: Blinds;
  actions: NLStep[];
  /** Whose turn it is when the question is asked. */
  target: number;
  /** Highest bet and last full bet/raise when the question is asked. */
  currentBet: number;
  lastFull: number;
  minRaiseTo: number;
  /** reopen: how much the bet went up since the target last acted, and the answer. */
  faced: number;
  canRaise: boolean;
  /** chips: what the target did with their chips, and the ruling. */
  chips?: ChipQuestion;
  /** Postflop in a board game: the flop, turn or river on the table (scenery only). */
  board?: string[];
}

export interface NLAnswer {
  /** minRaise: the amount entered; reopen: true = "may raise"; chips: the round total chosen. null = not answered yet. */
  value: number | boolean | null;
}

export const BLIND_LEVELS: readonly Blinds[] = [
  { small: 100, big: 200 },
  { small: 200, big: 400 },
  { small: 500, big: 1000 },
  { small: 1000, big: 2000 },
  { small: 2500, big: 5000 },
];

export const pick = <T>(rng: Rng, items: readonly T[]): T => items[randomInt(rng, items.length)];

/**
 * Order of action. Preflop: the player after the big blind first; heads-up the small blind (the button).
 * Postflop: the first live seat left of the button, so seat 0 (SB); heads-up the big blind, the button acts last.
 */
export function actionOrder(players: number, street: NLQuestion["street"]): number[] {
  const seats = Array.from({ length: players }, (_, i) => i);
  if (players === 2) return street === "preflop" ? [0, 1] : [1, 0];
  return street === "postflop" ? seats : [...seats.slice(2), 0, 1];
}

/** A full raise: the last full raise plus 0–4 small-blind units, sometimes double the bet. */
function fullRaiseTo(t: NLTable, rng: Rng, unit: number): number {
  const { currentBet, lastRaiseSize, bigBlind } = t.round;
  const size = Math.max(lastRaiseSize, bigBlind);
  const extra = pick(rng, [0, 0, unit, 2 * unit, 4 * unit, size]);
  return currentBet + size + extra;
}

/** An all-in that raises by less than a full raise (needs a bet to raise and room for one unit). */
function shortAllInTo(t: NLTable, rng: Rng, unit: number, maxIncrease = t.round.lastRaiseSize - unit): number | null {
  if (t.round.currentBet === 0 || maxIncrease < unit) return null;
  return t.round.currentBet + unit * (1 + randomInt(rng, Math.floor(maxIncrease / unit)));
}

export class Builder {
  t: NLTable;
  steps: NLStep[] = [];
  constructor(
    players: number,
    readonly blinds: Blinds,
    street: NLQuestion["street"],
  ) {
    this.t = startTable(players, blinds, street);
  }
  do(a: NLAction) {
    const effect = a.kind === "bet" || a.kind === "raise" || a.kind === "allIn" ? raiseEffect(this.t.round, a.to ?? 0) : null;
    const before = this.t.round.currentBet;
    this.t = act(this.t, a);
    this.steps.push({ ...a, effect, increase: this.t.round.currentBet - before });
  }
  /** Calls (or checks) or folds, whichever is legal; never leaves only one player in. */
  passive(seat: number, rng: Rng, foldChance = 0.35) {
    const live = this.t.seats.filter((s) => !s.folded).length;
    if (toCall(this.t, seat) === 0) this.do({ seat, kind: "check" });
    else if (live > 2 && rng() < foldChance) this.do({ seat, kind: "fold" });
    else this.do({ seat, kind: "call" });
  }
  aggressive(seat: number, rng: Rng) {
    const to = fullRaiseTo(this.t, rng, this.blinds.small);
    this.do({ seat, kind: this.t.round.currentBet === 0 ? "bet" : "raise", to });
  }
}

export function finish(b: Builder, kind: NLQuestionKind, street: NLQuestion["street"], players: number, target: number): NLQuestion {
  const { t } = b;
  return {
    kind,
    street,
    players,
    blinds: b.blinds,
    actions: b.steps,
    target,
    currentBet: t.round.currentBet,
    lastFull: t.round.lastRaiseSize,
    minRaiseTo: minRaiseTo(t.round),
    faced: facedIncrease(t, target),
    canRaise: canRaise(t, target),
  };
}

/** Some players act, then we ask the next player (who has not acted) for their minimum raise. */
export function generateMinRaise(rng: Rng, players: number): NLQuestion {
  const street = rng() < 0.5 ? "preflop" : "postflop";
  const blinds = pick(rng, BLIND_LEVELS);
  const order = actionOrder(players, street);
  const acting = 1 + randomInt(rng, Math.min(order.length - 1, 4));
  const b = new Builder(players, blinds, street);
  // Half the questions end on a short all-in: the trap is to count its increase as the raise size.
  const endShort = rng() < 0.5;
  for (let i = 0; i < acting; i++) {
    const seat = order[i];
    const last = i === acting - 1;
    const short = last && endShort ? shortAllInTo(b.t, rng, blinds.small) : null;
    if (short !== null) b.do({ seat, kind: "allIn", to: short });
    else if (i === 0 ? rng() < 0.85 : rng() < 0.45) b.aggressive(seat, rng);
    else if (rng() < 0.4 && shortAllInTo(b.t, rng, blinds.small) !== null) b.do({ seat, kind: "allIn", to: shortAllInTo(b.t, rng, blinds.small)! });
    else b.passive(seat, rng);
  }
  return finish(b, "minRaise", street, players, order[acting]);
}

type ReopenCase = "short" | "full" | "cumShort" | "cumFull" | "shortThenRaise";

/** The first bettor bets, others go all-in (short or full) or call/fold, and the action returns to the bettor. */
export function generateReopen(rng: Rng, players: number): NLQuestion {
  const street = rng() < 0.5 ? "preflop" : "postflop";
  const blinds = pick(rng, BLIND_LEVELS);
  const unit = blinds.small;
  const order = actionOrder(players, street);
  const [opener, ...rest] = order;
  // Even split of yes / no answers; the two-all-in cases need a third player.
  const yes = rng() < 0.5;
  const cases: ReopenCase[] = yes ? (players >= 3 ? ["full", "cumFull", "shortThenRaise"] : ["full"]) : players >= 3 ? ["short", "cumShort"] : ["short"];
  const kase = pick(rng, cases);
  const specials = kase === "short" || kase === "full" ? 1 : 2;
  // Players who go all-in / raise: `specials` of the others, in order of action.
  const slots = rest.map((_, i) => i);
  const chosen: number[] = [];
  while (chosen.length < specials) {
    const i = slots.splice(randomInt(rng, slots.length), 1)[0];
    chosen.push(i);
  }
  chosen.sort((a, b) => a - b);

  const b = new Builder(players, blinds, street);
  // The opener's raise is at least 4 units, so two short all-ins can stay below it.
  const minSize = Math.max(blinds.big, 4 * unit);
  const size = minSize + unit * randomInt(rng, 5);
  b.do({ seat: opener, kind: street === "postflop" ? "bet" : "raise", to: b.t.round.currentBet + size });
  const full = b.t.round.lastRaiseSize;
  let shortSoFar = 0;
  rest.forEach((seat, i) => {
    const k = chosen.indexOf(i);
    if (k < 0) return b.passive(seat, rng, 0.4);
    const cur = b.t.round.currentBet;
    if (kase === "full") return b.do({ seat, kind: "allIn", to: cur + full + unit * randomInt(rng, 4) });
    if (kase === "short") return b.do({ seat, kind: "allIn", to: shortAllInTo(b.t, rng, unit)! });
    if (kase === "shortThenRaise") {
      if (k === 0) return b.do({ seat, kind: "allIn", to: shortAllInTo(b.t, rng, unit)! });
      return b.aggressive(seat, rng);
    }
    // Two short all-ins, each below a full raise: together below it (cumShort) or reaching it (cumFull).
    if (k === 0) {
      const inc = unit * (1 + randomInt(rng, (kase === "cumShort" ? full - 2 * unit : full - unit) / unit));
      shortSoFar = inc;
      return b.do({ seat, kind: "allIn", to: cur + inc });
    }
    const inc =
      kase === "cumShort"
        ? unit * (1 + randomInt(rng, (full - shortSoFar - unit) / unit)) // sum ≤ full - unit
        : full - shortSoFar + unit * randomInt(rng, shortSoFar / unit); // full ≤ sum, inc ≤ full - unit
    return b.do({ seat, kind: "allIn", to: cur + inc });
  });
  return finish(b, "reopen", street, players, opener);
}

export function generateNoLimit(rng: Rng, players: number): NLQuestion {
  return pick(rng, [generateMinRaise, generateReopen, generateChips])(rng, players);
}

export const noLimitDrill: DrillDefinition<NLQuestion> = {
  id: "noLimit",
  supports: (spec) => spec.betting === "NL" && spec.drills.includes("noLimit"),
  playerRange: (spec) => [2, Math.min(spec.maxPlayers, 9)],
  generate: (spec, rng, { players }) => {
    const q = generateNoLimit(rng, players);
    return { ...q, board: sceneBoard(spec, q.street, rng) };
  },
};

export const startNoLimit = (): NLAnswer => ({ value: null });
export const isAnswered = (a: NLAnswer) => a.value !== null;
/** The right answer: a total (minimum raise, chip ruling) or yes / no (reopen). */
export const answerOf = (q: NLQuestion): number | boolean => (q.chips ? q.chips.ruling.to : q.kind === "minRaise" ? q.minRaiseTo : q.canRaise);
export const isCorrect = (q: NLQuestion, a: NLAnswer) => a.value === answerOf(q);
export const noLimitPoints = (q: NLQuestion, a: NLAnswer) => (isAnswered(a) && isCorrect(q, a) ? 1 : 0);

/** All-ins in the question that raised by less than a full raise (the usual trap). */
export const shortAllIns = (q: NLQuestion) => q.actions.filter((s) => s.effect === "short");

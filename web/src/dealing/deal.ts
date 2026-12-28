import { deckFor, shuffle, type Rng } from "@/poker/core/cards";
import { createRng, randomSeed } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";
import { act, type NLAction, type NLTable } from "@/poker/betting/noLimit";
import { BLINDS, canBet, live, nextToAct, openStreet, openTable, smallBlind } from "./betting";
import { decide, saysPot } from "./players";
import { PREP, type PrepMove } from "./shuffle";
import type { Landing } from "./pitch";
import type { Spread } from "./ribbon";
import { halves, nextParts, nextToShow, payouts, potsOf, splitParts, uncalled, type Half, type Payout } from "./showdown";

/**
 * One hand of a board game as the dealer runs it: one card at a time from the left of the button; point at
 * each player to act, muck folded cards and pull in what lay before them, give back an uncalled bet, pull the bets in; tap, burn and open
 * before each later round; at the end have the hands shown in order and push each pot to its winner.
 * Hi/Lo: a pot with a low is cut in two first, and each half pushed to its own winner.
 * Last, the cards are swept back to the deck and the button goes on.
 * All in with cards to come: every hand is shown first, then the board is only burned and opened.
 * Some things go in any order: a folded player's cards and chips, and, when one player wins it all, the pots and
 * the losers' bets, which need not be pulled in first. The winner's own bet may stay where it is (user decision 2026-12-28).
 * All-ins of different sizes: the pots are made on the table, one after the other. Every bet is cut to the shortest
 * all-in left, that much of each goes in, and what remains makes the next pot (user decision 2026-12-28).
 * A move out of order changes nothing and says why, so the hand goes on.
 */
export type Place = number | "burn" | "board";
export type DealStep = PrepMove | "deal" | "bet" | "potSize" | "muck" | "take" | "count" | "return" | "change" | "collect" | "pots" | "tap" | "burn" | "flop" | "flip" | "spread" | "turn" | "river" | "place" | "show" | "halve" | "split" | "push" | "sweep" | "button" | "done";
/** `front`: the turn or river is opened in front of the dealer first, then slid into line ("place"). Both ways are right. */
export type DealAction =
  | { type: "prep"; move: PrepMove | "skip"; spread?: Spread }
  | { type: "card"; to: Place; front?: boolean; landing?: Landing }
  | { type: "tap" | "flip" | "spread" | "place" }
  | { type: "point" | "muck" | "return" | "show"; seat: number }
  /** The bets are cut to the size of this all-in, the shortest one left. */
  | { type: "match"; seat: number }
  | { type: "collect"; seats: readonly number[] }
  /** An all-in bet counted out; the change for one big chip; what a pot bet comes to. All are said as an amount. */
  | { type: "count" | "change" | "potSize"; seat: number; amount: number }
  /** All at once instead: what the pot the bets belong to and each new side pot come to, in that order. */
  | { type: "pots"; amounts: readonly number[] }
  /** The pot in stacks, one for each winner in the order of the payouts. */
  | { type: "split"; pot: number; half?: Half; shares: readonly number[] }
  /** The pot in two: the high half, then the low half. */
  | { type: "halve"; pot: number; shares: readonly number[] }
  | { type: "push"; pot: number; seat: number; half?: Half }
  /** Bets still out in front of the losers, straight to the winner of everything. */
  | { type: "award"; seats: readonly number[]; seat: number }
  | { type: "sweep"; cards: readonly string[] }
  | { type: "button"; seat: number };
export type DealMistake =
  | "wrongSeat" | "dealFirst" | "tapFirst" | "burnFirst" | "alreadyBurned" | "dealtAlready" | "boardFull" | "flopFirst" | "flipFirst" | "placeFirst"
  | "wrongTurn" | "roundOver" | "notClosed" | "muckFirst" | "takeFirst" | "onlyFolded" | "stillIn" | "returnFirst" | "collectFirst" | "showFirst" | "wrongShow" | "sideFirst" | "notWinner" | "pushFirst"
  | "shuffleFirst" | "riffleNow" | "stripNow" | "cutNow"
  | "potSizeFirst" | "wrongPotSize"
  | "countFirst" | "potsFirst" | "wrongPots" | "matchFirst" | "notShortest" | "changeFirst" | "splitFirst" | "wrongCount" | "wrongChange" | "wrongSplit" | "wrongOdd"
  | "halveFirst" | "wrongOddHalf" | "notHalfWinner"
  | "handNotOver" | "sweepFirst" | "wrongButton" | "buttonFirst";

export interface DealState {
  /** The game: how many cards a player gets, and how hands and bets are judged. */
  readonly spec: VariantSpec;
  readonly players: number;
  readonly button: number;
  /** Decides what the players do. */
  readonly seed: string;
  /** Cards still in the stub, top first. */
  readonly stub: readonly string[];
  readonly hands: readonly (readonly string[])[];
  readonly burns: readonly string[];
  readonly board: readonly string[];
  readonly step: DealStep;
  /** Steps of getting the deck ready already done. */
  readonly prep: number;
  /** Chips behind, by seat. */
  readonly stacks: readonly number[];
  /** This round's bets still in front of each seat. */
  readonly front: readonly number[];
  /** What each seat has in the pot. */
  readonly paid: readonly number[];
  /** Chips in each pot in the middle, main pot first. */
  readonly pots: readonly number[];
  /** Making the pots: how much of each bet goes into the last one. Null until the bets are cut, and in every other step. */
  readonly cut: readonly number[] | null;
  readonly table: NLTable;
  /** The seat to act; null when the round is over. */
  readonly turn: number | null;
  /** What was done on this round, in order. */
  readonly street: readonly NLAction[];
  /** How many times a player has acted in the hand. */
  readonly turns: number;
  /** The all-in of this hand has been counted. */
  readonly counted: boolean;
  /** Change has been given in this hand: once is enough. */
  readonly changed: boolean;
  /** Who called with one chip that is worth more than the bet. The bet in `front` is what was called. */
  readonly over: { readonly seat: number; readonly chip: number } | null;
  readonly shown: readonly boolean[];
  /** The seat that wins everything while bets are still out: pots and bets go to it in any order. Null in every other hand. */
  readonly sole: number | null;
  /** Pot parts still to be pushed, main pot first. */
  readonly payouts: readonly Payout[];
  /** The half whose shares are being cut; null when the pot has no halves or they are cut. */
  readonly half: Half | null;
  /** Pot parts already pushed. */
  readonly won: readonly Payout[];
  /** Cards back on the deck after the hand. */
  readonly swept: readonly string[];
}

export interface DealOutcome {
  state: DealState;
  mistake: DealMistake | null;
}

export interface DealSetup {
  button?: number;
  stacks?: readonly number[];
  deck?: readonly string[];
}

export function startDeal(spec: VariantSpec, players: number, rng: Rng, setup: DealSetup = {}): DealState {
  if (!Number.isInteger(players) || players < 2 || players > 9 || players * spec.holeCards + 8 > deckFor(spec.deck).length) throw new Error(`Bad player count ${players}`);
  const button = setup.button ?? Math.floor(rng() * players);
  const table = openTable(players, button);
  const front = table.seats.map((s) => s.committed);
  const none = front.map(() => 0);
  return {
    spec,
    players,
    button,
    seed: randomSeed(rng),
    stub: setup.deck ?? shuffle(deckFor(spec.deck), rng),
    hands: front.map(() => []),
    burns: [],
    board: [],
    step: "deal",
    prep: PREP.length,
    stacks: front.map((f, i) => (setup.stacks?.[i] ?? 100 * BLINDS.big) - f),
    front,
    paid: none,
    pots: [],
    cut: null,
    table,
    turn: null,
    street: [],
    turns: 0,
    counted: false,
    changed: false,
    over: null,
    shown: front.map(() => false),
    sole: null,
    payouts: [],
    half: null,
    won: [],
    swept: [],
  };
}

/** The same hand with the deck still to be spread, washed and shuffled. What is dealt was settled before: the shuffle is for the hands. */
export const withPrep = (s: DealState): DealState => ({ ...s, prep: 0, step: PREP[0] });

/** The seat that gets the next card, or null once everybody has a full hand. */
export function nextSeat(s: DealState): number | null {
  const dealt = s.hands.reduce((n, h) => n + h.length, 0);
  return dealt < s.players * s.spec.holeCards ? (s.button + 1 + dealt) % s.players : null;
}

/** The five cards that will make the board, in order: one burn before the flop, the turn and the river. */
export function boardCards(start: DealState): string[] {
  const first = start.players * start.spec.holeCards + 1;
  return [0, 1, 2, 4, 6].map((i) => start.stub[first + i]);
}

/** Every card dealt, burned or opened that is not back on the deck. */
export const onTable = (s: DealState) => [...s.hands.flat(), ...s.burns, ...s.board].filter((c) => !s.swept.includes(c));
const nextButton = (s: DealState) => (s.button + 1) % s.players;

const lastSeat = (s: DealState) => s.street[s.street.length - 1].seat;
/** Named in a move only when there is one, so that moves compare as they are. */
const named = (half: Half | null | undefined) => (half ? { half } : {});

/** Seats whose bets still have to go to the winner of everything. */
export const owing = (s: DealState) => s.front.flatMap((f, i) => (f > 0 && i !== s.sole ? [i] : []));

/** Who may be given everything right now, bets in front included: the last player left once the folded cards are gone, or the one winner at the showdown. */
export function takesAll(s: DealState): number | null {
  if (s.sole !== null) return s.step === "push" ? s.sole : null;
  const left = live(s.table);
  return left.length === 1 && (s.step === "take" || s.step === "return" || s.step === "collect") ? left[0] : null;
}

/** Every bet counted as if it lay in the last pot. */
export const gathered = (s: DealState): DealState => ({
  ...s,
  paid: s.paid.map((p, i) => p + s.front[i]),
  front: s.front.map(() => 0),
  pots: [...s.pots.slice(0, -1), (s.pots.at(-1) ?? 0) + s.front.reduce((a, b) => a + b, 0)],
});
/** What the last pot and the side pots after it have to come to. */
export const rightPots = (s: DealState): number[] => potsOf(gathered(s)).slice(Math.max(s.pots.length - 1, 0)).map((p) => p.amount);
/** Of each bet, what belongs in the last pot. */
function due(s: DealState): number[] {
  const { level } = potsOf(gathered(s))[s.pots.length - 1];
  return s.front.map((f, i) => Math.min(Math.max(level - s.paid[i], 0), f));
}
/** The players whose whole bet is as small as the next pot allows. */
function shortest(s: DealState): number[] {
  const part = due(s);
  return s.front.flatMap((f, i) => (f > 0 && part[i] === f ? [i] : []));
}
/** What the dealer can pull in of a seat's bet now. */
export const reachable = (s: DealState, seat: number) => (s.step === "pots" && s.cut ? s.cut[seat] : s.front[seat]);
/** The amounts can be worked out instead: more than one pot is to be made, and none is yet. */
export const maySum = (s: DealState) => s.step === "pots" && rightPots(s).length > 1 && s.front.every((f, i) => f === s.table.seats[i].committed || s.table.seats[i].folded);

/** After the last bets the hands may be shown with the bets still out. */
export const mayShow = (s: DealState) => s.step === "show" || ((s.step === "collect" || s.step === "pots") && s.board.length === 5 && live(s.table).length > 1 && nextToShow(s) !== null);

/** The right move now, or null when the last pot is pushed. */
export function expectedAction(s: DealState): DealAction | null {
  if (s.prep < PREP.length) return { type: "prep", move: PREP[s.prep] };
  switch (s.step) {
    case "done":
      return null;
    case "tap":
    case "flip":
    case "spread":
    case "place":
      return { type: s.step };
    case "deal":
      return { type: "card", to: nextSeat(s)! };
    case "burn":
      return { type: "card", to: "burn" };
    case "bet":
      return { type: "point", seat: s.turn! };
    case "potSize":
      return { type: "potSize", seat: s.turn!, amount: decide(s, s.turn!).to! };
    case "muck":
      return { type: "muck", seat: lastSeat(s) };
    case "take":
      return { type: "collect", seats: [lastSeat(s)] };
    case "count":
      return { type: "count", seat: lastSeat(s), amount: s.front[lastSeat(s)] };
    case "change":
      return { type: "change", seat: s.over!.seat, amount: s.over!.chip - s.front[s.over!.seat] };
    case "split":
      return { type: "split", pot: s.payouts[s.payouts.length - 1].pot, ...named(s.half), shares: splitParts(s).map((p) => p.amount) };
    case "halve":
      return { type: "halve", pot: s.payouts[s.payouts.length - 1].pot, shares: halves(nextParts(s.payouts)) };
    case "return":
      return { type: "return", seat: uncalled(s)!.seat };
    case "collect":
      return { type: "collect", seats: s.front.flatMap((f, i) => (f > 0 ? [i] : [])) };
    case "pots":
      return s.cut ? { type: "collect", seats: s.cut.flatMap((n, i) => (n > 0 ? [i] : [])) } : { type: "match", seat: shortest(s)[0] };
    case "show":
      return { type: "show", seat: nextToShow(s)! };
    case "push": {
      if (s.sole !== null) {
        const out = owing(s);
        return out.length > 0 ? { type: "award", seats: out, seat: s.sole } : { type: "push", pot: s.pots.findLastIndex((p) => p > 0), seat: s.sole };
      }
      const { pot, seat, half } = s.payouts[s.payouts.length - 1];
      return { type: "push", pot, seat, ...named(half) };
    }
    case "sweep":
      return { type: "sweep", cards: onTable(s) };
    case "button":
      return { type: "button", seat: nextButton(s) };
    default:
      return { type: "card", to: "board" };
  }
}

/** What has to be finished before cards or bets may move on. */
const UNFINISHED: Partial<Record<DealStep, DealMistake>> = {
  deal: "dealFirst",
  bet: "notClosed",
  potSize: "potSizeFirst",
  muck: "muckFirst",
  take: "takeFirst",
  count: "countFirst",
  return: "returnFirst",
  change: "changeFirst",
  collect: "collectFirst",
  pots: "potsFirst",
  show: "showFirst",
  halve: "halveFirst",
  split: "splitFirst",
  push: "pushFirst",
  sweep: "sweepFirst",
  button: "buttonFirst",
};

function cardMistake(s: DealState, to: Place): DealMistake | null {
  if (s.step === "deal" && typeof to === "number") return to === nextSeat(s) ? null : "wrongSeat";
  const unfinished = UNFINISHED[s.step];
  if (unfinished) return unfinished;
  if (typeof to === "number") return "dealtAlready";
  if (s.step === "tap") return "tapFirst";
  if (s.step === "place") return "placeFirst";
  if (to === "burn") return s.step === "burn" ? null : "alreadyBurned";
  if (s.step === "burn") return "burnFirst";
  return s.step === "flop" || s.step === "turn" || s.step === "river" ? null : "boardFull";
}

function pushMistake(s: DealState, { pot, seat, half }: DealAction & { type: "push" }): DealMistake | null {
  const all = takesAll(s);
  if (all !== null) return seat !== all ? "notWinner" : s.pots[pot] > 0 ? null : (UNFINISHED[s.step] ?? "roundOver");
  if (s.step !== "push") return UNFINISHED[s.step] ?? "roundOver";
  if (pot !== s.payouts[s.payouts.length - 1].pot) return "sideFirst";
  const parts = nextParts(s.payouts);
  if (parts.some((p) => p.seat === seat && p.half === half)) return null;
  return parts[0].half ? "notHalfWinner" : "notWinner";
}

function awardMistake(s: DealState, seat: number): DealMistake | null {
  const all = takesAll(s);
  if (all === null) return UNFINISHED[s.step] ?? "roundOver";
  return seat === all ? null : "notWinner";
}

function collectMistake(s: DealState, seats: readonly number[]): DealMistake | null {
  if (s.step === "take" || (s.step === "muck" && s.front[lastSeat(s)] > 0)) return seats.length === 1 && seats[0] === lastSeat(s) ? null : "onlyFolded";
  // The shortest all-in pulled in first cuts the others by itself.
  if (s.step === "pots") return s.cut || seats.every((i) => shortest(s).includes(i)) ? null : "matchFirst";
  const out = s.front.some((f) => f > 0) && !needsPots(s);
  return s.step === "collect" || (out && (s.step === "show" || s.sole !== null)) ? null : (UNFINISHED[s.step] ?? "roundOver");
}

function prepMistake(s: DealState, move: PrepMove | "skip"): DealMistake | null {
  const now = PREP[s.prep];
  if (move === "skip" || move === now) return null;
  return now === "riffle" ? "riffleNow" : now === "strip" ? "stripNow" : now === "cut" ? "cutNow" : "shuffleFirst";
}

const WRONG_AMOUNT = { count: "wrongCount", change: "wrongChange", potSize: "wrongPotSize" } as const;

/** Counting, changing, naming a pot bet and splitting: whether the amounts are right. */
function chipMistake(s: DealState, a: DealAction & { type: "count" | "change" | "potSize" | "halve" | "split" }): DealMistake | null {
  const now = expectedAction(s);
  if (s.step !== a.type) return UNFINISHED[s.step] ?? "roundOver";
  if (a.type !== "split" && a.type !== "halve") return now?.type === a.type && now.seat === a.seat && now.amount === a.amount ? null : WRONG_AMOUNT[a.type];
  const right = a.type === "halve" ? halves(nextParts(s.payouts)) : splitParts(s).map((p) => p.amount);
  if (a.shares.length === right.length && a.shares.every((n, i) => n === right[i])) return null;
  const sorted = (list: readonly number[]) => [...list].sort((x, y) => x - y).join();
  return sorted(a.shares) === sorted(right) ? (a.type === "halve" ? "wrongOddHalf" : "wrongOdd") : "wrongSplit";
}

function potsMistake(s: DealState, amounts: readonly number[]): DealMistake | null {
  if (!maySum(s)) return UNFINISHED[s.step] ?? "roundOver";
  const right = rightPots(s);
  return amounts.length === right.length && amounts.every((n, i) => n === right[i]) ? null : "wrongPots";
}

function matchMistake(s: DealState, seat: number): DealMistake | null {
  if (s.step !== "pots" || s.cut) return UNFINISHED[s.step] ?? "roundOver";
  return shortest(s).includes(seat) ? null : "notShortest";
}

function mistakeFor(s: DealState, a: DealAction): DealMistake | null {
  if (a.type === "prep") return prepMistake(s, a.move);
  if (s.prep < PREP.length) return "shuffleFirst";
  switch (a.type) {
    case "tap": // An extra tap harms nobody.
      return null;
    case "flip":
      return s.step === "flip" ? null : "flopFirst";
    case "spread":
      return s.step === "spread" ? null : "flipFirst";
    case "place":
      return s.step === "place" ? null : "burnFirst";
    case "card":
      return cardMistake(s, a.to);
    case "point":
      if (s.step === "bet") return a.seat === s.turn ? null : "wrongTurn";
      return s.step === "deal" || s.step === "potSize" || s.step === "muck" || s.step === "take" || s.step === "count" || s.step === "pots" || s.step === "halve" || s.step === "split" || s.step === "push" ? UNFINISHED[s.step]! : "roundOver";
    case "muck":
      if (s.step === "potSize") return "potSizeFirst";
      return s.step === "muck" && a.seat === lastSeat(s) ? null : "stillIn";
    case "return":
      return s.step === "return" && a.seat === uncalled(s)!.seat ? null : (UNFINISHED[s.step] ?? "roundOver");
    case "collect":
      return collectMistake(s, a.seats);
    case "show":
      if (!mayShow(s)) return UNFINISHED[s.step] ?? "roundOver";
      return s.shown[a.seat] || a.seat === nextToShow(s) || (allIn(s) && live(s.table).includes(a.seat)) ? null : "wrongShow";
    case "count":
    case "change":
    case "potSize":
    case "halve":
    case "split":
      return chipMistake(s, a);
    case "pots":
      return potsMistake(s, a.amounts);
    case "match":
      return matchMistake(s, a.seat);
    case "push":
      return pushMistake(s, a);
    case "award":
      return awardMistake(s, a.seat);
    case "sweep":
      return s.step === "sweep" ? null : (UNFINISHED[s.step] ?? "handNotOver");
    case "button":
      if (s.step !== "button") return UNFINISHED[s.step] ?? "handNotOver";
      return a.seat === nextButton(s) ? null : "wrongButton";
  }
}

const streetAfterBurn = (board: number): DealStep => (board === 0 ? "flop" : board === 3 ? "turn" : "river");
/** Somebody still in is all in: the hands are opened together, in any order. */
export const allIn = (s: DealState) => live(s.table).some((i) => s.table.seats[i].allIn);
/** All in with cards to come: no more betting, only the board. */
const runOut = (s: DealState) => s.shown.some(Boolean) || canBet(s.table).length < 2;

function afterOpen(s: DealState): DealState {
  if (runOut(s)) return s.board.length < 5 ? { ...s, step: "burn" } : toPush(s);
  const table = openStreet(s.table);
  return { ...s, table, street: [], turn: nextToAct(table, s.button), step: "bet" };
}

/** What is done with the next pot: cut in a high and a low half, cut into its winners' shares, or pushed. */
function openPot(payouts: readonly Payout[]): Pick<DealState, "step" | "half"> {
  const parts = nextParts(payouts);
  return { half: null, step: parts[0].half ? "halve" : parts.length > 1 ? "split" : "push" };
}
/** The shares of a half with several winners are cut before anything is pushed: the high, then the low. */
function cutHalves(s: DealState, left: readonly Half[]): DealState {
  const half = left.find((h) => nextParts(s.payouts).filter((p) => p.half === h).length > 1) ?? null;
  return { ...s, half, step: half ? "split" : "push" };
}
function toPush(s: DealState): DealState {
  const parts = payouts(s);
  return { ...s, payouts: parts, ...openPot(parts) };
}

/** The bets are in: the hand is won, is shown down, or goes to the next cards. */
function afterBets(s: DealState): DealState {
  if (live(s.table).length === 1) return toPush(s);
  // The hands may have been shown before the bets came in.
  if (s.board.length === 5 || runOut(s)) return nextToShow(s) === null ? toPush(s) : { ...s, step: "show" };
  return { ...s, step: "tap" };
}

/** The bets make a new side pot. */
const needsPots = (s: DealState) => live(s.table).length > 1 && potsOf(gathered(s)).length > Math.max(s.pots.length, 1);
/** The bets are pulled in, over one pot or more. */
const toCollect = (s: DealState): DealState => (needsPots(s) ? nextPot({ ...s, pots: s.pots.length > 0 ? s.pots : [0], step: "pots" }) : { ...s, step: "collect" });
/** All bets are called: change is given before they are pulled in. */
const gather = (s: DealState): DealState => (s.over ? { ...s, step: "change" } : toCollect(s));

/** On to the pot the bets left belong to. When all of them go in whole there is nothing to cut. */
function nextPot(s: DealState): DealState {
  const right = potsOf(gathered(s)).map((p) => p.amount);
  if (s.front.every((f) => f === 0)) return afterBets({ ...s, pots: right, cut: null });
  const part = due(s);
  const k = s.pots.length - 1;
  // Full: what a folded player had put in above this pot goes along to the next one.
  if (part.every((n) => n === 0)) return nextPot({ ...s, pots: [...s.pots.slice(0, k), right[k], s.pots[k] - right[k]] });
  return { ...s, cut: part.every((n, i) => n === s.front[i]) ? part : null };
}

/** The cut part of these bets goes into the pot being made. */
function collectCut(s: DealState, seats: readonly number[]): DealState {
  const cut = s.cut ?? due(s);
  const take = (i: number) => (seats.includes(i) ? cut[i] : 0);
  const taken = seats.reduce((n, i) => n + cut[i], 0);
  const next = { ...s, cut: cut.map((n, i) => n - take(i)), paid: s.paid.map((p, i) => p + take(i)), front: s.front.map((f, i) => f - take(i)), pots: s.pots.map((p, k) => (k === s.pots.length - 1 ? p + taken : p)) };
  return next.cut.every((n) => n === 0) ? nextPot(next) : next;
}

/** After a player acts (and any folded cards are gone): the next player, or the end of the round. */
function goOn(s: DealState): DealState {
  const turn = nextToAct(s.table, lastSeat(s));
  if (turn !== null) return { ...s, turn, step: "bet" };
  const closed = { ...s, turn };
  if (closed.front.every((f) => f === 0)) return afterBets(closed);
  return uncalled(closed) ? { ...closed, step: "return" } : gather(closed);
}

/** Now and then the last player to call does it with one big chip and says nothing: that is a call (TDA), with change to come. */
function bigChip(s: DealState, seat: number, action: NLAction, put: number): DealState["over"] {
  if (s.changed || action.kind !== "call" || s.front[seat] > 0 || createRng(`${s.seed}:chip:${s.turns}`)() > 0.35) return null;
  const chip = [1000, 5000].find((c) => c > put);
  return chip !== undefined && s.stacks[seat] >= chip ? { seat, chip } : null;
}

/** A pot bet waits for the dealer to say how much it is; anything else is done at once. */
function pointAt(s: DealState, seat: number): DealState {
  const action = decide(s, seat);
  return saysPot(s, action) ? { ...s, step: "potSize" } : played(s, action);
}

function played(s: DealState, action: NLAction): DealState {
  const { seat } = action;
  const table = act(s.table, action);
  const put = table.seats[seat].committed - s.table.seats[seat].committed;
  const add = (list: readonly number[], n: number) => list.map((v, i) => (i === seat ? v + n : v));
  const next = { ...s, table, stacks: add(s.stacks, -put), front: add(s.front, put), street: [...s.street, action], turns: s.turns + 1, over: bigChip(s, seat, action, put) };
  if (action.kind === "fold") return { ...next, step: "muck" };
  // With more betting to come the chip could be raised or folded before the change: only the call that ends the round.
  const on = goOn(next).step === "bet" ? goOn({ ...next, over: null }) : goOn(next);
  // The next player wants to know how much the first all-in of the hand is.
  const asked = !s.counted && action.kind === "allIn" && table.seats[seat].committed > s.table.round.currentBet && on.step === "bet";
  return asked ? { ...on, counted: true, step: "count" } : on;
}

/** The chips nobody called, back behind the player who bet them. */
function takeBack(s: DealState): DealState {
  const { seat, amount } = uncalled(s)!;
  const front = s.front.map((f, i) => (i === seat ? f - amount : f));
  const table = { ...s.table, seats: s.table.seats.map((t, i) => (i === seat ? { ...t, committed: t.committed - amount } : t)) };
  return { ...s, table, front, stacks: s.stacks.map((v, i) => (i === seat ? v + amount : v)) };
}

function giveBack(s: DealState): DealState {
  const next = takeBack(s);
  // Nobody called any of it: there is nothing to pull in.
  return next.front.every((f) => f === 0) ? afterBets(next) : gather(next);
}

function collect(s: DealState, seats: readonly number[]): DealState {
  if (s.step === "pots") return collectCut(s, seats);
  const take = (i: number) => (seats.includes(i) ? s.front[i] : 0);
  const next = { ...s, paid: s.paid.map((p, i) => p + take(i)), front: s.front.map((f, i) => f - take(i)) };
  const taken = seats.reduce((n, i) => n + s.front[i], 0);
  const pots = s.pots.length > 0 ? s.pots : [0];
  const joined = { ...next, pots: pots.map((p, k) => (k === pots.length - 1 ? p + taken : p)) };
  if (s.step === "take") return goOn(joined);
  // The cards are still to be mucked, or everything goes to one player anyway.
  if (s.step === "muck" || s.sole !== null) return joined;
  if (next.front.some((f) => f > 0)) return joined;
  return afterBets({ ...next, pots: potsOf(next).map((p) => p.amount) });
}

function show(s: DealState, seat: number): DealState {
  const next = { ...s, cut: null, shown: s.shown.map((v, i) => v || i === seat) };
  if (nextToShow(next) !== null) return { ...next, step: "show" };
  if (next.board.length < 5) return { ...next, step: "burn" };
  return next.front.some((f) => f > 0) ? toAward(next) : toPush(next);
}

/** Every bet counted as if it lay in the pots. */
const everything = (s: DealState) => payouts({ ...s, paid: s.paid.map((p, i) => p + s.front[i]) });

/** Shown with the bets still out: one winner gets them as they lie, for several they have to be in the pots first. */
function toAward(s: DealState): DealState {
  const winners = new Set(everything(s).map((p) => p.seat));
  return winners.size === 1 ? { ...s, sole: [...winners][0], step: "push" } : toCollect(s);
}

/** Pots and bets on their way to the one winner; the last of them ends the hand, as if all bets had gone through the pots. */
function awarded(s: DealState): DealState {
  if (s.pots.some((p) => p > 0) || owing(s).length > 0) return s;
  const own = uncalled(s) ? takeBack(s) : s;
  const paid = own.paid.map((p, i) => p + own.front[i]);
  return { ...own, sole: null, won: everything(own).reverse(), pots: potsOf({ ...own, paid }).map(() => 0), paid, stacks: own.stacks.map((v, i) => v + own.front[i]), front: own.front.map(() => 0), step: "sweep" };
}

function award(s: DealState, seats: readonly number[], seat: number): DealState {
  // The winner's own chips are theirs already.
  const given = (i: number) => (i !== seat && seats.includes(i) ? s.front[i] : 0);
  const total = s.front.reduce((n, _, i) => n + given(i), 0);
  return awarded({ ...s, sole: seat, step: "push", front: s.front.map((f, i) => f - given(i)), paid: s.paid.map((p, i) => p + given(i)), stacks: s.stacks.map((v, i) => (i === seat ? v + total : v)) });
}

function push(s: DealState, { pot, seat, half }: DealAction & { type: "push" }): DealState {
  if (takesAll(s) !== null) return awarded({ ...s, sole: seat, step: "push", pots: s.pots.map((p, k) => (k === pot ? 0 : p)), stacks: s.stacks.map((v, i) => (i === seat ? v + s.pots[pot] : v)) });
  const part = s.payouts.find((p) => p.pot === pot && p.seat === seat && p.half === half)!;
  const left = s.payouts.filter((p) => p !== part);
  return { ...s, payouts: left, won: [...s.won, part], pots: s.pots.map((p, k) => (k === pot ? p - part.amount : p)), stacks: s.stacks.map((v, i) => (i === seat ? v + part.amount : v)), ...(left.length === 0 ? { step: "sweep" } : left[left.length - 1].pot === pot ? { step: "push" } : openPot(left)) };
}

function dealCard(s: DealState, to: Place, front?: boolean): DealState {
  const [card, ...stub] = s.stub;
  if (to === "burn") return { ...s, stub, burns: [...s.burns, card], step: streetAfterBurn(s.board.length) };
  if (to === "board") {
    const next = { ...s, stub, board: [...s.board, card] };
    if (next.board.length <= 3) return { ...next, step: next.board.length < 3 ? "flop" : "flip" };
    return front ? { ...next, step: "place" } : afterOpen(next);
  }
  const dealt = { ...s, stub, hands: s.hands.map((h, i) => (i === to ? [...h, card] : h)) };
  if (nextSeat(dealt) !== null) return dealt;
  // The big blind has the last word before the flop.
  return { ...dealt, turn: nextToAct(s.table, (smallBlind(s.players, s.button) + 1) % s.players), step: "bet" };
}

function apply(s: DealState, a: DealAction): DealState {
  switch (a.type) {
    case "prep": {
      const prep = a.move === "skip" ? PREP.length : s.prep + 1;
      return { ...s, prep, step: PREP[prep] ?? "deal" };
    }
    case "tap":
      return s.step === "tap" ? { ...s, step: "burn" } : s;
    case "flip":
      return { ...s, step: "spread" };
    case "spread":
    case "place":
      return afterOpen(s);
    case "card":
      return dealCard(s, a.to, a.front);
    case "point":
      return pointAt(s, a.seat);
    case "potSize":
      return played(s, decide(s, a.seat));
    case "muck":
      // What the player had bet goes in before anybody else acts.
      return s.front[a.seat] > 0 ? { ...s, step: "take" } : goOn(s);
    case "count":
      return { ...s, step: "bet" };
    case "change":
      return toCollect({ ...s, over: null, changed: true });
    case "halve":
      return cutHalves(s, ["high", "low"]);
    case "split":
      return cutHalves(s, s.half === "high" ? ["low"] : []);
    case "pots":
      return afterBets({ ...gathered(s), cut: null, pots: [...s.pots.slice(0, -1), ...a.amounts] });
    case "match":
      return { ...s, cut: due(s) };
    case "return":
      return giveBack(s);
    case "collect":
      return collect(s, a.seats);
    case "show":
      return show(s, a.seat);
    case "push":
      return push(s, a);
    case "award":
      return award(s, a.seats, a.seat);
    case "sweep": {
      const next = { ...s, swept: [...s.swept, ...onTable(s).filter((c) => a.cards.includes(c))] };
      return onTable(next).length === 0 ? { ...next, step: "button" } : next;
    }
    case "button":
      return { ...s, button: a.seat, step: "done" };
  }
}

export function perform(s: DealState, a: DealAction): DealOutcome {
  const mistake = mistakeFor(s, a);
  return { state: mistake ? s : apply(s, a), mistake };
}

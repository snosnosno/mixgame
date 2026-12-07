import { deckFor, parseCard, shuffle } from "@/poker/core/cards";
import { randomInt, type Rng } from "@/poker/core/rng";
import { firstToAct, studDirection, type StudDirection } from "@/poker/stud";
import type { Family, VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";
import { boardCards } from "../board";

/**
 * Showdown order (06-house-rules §1, APT hold'em / 7-card stud pages): the final betting round has
 * played out and two or more players are left; the dealer points to the seat that must show first.
 * - Someone bet or raised on the final round: the last aggressor (the last bet or raise) shows first.
 * - Nobody bet: board and draw games, the first player still in to the left of the button;
 *   stud, the player showing the best four face-up cards (a tie goes to the highest card by suit).
 *   APT does not say how razz reads "best" here: the seat that acts first on 7th street (the lowest
 *   hand showing) is taken, as in stud.
 * - Someone is all-in and the betting is over: every hand is turned face up at once (TDA rule 16,
 *   06-house-rules §1), so there is no order to call.
 * The previous round's aggressor is shown on the table too: it never decides who shows first
 * (only the final round counts), which is the slip this drill is after.
 */
export type SOKind = "check" | "bet" | "raise" | "call" | "fold";

export interface SOStep {
  seat: number;
  kind: SOKind;
  /** Chips the seat has in this round after a bet, raise or call. */
  to?: number;
}

export type SOReason = "lastAggressor" | "leftOfButton" | "bestShowing" | "allIn";

/** The answer for "everyone turns their hand face up" (an all-in): no seat. */
export const ALL_FACE_UP = -1;

export interface SOResult {
  /** The seat that shows first, or ALL_FACE_UP. */
  seat: number;
  reason: SOReason;
  /** bestShowing: seats level before suits were looked at (one seat = no tie). */
  tied: number[];
  /** bestShowing: the card that settled it. */
  card?: string;
}

export interface ShowdownOrderQuestion {
  variant: string;
  family: Family;
  players: number;
  /** Seat with the dealer button (board and draw games); null in stud. */
  button: number | null;
  /** Seats that folded before the final round. */
  foldedBefore: boolean[];
  /** Stud: each seat's four face-up cards (null = folded before 7th street). */
  up: (string[] | null)[] | null;
  dir: StudDirection | null;
  /** Draw games: the number of draws (the final round follows the last one). */
  draws: number | null;
  /** The final round in acting order. */
  actions: SOStep[];
  /** A seat that went all-in on an earlier round (it does not act on the final round), or null. */
  allIn: number | null;
  /** The last bet or raise of the round before the final one, shown on the table; it does not count. */
  earlier: { seat: number; kind: "bet" | "raise"; to: number } | null;
  result: SOResult;
  /** Board games: the river board on the table (scenery only, dealt after the question). */
  board?: string[];
}

export interface SOAnswer {
  pick: number | null;
}

/** How the final round goes: everyone checks, a bet that is called or folded to, or a bet and raise(s). */
export type SOMode = "check" | "bet" | "raise";
export const MODE_WEIGHTS: Record<SOMode, number> = { check: 0.4, bet: 0.3, raise: 0.3 };
/** Each player folds before the final round with this chance (at least two stay in). */
export const FOLD_BEFORE = 0.3;
/** Board/draw: share of questions where the seat left of the button folded earlier (3+ players). */
export const SKIP_FIRST_SHARE = 0.35;
/** Stud, nobody bet: share of questions where two seats show the same ranks (suits decide). */
export const TIE_SHARE = 0.4;
/** Share of questions with a player all-in from an earlier round (every hand goes face up). */
export const ALL_IN_SHARE = 0.18;
/** Share of the other questions that show the previous round's aggressor (a distractor). */
export const EARLIER_SHARE = 0.55;
const TRIES = 200;
export const MAX_SO_PLAYERS = 8;

export const showdownOrderDrill: DrillDefinition<ShowdownOrderQuestion> = {
  id: "showdownOrder",
  supports: (spec) => spec.drills.includes("showdownOrder"),
  playerRange: (spec) => [2, Math.min(spec.maxPlayers, MAX_SO_PLAYERS)],
  generate: (spec, rng, opts) => {
    const q = generateShowdownOrder(spec, rng, opts);
    return { ...q, board: spec.family === "board" ? boardCards(rng, 5) : [] };
  },
};

/** Seat with the button: the last seat, heads-up seat 0 (the button posts the small blind). Same as the betting drills. */
export const buttonSeat = (players: number) => (players === 2 ? 0 : players - 1);

/** Live seats clockwise starting with the first one to the left of the button. */
export function leftOfButtonOrder(players: number, button: number, live: (seat: number) => boolean): number[] {
  return Array.from({ length: players }, (_, k) => (button + 1 + k) % players).filter(live);
}

const isAggressive = (s: SOStep) => s.kind === "bet" || s.kind === "raise";

/**
 * Who shows first, from the table at the end of the final round.
 * `actions` is the final round; seats that folded in it or before (`foldedBefore`) do not show.
 */
export function firstToShow(q: Pick<ShowdownOrderQuestion, "players" | "button" | "foldedBefore" | "up" | "dir" | "actions"> & { allIn?: number | null }): SOResult {
  if (q.allIn !== undefined && q.allIn !== null) return { seat: ALL_FACE_UP, reason: "allIn", tied: [] };
  const foldedNow = new Set(q.actions.filter((s) => s.kind === "fold").map((s) => s.seat));
  const live = (seat: number) => !q.foldedBefore[seat] && !foldedNow.has(seat);
  const aggressor = [...q.actions].reverse().find(isAggressive);
  if (aggressor) return { seat: aggressor.seat, reason: "lastAggressor", tied: [aggressor.seat] };
  if (q.up && q.dir) {
    const up = q.up.map((c, seat) => (c && live(seat) ? c : null));
    const r = firstToAct(up, q.dir);
    return { seat: r.seat, reason: "bestShowing", tied: r.tied, card: r.card };
  }
  if (q.button === null) throw new Error("A board or draw game needs a button");
  const [seat] = leftOfButtonOrder(q.players, q.button, live);
  return { seat, reason: "leftOfButton", tied: [seat] };
}

function pickMode(rng: Rng): SOMode {
  let r = rng();
  for (const [m, w] of Object.entries(MODE_WEIGHTS) as [SOMode, number][]) {
    if (r < w) return m;
    r -= w;
  }
  return "check";
}

/** Bet sizes: limit games one big bet per bet/raise; big-bet games a bet and raises to three times. */
const FL_UNITS = [400, 800, 2000, 4000];
const BIG_BETS = [300, 500, 800, 1200, 2500];

/**
 * Plays out a final betting round among `order` (acting order). The mode sets the shape: all
 * checks; a bet (after some checks) called or folded to; or a bet with one or two raises.
 * At least two players are always left at the end, and nobody folds when there is nothing to call.
 */
export function playFinalRound(order: readonly number[], mode: SOMode, rng: Rng, limit: boolean): SOStep[] {
  const steps: SOStep[] = [];
  if (mode === "check") return order.map((seat) => ({ seat, kind: "check" }));
  const unit = limit ? FL_UNITS[randomInt(rng, FL_UNITS.length)] : BIG_BETS[randomInt(rng, BIG_BETS.length)];
  const live = [...order];
  // Half the time the first player bets; otherwise some players check first.
  const opener = rng() < 0.5 ? 0 : randomInt(rng, live.length);
  for (let i = 0; i < opener; i++) steps.push({ seat: live[i], kind: "check" });
  let current = unit;
  steps.push({ seat: live[opener], kind: "bet", to: current });
  let raisesLeft = mode === "raise" ? (live.length >= 3 && rng() < 0.3 ? 2 : 1) : 0;
  const after = (seat: number) => {
    const i = live.indexOf(seat);
    return [...live.slice(i + 1), ...live.slice(0, i)];
  };
  let pending = after(live[opener]);
  while (pending.length > 0) {
    const seat = pending.shift()!;
    if (raisesLeft > 0 && (pending.length === 0 || rng() < 0.5)) {
      current = limit ? current + unit : current * 3;
      steps.push({ seat, kind: "raise", to: current });
      raisesLeft--;
      pending = after(seat);
    } else if (live.length > 2 && rng() < 0.3) {
      steps.push({ seat, kind: "fold" });
      live.splice(live.indexOf(seat), 1);
    } else {
      steps.push({ seat, kind: "call", to: current });
    }
  }
  return steps;
}

/** Four face-up cards for each seat still in; with `tie`, a second seat gets the same ranks in other suits. */
function dealUp(spec: VariantSpec, rng: Rng, inHand: boolean[], tie: boolean): (string[] | null)[] | null {
  const deck = shuffle(deckFor(spec.deck), rng);
  const up: (string[] | null)[] = inHand.map((alive, p) => (alive ? deck.slice(p * 4, p * 4 + 4) : null));
  if (!tie) return up;
  const seats = inHand.flatMap((alive, p) => (alive ? [p] : []));
  const a = seats[randomInt(rng, seats.length)];
  const b = seats.filter((s) => s !== a)[randomInt(rng, seats.length - 1)];
  const used = new Set(up.flatMap((c, p) => (c && p !== b ? c : [])));
  const copy: string[] = [];
  for (const card of up[a]!) {
    const rank = parseCard(card).rank;
    const other = deck.find((c) => !used.has(c) && parseCard(c).rank === rank);
    if (!other) return null;
    used.add(other);
    copy.push(other);
  }
  up[b] = copy;
  return up;
}

export function generateShowdownOrder(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">): ShowdownOrderQuestion {
  const stud = spec.family === "stud";
  const button = stud ? null : buttonSeat(players);
  const foldedBefore = Array.from({ length: players }, () => false);
  const inCount = () => foldedBefore.filter((f) => !f).length;
  for (let p = 0; p < players; p++) if (players > 2 && rng() < FOLD_BEFORE && inCount() > 2) foldedBefore[p] = true;
  // The classic slip: the seat on the button's left is gone, so the next one shows first.
  if (!stud && players >= 3 && rng() < SKIP_FIRST_SHARE) {
    const first = (button! + 1) % players;
    if (!foldedBefore[first] && inCount() > 2) foldedBefore[first] = true;
  }
  const inHand = foldedBefore.map((f) => !f);
  const mode = pickMode(rng);
  const dir = stud ? studDirection(spec.low !== null, spec.high !== null) : null;

  let up: (string[] | null)[] | null = null;
  if (stud) {
    const wantTie = mode === "check" && rng() < TIE_SHARE;
    for (let i = 0; i < TRIES; i++) {
      const dealt = dealUp(spec, rng, inHand, wantTie);
      if (!dealt) continue;
      up = dealt;
      if (!wantTie || firstToAct(dealt, dir!).tied.length >= 2) break;
    }
  }

  // Acting order on the final round: from the button's left; stud from the best hand showing, then clockwise.
  let order: number[];
  if (stud) {
    const first = firstToAct(up!, dir!).seat;
    order = leftOfButtonOrder(players, (first + players - 1) % players, (s) => inHand[s]);
  } else {
    order = leftOfButtonOrder(players, button!, (s) => inHand[s]);
  }
  const limit = spec.betting === "FL";
  // An all-in from an earlier round sits out the final round; the others still bet into a side pot.
  const allIn = rng() < ALL_IN_SHARE ? order[randomInt(rng, order.length)] : null;
  const actors = order.filter((s) => s !== allIn);
  const actions = actors.length >= 2 ? playFinalRound(actors, mode, rng, limit) : [];
  let earlier: ShowdownOrderQuestion["earlier"] = null;
  if (allIn === null && rng() < EARLIER_SHARE) {
    const seat = order[randomInt(rng, order.length)];
    const unit = limit ? FL_UNITS[randomInt(rng, FL_UNITS.length)] / 2 : BIG_BETS[randomInt(rng, BIG_BETS.length)];
    earlier = rng() < 0.6 ? { seat, kind: "bet", to: unit } : { seat, kind: "raise", to: limit ? unit * 2 : unit * 3 };
  }
  const q = { variant: spec.id, family: spec.family, players, button, foldedBefore, up, dir, draws: spec.draws ?? null, actions, allIn, earlier };
  return { ...q, result: firstToShow(q) };
}

export const startShowdownOrder = (): SOAnswer => ({ pick: null });
export const showdownOrderPoints = (q: ShowdownOrderQuestion, a: SOAnswer) => (a.pick === q.result.seat ? 1 : 0);
/** Question type for the weakness analysis: a no-bet final round after an earlier bet is its own trap. */
export const showdownOrderTag = (q: ShowdownOrderQuestion) =>
  q.earlier && (q.result.reason === "leftOfButton" || q.result.reason === "bestShowing") ? "earlierBet" : q.result.reason;
/** Seats that can show (still in at the end of the final round). */
export const liveSeats = (q: ShowdownOrderQuestion) => {
  const folded = new Set(q.actions.filter((s) => s.kind === "fold").map((s) => s.seat));
  return Array.from({ length: q.players }, (_, s) => s).filter((s) => !q.foldedBefore[s] && !folded.has(s));
};

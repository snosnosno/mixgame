import { FULL_DECK, parseCard, shuffle } from "@/poker/core/cards";
import { MIN_CHIP } from "@/poker/core/chips";
import { createRng } from "@/poker/core/rng";
import { compareScore, type Score } from "@/poker/eval/score";
import { bestHandFor } from "@/poker/showdown";
import { potRaiseTo } from "@/poker/betting/potLimit";
import type { VariantSpec } from "@/poker/variants/spec";
import { canRaise, minRaiseTo, toCall, type NLAction } from "@/poker/betting/noLimit";
import { BLINDS, canBet } from "./betting";
import type { DealState } from "./deal";

/**
 * What the players do. They see their own cards, the board and the betting, never each other's cards:
 * otherwise the last bettor nearly always wins and the dealer need not read the hands.
 * Strengths are 0 (worst) to 1. The numbers were set by dealing hundreds of hands (plan/2026-12-27-dealing-variants-design.md §3.1).
 */
const PREFLOP = { open: 0.8, reraise: 0.94, bluff: 0.04, call: 0.45, price: 0.5 };
const POSTFLOP = { bet: 0.72, betOften: 0.75, bluff: 0.14, raise: 0.93, raiseOften: 0.6, bluffRaise: 0.03, call: 0.42, price: 0.9 };
/** Hands too weak to call that call anyway. */
const LOOSE = 0.12;
/** How often a pot-limit player bets or raises the whole pot. */
const POT = 0.35;

/** Points for two cards before the flop. */
function pairPoints(hand: readonly string[]): number {
  const [a, b] = hand.map(parseCard).sort((x, y) => y.rank - x.rank);
  if (a.rank === b.rank) return 0.6 + a.rank / 30;
  return (a.rank * 1.6 + b.rank) / 42 + (a.suit === b.suit ? 0.07 : 0) + (a.rank - b.rank === 1 ? 0.06 : 0);
}

/** More cards: half the best two of them, half how well all of them go together. */
function points(hand: readonly string[]): number {
  const pairs = hand.flatMap((a, i) => hand.slice(i + 1).map((b) => pairPoints([a, b])));
  return (Math.max(...pairs) + pairs.reduce((n, p) => n + p, 0) / pairs.length) / 2;
}

/** The points of 1,000 random hands, by how many cards a hand has. */
const dealt = new Map<number, readonly number[]>();
/** The share of random hands these cards have more points than. */
function preflop(hand: readonly string[]): number {
  let random = dealt.get(hand.length);
  if (!random) {
    const rng = createRng("preflop");
    random = Array.from({ length: 1000 }, () => points(shuffle(FULL_DECK, rng).slice(0, hand.length)));
    dealt.set(hand.length, random);
  }
  const mine = points(hand);
  return random.filter((p) => p < mine).length / random.length;
}

const RIVALS = 24;
const scoreOf = (spec: VariantSpec, hand: readonly string[], board: readonly string[]) => bestHandFor("standard", spec, hand, board)!.score;
/** Kept with the board array, which belongs to one hand: the made-up hands, and how each seat does against them. */
const boards = new WeakMap<readonly string[], { rivals: Score[]; strength: Map<number, number> }>();

/** The share of made-up hands this one beats on the board so far. They may hold a card of this seat: near enough for a bet. */
function postflop(s: DealState, seat: number): number {
  let known = boards.get(s.board);
  if (!known) {
    const rng = createRng(`${s.seed}:pool:${s.board.length}`);
    const left = FULL_DECK.filter((c) => !s.board.includes(c));
    known = { rivals: Array.from({ length: RIVALS }, () => scoreOf(s.spec, shuffle(left, rng).slice(0, s.spec.holeCards), s.board)), strength: new Map() };
    boards.set(s.board, known);
  }
  const before = known.strength.get(seat);
  if (before !== undefined) return before;
  const mine = scoreOf(s.spec, s.hands[seat], s.board);
  const strength = known.rivals.reduce((n, r) => n + (Math.sign(compareScore(mine, r)) + 1) / 2, 0) / RIVALS;
  known.strength.set(seat, strength);
  return strength;
}

/** How this spot looks to the player: `price` is the call as a share of the pot after it. */
interface Spot {
  early: boolean;
  strength: number;
  owed: number;
  price: number;
  raises: number;
}

function wantsRaise({ early, strength, owed, raises }: Spot, mood: number): boolean {
  if (early) return strength > (raises === 0 ? PREFLOP.open : PREFLOP.reraise) || mood < PREFLOP.bluff;
  if (owed === 0) return mood < (strength > POSTFLOP.bet ? POSTFLOP.betOften : POSTFLOP.bluff);
  return mood < (strength > POSTFLOP.raise ? POSTFLOP.raiseOften : POSTFLOP.bluffRaise);
}

function calls({ early, strength, owed, price, raises }: Spot, mood: number): boolean {
  const need = early ? PREFLOP.call + price * PREFLOP.price * Math.min(raises, 2) : POSTFLOP.call + price * POSTFLOP.price;
  // The small blind has half of it in already.
  return strength >= need || mood <= (early && owed < BLINDS.big ? 0.5 : LOOSE);
}

/** Bets and raises over the first bet. An all-in for no more than the bet is only a call. */
function raisesIn(street: readonly NLAction[], bet: number): number {
  const tops = street.reduce<number[]>((seen, { to = 0 }) => (to > (seen.at(-1) ?? bet) ? [...seen, to] : seen), []);
  return tops.length;
}

const chips = (n: number) => Math.round(n / MIN_CHIP) * MIN_CHIP;

const inPot = (s: DealState) => s.paid.reduce((n, p, i) => n + p + s.front[i], 0);

/** The most a seat may have in front of it on this round. Folded chips are in the pot by now but still counted at the seat, so they are taken off the pot. */
export function limitFor(s: DealState, seat: number): number {
  if (s.spec.betting !== "PL") return Infinity;
  return potRaiseTo(s.table, seat, inPot(s) - s.table.seats.reduce((n, p) => n + p.committed, 0));
}

/** The player says "pot" and leaves the amount to the dealer. */
export const saysPot = (s: DealState, a: NLAction) => (a.kind === "bet" || a.kind === "raise") && a.to === limitFor(s, a.seat);

/** What the player does when the dealer points at them: always the same for the same hand and turn. */
export function decide(s: DealState, seat: number): NLAction {
  const rng = createRng(`${s.seed}:${s.turns}`);
  const [raiseMood, size, callMood] = [rng(), rng(), rng()];
  const { currentBet } = s.table.round;
  const owed = toCall(s.table, seat);
  const most = s.table.seats[seat].committed + s.stacks[seat];
  const pot = inPot(s);
  const cost = Math.min(owed, s.stacks[seat]);
  const early = s.board.length < 3;
  const spot: Spot = {
    early,
    strength: early ? preflop(s.hands[seat]) : postflop(s, seat),
    owed,
    price: cost / (pot + cost),
    raises: raisesIn(s.street, early ? BLINDS.big : 0),
  };

  const rivals = canBet(s.table).some((i) => i !== seat);
  if (rivals && canRaise(s.table, seat) && wantsRaise(spot, raiseMood)) {
    const limit = limitFor(s, seat);
    const wish = currentBet === 0 ? pot * (0.4 + size * 0.4) : currentBet * (2.4 + size);
    const to = limit < Infinity && size < POT ? limit : Math.min(Math.max(chips(wish), minRaiseTo(s.table.round)), limit);
    // Most of the chips in is all of them, when that much may be bet.
    if (to >= most * 0.6 && most <= limit) return { seat, kind: "allIn", to: most };
    return { seat, kind: currentBet === 0 ? "bet" : "raise", to };
  }
  if (owed === 0) return { seat, kind: "check" };
  if (!calls(spot, callMood)) return { seat, kind: "fold" };
  return owed >= s.stacks[seat] ? { seat, kind: "allIn", to: most } : { seat, kind: "call" };
}

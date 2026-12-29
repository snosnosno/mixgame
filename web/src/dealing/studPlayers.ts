import { deckFor } from "@/poker/core/cards";
import { createRng, type Rng } from "@/poker/core/rng";
import { canRaiseLimit, isLimit, limitRaiseTo } from "@/poker/betting/limitRound";
import { toCall, type NLAction } from "@/poker/betting/noLimit";
import { canBet, live } from "./betting";
import type { DealState } from "./deal";
import { made, shareOf } from "./players";
import { isStud, studRound, upCards } from "./stud";

/**
 * What stud players do. They see their own cards and the up cards of the others, never a card that is down.
 * Strength is the share of the pot they would win against one of the others, 0 to 1, if the missing cards were dealt at random.
 * The numbers were set by dealing hundreds of hands.
 */
export interface Limits {
  raise: number;
  raiseOften: number;
  call: number;
  price: number;
}
const THIRD: Limits = { raise: 0.62, raiseOften: 0.7, call: 0.42, price: 0.2 };
const LATER: Limits = { raise: 0.64, raiseOften: 0.75, call: 0.3, price: 0.75 };
/** Another raise takes this much more. */
const RERAISE = 0.09;
const BLUFF = 0.06;
/** Hands too weak to call that call anyway. */
const LOOSE = 0.1;
const SAMPLES = 24;

/** Kept with the hand it is for, which is a new array with every card. */
const known = new WeakMap<readonly string[], number>();

export function drawn(left: readonly string[], n: number, rng: Rng): string[] {
  const deck = [...left];
  return Array.from({ length: n }, () => deck.splice(Math.floor(rng() * deck.length), 1)[0]);
}

export function studStrength(s: DealState, seat: number): number {
  const mine = s.hands[seat];
  const before = known.get(mine);
  if (before !== undefined) return before;
  const rivals = live(s.table).filter((i) => i !== seat);
  const rng = createRng(`${s.seed}:stud:${studRound(s)}:${seat}`);
  const seen = new Set([...mine, ...rivals.flatMap((i) => upCards(s.hands[i]))]);
  const left = deckFor(s.spec.deck).filter((c) => !seen.has(c));
  const all = s.spec.holeCards;
  let won = 0;
  for (let k = 0; k < SAMPLES; k++) {
    const theirs = upCards(s.hands[rivals[k % rivals.length]]);
    const cards = drawn(left, 2 * all - mine.length - theirs.length, rng);
    const mineOut = [...mine, ...cards.slice(0, all - mine.length)];
    won += shareOf(made(s.spec, mineOut, []), made(s.spec, [...theirs, ...cards.slice(all - mine.length)], [])) / SAMPLES;
  }
  known.set(mine, won);
  return won;
}

export const decideStud = (s: DealState, seat: number): NLAction => decideLimit(s, seat, studStrength(s, seat), studRound(s) === 0 ? THIRD : LATER);

/** What the player does when the dealer points at them. Limit: only whether to bet is theirs to say, not how much. */
export function decideLimit(s: DealState, seat: number, strength: number, { raise, raiseOften, call, price }: Limits): NLAction {
  const { table } = s;
  if (!isLimit(table)) throw new Error("Only for limit bets");
  const rng = createRng(`${s.seed}:${s.turns}`);
  const [raiseMood, callMood] = [rng(), rng()];
  const { currentBet, bets } = table.round;
  const third = isStud(s.spec) && studRound(s) === 0;
  const most = table.seats[seat].committed + s.stacks[seat];
  const wants = raiseMood < (strength > raise + bets * RERAISE ? raiseOften : bets === 0 ? BLUFF : 0);
  const rivals = canBet(table).some((i) => i !== seat);
  if (wants && rivals && most > currentBet && canRaiseLimit(table, seat)) {
    const to = limitRaiseTo(table);
    if (most <= to) return { seat, kind: "allIn", to: most };
    return { seat, kind: bets > 0 ? "raise" : third || currentBet > 0 ? "complete" : "bet", to };
  }
  // Somebody has to bring it in.
  if (third && s.street.length === 0) return { seat, kind: "bringIn", to: s.stakes!.bringIn };
  const owed = toCall(table, seat);
  if (owed === 0) return { seat, kind: "check" };
  const pot = s.paid.reduce((n, p, i) => n + p + s.front[i], 0);
  if (strength < call + (price * owed) / (pot + owed) && callMood > LOOSE) return { seat, kind: "fold" };
  return owed >= s.stacks[seat] ? { seat, kind: "allIn", to: most } : { seat, kind: "call" };
}

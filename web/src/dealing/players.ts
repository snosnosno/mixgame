import { parseCard } from "@/poker/core/cards";
import { createRng } from "@/poker/core/rng";
import { compareScore, type Score } from "@/poker/eval/score";
import { bestHandFor } from "@/poker/showdown";
import { canRaise, minRaiseTo, toCall, type NLAction } from "@/poker/betting/noLimit";
import { MIN_CHIP } from "@/poker/core/chips";
import { BLINDS, canBet, live } from "./betting";
import type { DealState } from "./deal";
import { HOLDEM } from "./showdown";

/** Two cards before the flop, 0 (worst) to 1. */
function preflop(hand: readonly string[]): number {
  const [a, b] = hand.map(parseCard).sort((x, y) => y.rank - x.rank);
  if (a.rank === b.rank) return 0.6 + a.rank / 30;
  return (a.rank * 1.6 + b.rank) / 42 + (a.suit === b.suit ? 0.07 : 0) + (a.rank - b.rank === 1 ? 0.06 : 0);
}

const scores = new WeakMap<readonly string[], (Score | null)[]>();

/** How good the hand is now, from the share of the others still in that it is level with or ahead of. */
function postflop(s: DealState, seat: number): number {
  let all = scores.get(s.board);
  if (!all) {
    all = s.hands.map((h) => bestHandFor("standard", HOLDEM, h, s.board)?.score ?? null);
    scores.set(s.board, all);
  }
  const others = live(s.table).filter((i) => i !== seat);
  const mine = all[seat]!;
  const ahead = others.filter((i) => compareScore(mine, all[i]!) >= 0).length / others.length;
  // The hand that is behind sometimes calls anyway, or nobody would ever be called.
  return 0.3 + ahead * 0.6;
}

const chips = (n: number) => Math.round(n / MIN_CHIP) * MIN_CHIP;

/** What the player does when the dealer points at them: always the same for the same hand and turn. */
export function decide(s: DealState, seat: number): NLAction {
  const rng = createRng(`${s.seed}:${s.turns}`);
  const owed = toCall(s.table, seat);
  const { committed } = s.table.seats[seat];
  const most = committed + s.stacks[seat];
  const feel = (s.board.length < 3 ? preflop(s.hands[seat]) : postflop(s, seat)) + (rng() - 0.5) * 0.5;
  const { currentBet } = s.table.round;
  const pot = s.paid.reduce((n, p, i) => n + p + s.front[i], 0);

  const rivals = canBet(s.table).some((i) => i !== seat);
  if (rivals && feel > (owed > 0 ? 0.85 : 0.7) && canRaise(s.table, seat)) {
    const wish = currentBet === 0 ? pot * (0.4 + rng() * 0.4) : currentBet * (2.4 + rng());
    const to = Math.max(chips(wish), minRaiseTo(s.table.round));
    // Most of the chips in is all of them.
    if (to >= most * 0.6) return { seat, kind: "allIn", to: most };
    return { seat, kind: currentBet === 0 ? "bet" : "raise", to };
  }
  if (owed === 0) return { seat, kind: "check" };
  const price = owed / (pot + owed);
  if (feel < 0.2 + price * 0.6 && !(owed < BLINDS.big && feel > 0.2)) return { seat, kind: "fold" };
  return owed >= s.stacks[seat] ? { seat, kind: "allIn", to: most } : { seat, kind: "call" };
}

import { MIN_CHIP } from "@/poker/core/chips";
import { createRng, randomInt } from "@/poker/core/rng";
import { chipRuling } from "@/poker/betting/chipRuling";
import { canRaise, minRaiseTo } from "@/poker/betting/noLimit";
import { live } from "./betting";
import { chipsOf } from "./chipWork";
import { expectedAction, perform, ranOut, type DealState, type DealStep } from "./deal";
import { decide, limitFor, saysPot } from "./players";
import { kindOf, playOut } from "./scenario";
import { isStud, studRound } from "./stud";

/** Something a player does that the dealer has to settle. Where it comes is known from the start. */
export type Surprise =
  /** At turn `turn` the player puts `put` in front of them and says nothing: a call, or a raise to so much? (TDA 45 to 47) `to`: what it counts as. */
  | { readonly kind: "silent"; readonly turn: number; readonly put: number; readonly to: number }
  /** At turn `turn`, somebody else's, `seat` already says what they do. `bet`: what it was to then. `due`: their own turn (TDA 55). */
  | { readonly kind: "early"; readonly turn: number; readonly seat: number; readonly said: "check" | "call"; readonly bet: number; readonly due: number };

type Silent = Extract<Surprise, { kind: "silent" }>;
type Early = Extract<Surprise, { kind: "early" }>;

/** One hand in three has one (set by Claude, not yet confirmed by the user). */
const OFTEN = 0.35;
const TRIES = 6;

/** What silent chips can be taken for: a call, a raise to what lies there, a raise to the minimum. */
export interface Ruled {
  as: "call" | "raise";
  to: number;
}
export function ruleOptions(s: DealState): Ruled[] {
  if (s.surprise?.kind !== "silent") return [];
  const { round } = s.table;
  return [{ as: "call", to: round.currentBet }, ...[...new Set([s.surprise.put, minRaiseTo(round)])].sort((a, b) => a - b).map((to) => ({ as: "raise" as const, to }))];
}

/** What a player who spoke too early said, for as long as it is in the air. */
const TALKING: readonly DealStep[] = ["bet", "muck", "take", "count", "announce", "potSize", "rule", "early"];
export function spoken(s: DealState): Early | null {
  const x = s.surprise;
  return s.real && x?.kind === "early" && s.turns >= x.turn && s.turns <= x.due && TALKING.includes(s.step) ? x : null;
}
/** It holds when nobody has changed the bet since. */
export const holds = (s: DealState) => s.surprise?.kind === "early" && s.table.round.currentBet === s.surprise.bet;

/** Every bunch of chips the player to act could put out without a word: held to the call or raise they make anyway, or, too few for a raise, to the smallest one. */
function silentAt(s: DealState): Silent[] {
  const seat = s.turn!;
  const { round, seats } = s.table;
  const a = decide(s, seat);
  if (s.spec.betting === "FL" || round.currentBet === 0 || seats[seat].committed > 0 || !canRaise(s.table, seat) || (a.kind !== "call" && a.kind !== "raise") || saysPot(s, a)) return [];
  const least = minRaiseTo(round);
  const held = a.kind === "call" ? round.currentBet : a.to!;
  const most = Math.min(s.stacks[seat] - MIN_CHIP, limitFor(s, seat), Math.max(held, least));
  const puts = Array.from({ length: Math.max(Math.floor((most - round.currentBet) / MIN_CHIP), 0) }, (_, i) => round.currentBet + (i + 1) * MIN_CHIP);
  return puts.flatMap((put): Silent[] => {
    const added = chipsOf(put, false).flatMap(({ value, count }) => Array.from({ length: count }, () => value));
    const ruling = added.length > 1 && put !== least ? chipRuling({ call: round.currentBet, full: least - round.currentBet }, { prior: [], pulled: [], added }) : null;
    return ruling && ruling.action === a.kind && (ruling.to === held || ruling.to === least) ? [{ kind: "silent", turn: s.turns, put, to: ruling.to }] : [];
  });
}

/** The states in which the dealer points at a player, in a hand dealt right. */
function turnsOf(start: DealState): DealState[] {
  const turns: DealState[] = [];
  let s = start;
  for (let a = expectedAction(s); a && !ranOut(s, a); a = expectedAction(s)) {
    if (s.step === "bet") turns.push(s);
    s = perform(s, a).state;
  }
  return turns;
}

/** The same round of betting: bets have not been pulled in between. */
const round = (s: DealState) => `${s.board.length}:${s.draw?.round ?? 0}:${isStud(s.spec) ? studRound(s) : 0}`;

function earlyAt(s: DealState, later: readonly DealState[]): Early[] {
  const bet = s.table.round.currentBet;
  // The bring-in is asked for by the dealer: nobody is ahead of it.
  if (isStud(s.spec) && s.street.length === 0) return [];
  return live(s.table).flatMap((seat): Early[] => {
    const own = later.find((t) => t.turn === seat && round(t) === round(s));
    const { committed, actedAt, allIn } = s.table.seats[seat];
    // Whoever made the last bet has nothing to say to it.
    if (seat === s.turn || allIn || !own || (committed === bet && actedAt !== null)) return [];
    const said = committed === bet ? "check" : "call";
    // Two players left: who spoke too early may not raise any more (TDA 55-B), and that is another question.
    if (own.table.round.currentBet === bet ? decide(own, seat).kind !== said : live(own.table).length < 3) return [];
    return [{ kind: "early", turn: s.turns, seat, said, bet, due: own.turns }];
  });
}

/** Everything that could come up in this hand, sorted by what the dealer has to answer. */
export function surprisesIn(start: DealState): Surprise[][] {
  const turns = turnsOf({ ...start, real: false, surprise: null }).filter((s) => s.turns !== start.bigChip);
  const silent = turns.flatMap(silentAt);
  const bets = new Map(turns.map((s) => [s.turns, s.table.round.currentBet]));
  const early = turns.flatMap((s, i) => earlyAt(s, turns.slice(i + 1)));
  return [silent.filter((x) => x.to < x.put), silent.filter((x) => x.to === x.put), silent.filter((x) => x.to > x.put), early.filter((x) => bets.get(x.due) === x.bet), early.filter((x) => bets.get(x.due) !== x.bet)].filter((list) => list.length > 0);
}

/** The hand as at a real table: nothing is said beforehand, and now and then a player does not keep to the rules. */
export function asReal(start: DealState, often = OFTEN): DealState {
  const real = { ...start, real: true };
  const rng = createRng(`${start.seed}:surprise`);
  if (rng() >= often) return real;
  const kinds = surprisesIn(start);
  if (kinds.length === 0) return real;
  const wanted = kindOf(playOut(start));
  for (let i = 0; i < TRIES; i++) {
    const list = kinds[randomInt(rng, kinds.length)];
    const odd = { ...real, surprise: list[randomInt(rng, list.length)] };
    // A smaller raise than the player had in mind: the hand may turn out another kind.
    if (kindOf(playOut(odd)) === wanted) return odd;
  }
  return real;
}

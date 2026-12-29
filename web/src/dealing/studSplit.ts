import { parseCard, shuffle, SUIT_ORDER } from "@/poker/core/cards";
import { randomInt, type Rng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { bestHandFor } from "@/poker/showdown";
import { expectedAction, perform, type DealState } from "./deal";

/** Tries for two hands that tie before the search goes on with another deal. */
const TRIES = 200;

/** The same ranks in suits that are still free, or null when there are none. */
function copyOf(five: readonly string[], used: ReadonlySet<string>, rng: Rng): string[] | null {
  const copy: string[] = [];
  for (const card of five) {
    const { suit } = parseCard(card);
    const rank = card.slice(0, -1);
    const free = [...SUIT_ORDER].filter((x) => x !== suit && !used.has(rank + x) && !copy.includes(rank + x));
    if (free.length === 0) return null;
    copy.push(rank + free[randomInt(rng, free.length)]);
  }
  return copy;
}

/**
 * Two stud hands of their own hardly ever tie (3 in 10,000), so they are made to: one player's best five cards are given to
 * another in other suits. Everybody gets seven cards before the hand is played, and the deck is put in the order they are dealt in.
 * Null when no such hand came up or the cards ran out.
 */
export function startSplit(start: DealState, rng: Rng): DealState | null {
  const { spec, players } = start;
  const rules = [spec.high, spec.low].flatMap((r) => (r ? [r] : []));
  const rule = rules[randomInt(rng, rules.length)];
  const best = (hand: readonly string[]) => bestHandFor(rule, spec, hand, []);
  for (let i = 0; i < TRIES; i++) {
    const deck = shuffle(start.stub, rng);
    const first = deck.splice(0, 7);
    const five = best(first);
    const copy = five && copyOf(five.cards, new Set(first), rng);
    if (!copy) continue;
    const rest = deck.filter((c) => !copy.includes(c));
    const second = [...copy, ...rest.splice(0, 2)];
    if (compareScore(five.score, best(second)!.score) !== 0) continue;
    const others = Array.from({ length: players - 2 }, () => rest.splice(0, 7));
    // Somebody better would win it alone.
    if (others.some((hand) => compareScore(best(hand)?.score ?? five.score, five.score) > 0)) continue;
    return inOrder(start, shuffle([first, second, ...others], rng).map((hand) => shuffle(hand, rng)), rest);
  }
  return null;
}

/** The hand with its deck in the order that gives every seat the cards meant for it. */
function inOrder(start: DealState, hands: readonly (readonly string[])[], spare: readonly string[]): DealState | null {
  const dealt: string[] = [];
  let s = start;
  for (let a = expectedAction(s); a; a = expectedAction(s)) {
    if (a.type === "card") {
      // With seven players there are not enough cards to burn: those the folded hands never got are.
      const unused = s.table.seats.flatMap((t, i) => (t.folded ? hands[i].slice(s.hands[i].length) : [])).filter((c) => !dealt.includes(c));
      const card = typeof a.to === "number" ? hands[a.to][s.hands[a.to].length] : (spare[s.burns.length] ?? unused[0]);
      if (card === undefined) return null;
      dealt.push(card);
      s = { ...s, stub: [card] };
    }
    s = perform(s, a).state;
  }
  return { ...start, stub: [...dealt, ...start.stub.filter((c) => !dealt.includes(c))] };
}

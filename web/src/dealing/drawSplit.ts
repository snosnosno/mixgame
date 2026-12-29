import { shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { bestHandFor } from "@/poker/showdown";
import { live } from "./betting";
import { expectedAction, perform, type DealState } from "./deal";
import { rulesOf } from "./showdown";

const TRIES = 200;

/** Two of the hands still in are the best of a half, if the cards of this draw are dealt from the top of `stub`. */
function ties(s: DealState, stub: readonly string[]): boolean {
  let at = 0;
  const hands = s.draw!.asked.flatMap((n, k) => {
    // From the left of the button, as they are dealt.
    const seat = (s.button + 1 + k) % s.players;
    if (s.table.seats[seat].folded) return [];
    const missing = s.spec.holeCards - s.hands[seat].length;
    at += missing;
    return [[...s.hands[seat], ...stub.slice(at - missing, at)]];
  });
  return Object.values(rulesOf(s.spec)).some((rule) => {
    if (!rule) return false;
    const [best, second] = hands.map((h) => bestHandFor(rule, s.spec, h)!.score).sort((a, b) => compareScore(b, a));
    return second !== undefined && compareScore(best, second) === 0;
  });
}

/**
 * Draw hands seldom tie, so they are made to: the hand is played up to the cards of its last draw, and the rest of the deck is put in
 * an order that makes two of them equal. Nobody has seen those cards, so all that came before stays as it was. Null when it does not work out.
 */
export function drawSplit(start: DealState, rng: Rng): DealState | null {
  let s = start;
  for (let a = expectedAction(s); s.step !== "cards" || s.draw!.round < s.spec.draws!; a = expectedAction(s)) {
    // Shuffled again, the deck is no longer the one it started with; run out with nothing to shuffle in, there is no such hand.
    if (!a || a.type === "scoop" || (a.type === "card" && s.stub.length === 0)) return null;
    s = perform(s, a).state;
  }
  if (live(s.table).length < 2) return null;
  const before = start.stub.slice(0, start.stub.length - s.stub.length);
  for (let i = 0; i < TRIES; i++) {
    const stub = shuffle(s.stub, rng);
    if (ties(s, stub)) return { ...start, stub: [...before, ...stub] };
  }
  return null;
}

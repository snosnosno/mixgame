import { ACE, deckFor, parseCard, shuffle } from "@/poker/core/cards";
import { randomInt, type Rng } from "@/poker/core/rng";
import { evaluateBadugi } from "@/poker/eval/badugi";
import { HandCategory } from "@/poker/eval/high";
import { evaluateLow27 } from "@/poker/eval/low27";
import type { VariantSpec } from "@/poker/variants/spec";

/**
 * A draw hand played out to the showdown (06-house-rules §3, draw): everyone is dealt, then on each
 * draw, starting left of the button (Player 1), each player throws away the cards that do not help
 * their low and gets as many new ones. When the stub runs short the discards are shuffled to finish
 * the draw. The rough strategy below only makes the final hands look like real ones (mostly lows,
 * close comparisons, the odd pair); the showdown is judged by the evaluators on the final cards.
 */
export interface DrawDeal {
  /** Final hands, Player 1 first (Player 1 sits just left of the button). */
  hands: string[][];
  /** Cards each player drew on each draw (0 = stood pat), `draws[player][draw]`. */
  draws: number[][];
}

/** Rank as a 2-7 value (2..14, ace high) or an ace-low value (A = 1). */
const value27 = (code: string) => parseCard(code).rank + 2;
const valueLow = (code: string) => {
  const r = parseCard(code).rank;
  return r === ACE ? 1 : r + 2;
};

/**
 * 2-7: stand pat on an unpaired, non-straight, non-flush hand no higher than `aim` (one more on the
 * last draw); otherwise keep different ranks up to `aim` (never an ace), at most four.
 */
function keep27(hand: string[], aim: number, last: boolean): string[] {
  const low = evaluateLow27(hand);
  const top = Math.max(...hand.map(value27));
  if (low.high.category === HandCategory.HighCard && top <= aim + (last ? 1 : 0)) return hand;
  const kept: string[] = [];
  for (const c of [...hand].sort((a, b) => value27(a) - value27(b))) {
    const v = value27(c);
    if (v <= aim && !kept.some((k) => value27(k) === v)) kept.push(c);
  }
  return kept.slice(0, 4);
}

/** Badugi: stand pat on a four-card badugi up to `aim` (one more on the last draw); else keep its low cards. */
function keepBadugi(hand: string[], aim: number, last: boolean): string[] {
  const best = evaluateBadugi(hand);
  if (best.cards.length === 4 && best.values[0] <= aim + (last ? 1 : 0)) return hand;
  const kept = best.cards.filter((c) => valueLow(c) <= aim);
  return kept.length === 4 ? kept.slice(1) : kept;
}

/**
 * Split games (badeucey 2-7 / badacey A-5 + badugi): play for the low half, as most players do, but
 * between cards of the same rank keep the one of a new suit so a badugi can come too. Stand pat on
 * an unpaired low no higher than `aim` (2-7: no straight or flush either).
 */
function keepSplit(lowValue: (code: string) => number, isLow: (hand: string[]) => boolean) {
  return (hand: string[], aim: number, last: boolean): string[] => {
    const top = Math.max(...hand.map(lowValue));
    if (isLow(hand) && top <= aim + (last ? 1 : 0)) return hand;
    const kept: string[] = [];
    const sorted = [...hand].sort((a, b) => lowValue(a) - lowValue(b));
    for (const c of sorted) {
      const v = lowValue(c);
      if (v > aim || kept.some((k) => lowValue(k) === v)) continue;
      // Same rank later with a suit not kept yet: wait for it.
      const suitTaken = kept.some((k) => parseCard(k).suit === parseCard(c).suit);
      const better = sorted.find((o) => o !== c && lowValue(o) === v && !kept.some((k) => parseCard(k).suit === parseCard(o).suit));
      kept.push(suitTaken && better ? better : c);
    }
    return kept.slice(0, 4);
  };
}

const keepBadeucey = keepSplit(value27, (h) => evaluateLow27(h).high.category === HandCategory.HighCard);
const keepBadacey = keepSplit(valueLow, (h) => new Set(h.map(valueLow)).size === h.length);

export function dealDraw(spec: VariantSpec, rng: Rng, players: number): DrawDeal {
  if (spec.family !== "draw") throw new Error(`${spec.id} is not a draw game`);
  const size = spec.holeCards;
  if (players * size > 52) throw new Error(`Not enough cards for ${players} players`);
  let stub = shuffle(deckFor(spec.deck), rng);
  let discards: string[] = [];
  const hands = Array.from({ length: players }, () => stub.splice(0, size));
  const draws: number[][] = hands.map(() => []);
  // Each player aims for a different low (7 … 10), so hands end up close but not alike.
  const aims = hands.map(() => 7 + randomInt(rng, 4));
  const keep = spec.badugi ? (spec.low === "27" ? keepBadeucey : keepBadacey) : spec.low === "27" ? keep27 : keepBadugi;
  const rounds = spec.draws ?? 1;
  for (let d = 0; d < rounds; d++) {
    const last = d === rounds - 1;
    hands.forEach((hand, p) => {
      const kept = keep(hand, aims[p], last);
      const thrown = hand.filter((c) => !kept.includes(c));
      const n = thrown.length;
      if (stub.length < n) {
        // Shuffle the earlier discards (not this player's) under what is left of the stub.
        stub = [...stub, ...shuffle(discards, rng)];
        discards = [];
      }
      discards.push(...thrown);
      hands[p] = [...kept, ...stub.splice(0, n)];
      draws[p].push(n);
    });
  }
  // Players fan their cards high to low, as a dealer reads them at the showdown.
  const value = spec.low === "27" ? value27 : valueLow;
  return { hands: hands.map((h) => [...h].sort((a, b) => value(b) - value(a))), draws };
}

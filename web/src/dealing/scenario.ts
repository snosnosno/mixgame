import { FULL_DECK, shuffle } from "@/poker/core/cards";
import { createRng, randomInt, type Rng } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";
import { live } from "./betting";
import { expectedAction, perform, startDeal, type DealState } from "./deal";
import { potsOf } from "./showdown";

export const SCENARIOS = ["showdown", "allFold", "allIn", "sidePot", "split"] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** Longer rounds of betting than this only tire. */
const MAX_TURNS = 30;
const MAX_POTS = 3;
const TRIES = 20_000;

/** Runs the hand to the end without a mistake. */
export function playOut(start: DealState): DealState {
  let s = start;
  for (let a = expectedAction(s); a; a = expectedAction(s)) s = perform(s, a).state;
  return s;
}

/** What kind of hand it turned out to be, or null for one not worth dealing. */
export function kindOf(end: DealState): Scenario | null {
  const pots = potsOf(end);
  if (end.turns > MAX_TURNS || pots.length > MAX_POTS) return null;
  const { seats } = end.table;
  const left = live(end.table);
  // Fewer turns than players: everybody folded to the big blind, and there was nothing to deal.
  if (left.length === 1) return end.turns < end.players ? null : "allFold";
  if (pots.some((p) => p.eligible.length < 2)) return null;
  if (pots.length > 1) return "sidePot";
  if (left.some((i) => seats[i].allIn)) return "allIn";
  return end.won.length > 1 ? "split" : "showdown";
}

function stacksFor(kind: Scenario, players: number, rng: Rng): number[] {
  const short = kind === "allIn" || kind === "sidePot";
  return Array.from({ length: players }, () => (short && rng() < 0.7 ? 1500 + 100 * randomInt(rng, 60) : 20_000 + 100 * randomInt(rng, 200)));
}

/** A hand that ends the wanted way when it is dealt right. The button is anywhere unless it is given. */
export function dealHand(spec: VariantSpec, players: number, kind: Scenario, seed: string, button?: number): DealState {
  // Two players cannot make a side pot.
  const want = kind === "sidePot" && players < 3 ? "allIn" : kind;
  for (let i = 0; i < TRIES; i++) {
    const rng = createRng(`${seed}:${i}`);
    const start = startDeal(spec, players, rng, { button, stacks: stacksFor(want, players, rng), deck: shuffle(FULL_DECK, rng) });
    if (kindOf(playOut(start)) === want) return start;
  }
  throw new Error(`No ${want} hand for ${players} players from seed ${seed}`);
}

/** Any kind of hand, each as often as the others. */
export const anyKind = (rng: Rng): Scenario => SCENARIOS[randomInt(rng, SCENARIOS.length)];

import { FULL_DECK, shuffle } from "@/poker/core/cards";
import { randomInt, type Rng } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";

/**
 * Board cards for a postflop betting scene: a flop, turn or river, so the street is not just a word.
 * They are only scenery (betting questions never depend on them), dealt after the question so they
 * do not change it.
 */
export function sceneBoard(spec: VariantSpec, street: "preflop" | "postflop", rng: Rng): string[] {
  if (street === "preflop" || spec.family !== "board") return [];
  return shuffle(FULL_DECK, rng).slice(0, 3 + randomInt(rng, 3));
}

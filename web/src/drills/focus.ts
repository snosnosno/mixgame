import { createRng } from "@/poker/core/rng";

/**
 * Practising one type of question (DrillUI.tag) more. Not every question is of that type: with some of them
 * ("cap", all-in) the type alone would give the answer away.
 */
export const FOCUS_SHARE = 0.65;
/** Rare types take some looking; a type the game never deals must not hang the page. */
const TRIES = 400;

/** The rng seed of question `n` of a round, so that the type comes up in about FOCUS_SHARE of them or more. */
export function focusedKey(seed: string, n: number, isType: (key: string) => boolean): string {
  const base = `${seed}:${n}`;
  if (createRng(`${base}:mix`)() >= FOCUS_SHARE) return base;
  for (let i = 0; i < TRIES; i++) {
    const key = i ? `${base}.${i}` : base;
    if (isType(key)) return key;
  }
  return base;
}

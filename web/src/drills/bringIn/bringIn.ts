import { deckFor, shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import { firstToAct, studDirection, type FirstToAct, type StudDirection } from "@/poker/stud";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Bring-in & action order (Phase 5): the face-up cards of a stud street are on the table; the
 * dealer points to the seat that brings in (3rd street) or acts first (4th street on).
 * Ties broken by suit are the classic mistake, so a share of questions is dealt with one.
 */
export type StudStreet = 3 | 4 | 5 | 6 | 7;

export interface BringInQuestion {
  variant: string;
  street: StudStreet;
  dir: StudDirection;
  /** Each seat's face-up cards in deal order; null = folded earlier in the hand. */
  up: (string[] | null)[];
  result: FirstToAct;
}

export interface BringInAnswer {
  pick: number | null;
}

/** How often each street comes up (3rd street, the bring-in, most). */
export const STREET_WEIGHTS: Record<StudStreet, number> = { 3: 0.35, 4: 0.25, 5: 0.15, 6: 0.15, 7: 0.1 };
/** Share of questions with a tie the suits must settle. */
export const TIE_SHARE = 0.4;
/** From 4th street, each player folded earlier with this chance (at least two stay in). */
export const FOLD_CHANCE = 0.2;
const TRIES = 400;

export const MAX_BRING_IN_PLAYERS = 8;

/** Face-up cards on a street: one on 3rd, then one more a street up to four (7th is dealt down). */
export const upCount = (street: StudStreet) => Math.min(street - 2, 4);

export const bringInDrill: DrillDefinition<BringInQuestion> = {
  id: "bringIn",
  supports: (spec) => spec.family === "stud" && spec.drills.includes("bringIn"),
  playerRange: (spec) => [2, Math.min(spec.maxPlayers, MAX_BRING_IN_PLAYERS)],
  generate: (spec, rng, opts) => generateBringIn(spec, rng, opts),
};

function pickStreet(rng: Rng): StudStreet {
  let r = rng();
  for (const [s, w] of Object.entries(STREET_WEIGHTS)) {
    if (r < w) return Number(s) as StudStreet;
    r -= w;
  }
  return 3;
}

/** One deal of a street. */
export function dealStreet(spec: VariantSpec, rng: Rng, players: number, street: StudStreet): BringInQuestion {
  const dir = studDirection(spec.low !== null, spec.high !== null);
  const deck = shuffle(deckFor(spec.deck), rng);
  const n = upCount(street);
  const folded = new Set<number>();
  if (street > 3) {
    for (let p = 0; p < players; p++) if (rng() < FOLD_CHANCE && players - folded.size > 2) folded.add(p);
  }
  const up = Array.from({ length: players }, (_, p) => (folded.has(p) ? null : deck.slice(p * n, (p + 1) * n)));
  return { variant: spec.id, street, dir, up, result: firstToAct(up, dir) };
}

export function generateBringIn(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">): BringInQuestion {
  const street = pickStreet(rng);
  const wantTie = rng() < TIE_SHARE;
  let q = dealStreet(spec, rng, players, street);
  for (let i = 1; wantTie && i < TRIES && q.result.tied.length < 2; i++) q = dealStreet(spec, rng, players, street);
  return q;
}

export const startBringIn = (): BringInAnswer => ({ pick: null });
export const bringInPoints = (q: BringInQuestion, a: BringInAnswer) => (a.pick === q.result.seat ? 1 : 0);

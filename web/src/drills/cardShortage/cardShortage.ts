import type { Rng } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Running out of cards in stud (APT 7-Card Stud, "Additional Stud Rule"; 06-house-rules):
 * before 7th street the dealer checks the stub. Enough for a burn and a card each → deal as usual.
 * Not enough → scramble the stub with the burn cards, burn one, deal. Still not enough → burn one
 * and turn a single community card that every player shares.
 * Folded hands are dead and never go back into play; only the stub and the burns are used.
 */
export type ShortageAction = "normal" | "scramble" | "community";
export const SHORTAGE_ACTIONS: readonly ShortageAction[] = ["normal", "scramble", "community"];

export const DECK_SIZE = 52;
/** 4th, 5th and 6th street are each dealt after a burn; 3rd street is dealt without one. */
export const BURNS_BEFORE_7TH = 3;

export interface ShortageQuestion {
  variant: string;
  /** Players dealt in on 3rd street, then still in on 4th, 5th, 6th and 7th street. */
  live: [number, number, number, number, number];
  /** Cards dealt to players so far (3 each on 3rd, then 1 per live player on 4th–6th). */
  dealt: number;
  burns: number;
  stub: number;
  /** For "scramble": the stub plus the burns, less the new burn. */
  scrambled: number;
  answer: ShortageAction;
}

export interface ShortageAnswer {
  pick: ShortageAction | null;
}

export const MIN_SHORTAGE_PLAYERS = 7;
const TRIES = 200;

export const cardShortageDrill: DrillDefinition<ShortageQuestion> = {
  id: "cardShortage",
  supports: (spec) => spec.family === "stud" && spec.drills.includes("cardShortage"),
  playerRange: (spec) => [MIN_SHORTAGE_PLAYERS, Math.min(spec.maxPlayers, 8)],
  generate: (spec, rng, opts) => generateShortage(spec, rng, opts),
};

/** The dealer's count before 7th street. */
export function judgeShortage(live: ShortageQuestion["live"]): Omit<ShortageQuestion, "variant" | "live"> {
  const [p3, p4, p5, p6, p7] = live;
  const dealt = 3 * p3 + p4 + p5 + p6;
  const burns = BURNS_BEFORE_7TH;
  const stub = DECK_SIZE - dealt - burns;
  const scrambled = stub + burns - 1;
  const answer: ShortageAction = stub - 1 >= p7 ? "normal" : scrambled >= p7 ? "scramble" : "community";
  return { dealt, burns, stub, scrambled, answer };
}

/** Players fold street by street (each with `foldChance`), at least two reach 7th street. */
function dealLive(rng: Rng, players: number, foldChance: number): ShortageQuestion["live"] {
  const live = [players];
  for (let s = 1; s < 5; s++) {
    let n = live[s - 1];
    const start = n;
    for (let p = 0; p < start; p++) if (n > 2 && rng() < foldChance) n--;
    live.push(n);
  }
  return live as ShortageQuestion["live"];
}

/**
 * Each answer that can happen at this table comes up about as often as the others. Seven players
 * never need a community card (stub + burns covers them), so it is only dealt at eight.
 */
export function generateShortage(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">): ShortageQuestion {
  const possible = players >= 8 ? SHORTAGE_ACTIONS : SHORTAGE_ACTIONS.slice(0, 2);
  const want = possible[Math.floor(rng() * possible.length)];
  // Few folds make a shortage; a community card needs (almost) nobody folding.
  const foldChance = want === "community" ? 0.01 : want === "scramble" ? 0.05 : 0.2;
  let live = dealLive(rng, players, foldChance);
  for (let i = 1; i < TRIES && judgeShortage(live).answer !== want; i++) live = dealLive(rng, players, foldChance);
  return { variant: spec.id, live, ...judgeShortage(live) };
}

export const startShortage = (): ShortageAnswer => ({ pick: null });
export const shortagePoints = (q: ShortageQuestion, a: ShortageAnswer) => (a.pick === q.answer ? 1 : 0);

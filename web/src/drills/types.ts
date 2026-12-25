import type { Rng } from "@/poker/core/rng";
import type { HouseRules } from "@/poker/rules/houseRules";
import type { DrillId, VariantSpec } from "@/poker/variants/spec";

/** Options chosen on the drill's start screen. */
export interface DrillOptions {
  players: number;
  /** House rules the answers are judged by (APT unless the player changed an option). */
  rules: HouseRules;
  /** Drills with `blindLevels`: the big blind of the level picked; undefined = random each question. */
  bigBlind?: number;
}

/**
 * The pure half of a drill (plan/02-architecture.md §4): which games it supports and how it makes
 * questions. Answer handling and explanations live next to each drill; the React view is mapped
 * separately (src/components/drills) so this stays testable without a DOM.
 */
export interface DrillDefinition<Q> {
  id: DrillId;
  supports(spec: VariantSpec): boolean;
  /** Smallest and largest player count the start screen offers for this game. */
  playerRange(spec: VariantSpec): readonly [number, number];
  /** Blind levels the start screen offers (with "random"); absent = no blind choice. */
  blindLevels?: readonly { small: number; big: number }[];
  /** The game ends after this many questions, with no clock; absent = the usual 60 seconds. */
  questions?: number;
  /** Same spec + same rng sequence + same options → same question. */
  generate(spec: VariantSpec, rng: Rng, opts: DrillOptions): Q;
}

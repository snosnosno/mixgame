import type { DealAction, DealOutcome, DealState } from "@/dealing/deal";
import type { Sample, Vec } from "@/dealing/pitch";
import type { Card3D } from "./card";

export interface Options {
  canvas: HTMLCanvasElement;
  /** Its children are kept over the place named in `data-at` ("seat:2", "pot:0"). */
  labels: HTMLElement;
  state: DealState;
  /** Applies the dealer's move to the hand; the scene shows what came of it. */
  perform: (a: DealAction) => DealOutcome;
  reduced: boolean;
}
export interface Motion {
  start: number;
  ms: number;
  step: (u: number) => void;
  end?: () => void;
}
export interface Held {
  pointer: number;
  samples: Sample[];
  /** A card from the deck, the open card in front of the dealer, the flop pile being turned from `from`, a player's two cards, bets, or a pot. */
  what: "card" | "front" | "pile" | "hand" | "chips" | "pot";
  /** The seat of the hand or of the uncalled chips, or the number of the pot. */
  n: number;
  card: Card3D | null;
  from: number;
  start: Vec;
  at: Vec;
}

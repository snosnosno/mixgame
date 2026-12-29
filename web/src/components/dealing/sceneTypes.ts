import type { Group, Vector3 } from "three";
import type { TableLayout } from "@/dealing/layout";
import type { DealAction, DealOutcome, DealState } from "@/dealing/deal";
import type { Scoop } from "@/dealing/draw";
import type { Sample, Vec } from "@/dealing/pitch";
import type { PotPile } from "@/dealing/showdown";
import type { Row } from "@/dealing/chipWork";
import type { Card3D } from "./card";

export interface Options {
  canvas: HTMLCanvasElement;
  /** Its children are kept over the place named in `data-at` ("seat:2", "pot:0"). */
  labels: HTMLElement;
  state: DealState;
  /** Applies the dealer's move to the hand; the scene shows what came of it. */
  perform: (a: DealAction) => DealOutcome;
  /** A pot that has to be cut was tapped. */
  onCut: () => void;
  /** Chips were moved in front of the dealer; `row`: the stack they came from. */
  onChips: (rows: readonly Row[], row: number) => void;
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
  /** A card from the deck, the open card in front of the dealer, the flop pile being turned from `from`, a player's cards, a card lying face up, cards thrown in for new ones, the burns or the muck to be shuffled in, bets, a pot, or a part of one. */
  what: "open" | "loose" | Scoop | "card" | "front" | "pile" | "hand" | "chips" | PotPile;
  /** The seat of the hand or of the uncalled chips, or the number of the pot. */
  n: number;
  /** Whose share of a cut pot it is. */
  share?: number;
  card: Card3D | null;
  /** Where an open card was picked up. */
  home?: Vector3;
  /** Cards picked up together, or, held still on a shown card, all cards of that hand: in order, and where they lay. */
  all?: { card: Card3D; home: Vector3; dx: number }[];
  from: number;
  /** How long the finger has not moved, as of when. */
  still: { ms: number; at: number };
  start: Vec;
  at: Vec;
}

/** A part of the hand with its own way of handling the cards: it gets the fingers instead of the table. */
export interface Stage extends Group {
  press: (pointer: number, p: Vec) => boolean;
  drag: (pointer: number, p: Vec) => void;
  release: (pointer: number, cancelled?: boolean) => void;
  place: (l: TableLayout) => void;
  /** Shows move `a` being made, right or wrong; false when it has to wait. */
  auto: (a: DealAction) => boolean;
  guide: () => { from: Vec; to: Vec } | null;
  dispose: () => void;
}

import type { Group, Vector3 } from "three";
import type { TableLayout } from "@/dealing/layout";
import type { DealAction, DealOutcome, DealState } from "@/dealing/deal";
import type { Scoop } from "@/dealing/draw";
import type { Sample, Vec } from "@/dealing/pitch";
import type { PotPile } from "@/dealing/showdown";
import type { Lay } from "@/dealing/betLay";
import type { Row } from "@/dealing/chipWork";
import type { Card3D } from "./card";

export interface Options {
  canvas: HTMLCanvasElement;
  /** Its children are kept over the place named in `data-at` ("seat:2", "pot:0"). */
  labels: HTMLElement;
  state: DealState;
  /** The hand is under way already: it was left, or the page was loaded again. */
  resumed?: boolean;
  /** Applies the dealer's move to the hand; the scene shows what came of it. */
  perform: (a: DealAction) => DealOutcome;
  /** A pot that has to be cut was tapped. */
  onCut: () => void;
  /** Chips were moved in front of the dealer; `row`: the stack they came from. */
  onChips: (rows: readonly Row[], row: number) => void;
  /** The bet to be read out was spread or cut; null: it is no longer in the dealer's hands. */
  onLay: (lay: Lay | null) => void;
  /** Draw games: the stub was spread to be counted, or put together again. */
  onStub: (spread: boolean) => void;
  reduced: boolean;
}
export interface Motion {
  start: number;
  ms: number;
  step: (u: number) => void;
  end?: () => void;
}
/** Draw games: cards picked up together. */
export type Bunch = "loose" | "laid" | "apart" | Scoop;
export interface Held {
  pointer: number;
  samples: Sample[];
  /** A card from the deck, the open card in front of the dealer, the flop pile being turned from `from`, a player's cards, a card lying face up, one that turned over on the deal, a bunch, bets, a pot, or a part of one. */
  what: "open" | "flashed" | Bunch | "card" | "front" | "pile" | "hand" | "chips" | PotPile;
  /** The seat of the hand, of the cards thrown in or of the uncalled chips, or the number of the pot. */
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
  start: Sample;
  at: Vec;
  /** It has been away from where it was picked up: put back there, it is no tap. */
  moved: boolean;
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

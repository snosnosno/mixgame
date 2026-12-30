import { handSpot } from "../handSpots";
import { betSpot, burnSpot, CARD, stubSpot, tableLayout, type TableLayout } from "../layout";
import type { Vec } from "../pitch";
import { spread, type QuizCards, type Round } from "./spread";

/** The middle of a card: how high it lies on the ones under it, and how it is turned on the table. */
export interface CardSpot extends Vec {
  y: number;
  yaw: number;
}

/** Where everything of a question lies. */
export interface Arrangement {
  table: TableLayout;
  /** The cards of each seat, none when it has folded. */
  hands: CardSpot[][];
  /** The room of each seat's hand, folded or not. */
  seats: CardSpot[][];
  boards: CardSpot[][];
  stub: CardSpot[];
  burns: CardSpot[];
  muck: CardSpot[];
  /** The players sit round the table. */
  round: (Pick<Round, "button"> & {
    bets: Vec[];
    /** Open cloth in the middle, for a line of text. */
    middle: Vec;
  }) | null;
}

/** Wider than this (width / height), the long table is used; the cards are bigger on the small one. */
const WIDE = 1.35;

/** On the small table a long stub lies a little closer than when dealing, off the hands next to the dealer. */
const CLOSER = 0.92;

/** Each card lies on the one before it. */
const level = (k: number) => CARD.t * (0.7 + k * 1.3);
const flat = (row: readonly Vec[]): CardSpot[] => row.map((p, k) => ({ ...p, y: level(k), yaw: 0 }));

/** The table of a question on a screen of this shape (width / height). */
export function arrange(cards: QuizCards, aspect: number): Arrangement {
  if (cards.round) return around(cards, cards.round, aspect);
  const at = spread(cards, aspect);
  const seats = at.hands.map(flat);
  return { table: tableLayout(6, false), hands: seats.map((h, i) => (cards.hands[i] ? h : [])), seats, boards: at.boards.map(flat), stub: [], burns: [], muck: [], round: null };
}

/** As when dealing: seat 1 at the dealer's left, then clockwise, the muck at the dealer's right and the burns at the left. */
function around({ hands, boards }: QuizCards, { button, holeCards, stub, burns, muck }: Round, aspect: number): Arrangement {
  const l = tableLayout(hands.length, aspect < WIDE, button, boards.length);
  const row = (n: number, spot: (k: number) => Vec) => flat(Array.from({ length: n }, (_, k) => spot(k)));
  const hand = (seat: number, n: number) => Array.from({ length: n }, (_, k) => handSpot(l, seat, k, { cards: holeCards, shown: null, folded: false }));
  return {
    table: l,
    hands: hands.map((h, seat) => hand(seat, h?.length ?? 0)),
    seats: hands.map((_, seat) => hand(seat, holeCards)),
    boards: boards.map((b, i) => row(b.length, (k) => (i === 0 ? l.board : l.board2)[k])),
    stub: row(stub, (k) => ({ ...stubSpot(l, k, stub), x: stubSpot(l, k, stub).x * (l.tall ? CLOSER : 1) })),
    burns: row(burns, (k) => burnSpot(l, k)),
    // Thrown there by hand, but the same every time.
    muck: row(muck, (k) => ({ x: l.muck.x + ((k * 5) % 7) * 0.35 - 1, z: l.muck.z + ((k * 3) % 5) * 0.4 - 0.8 })).map((p, k) => ({ ...p, yaw: (((k * 7) % 11) / 11 - 0.5) * 0.7 })),
    round: { button, bets: hands.map((_, seat) => betSpot(l, seat)), middle: boards.length > 0 ? l.front : { x: 0, z: 0 } },
  };
}

import { handSpot } from "../handSpots";
import { betSpot, burnSpot, buttonSpot, CARD, stubSpot, studLayout, tableLayout, type TableLayout } from "../layout";
import type { Vec } from "../pitch";
import { betArea, betLot, closeLots, cutLots, type Area, type ChipLot, type Lots } from "./lots";
import { spread, type PotCut, type QuizCards, type Round } from "./spread";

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
  chips: ChipLot[];
  /** The places of the chips, by name. */
  areas: Record<string, Area>;
  /** The players sit round the table. */
  round: {
    button: Vec | null;
    /** Open cloth in the middle, for a line of text. */
    middle: Vec;
  } | null;
  /** What the camera looks at. */
  view: "rows" | "round" | "cut" | "close";
}

/** Wider than this (width / height), the long table is used; the cards are bigger on the small one. */
const WIDE = 1.35;

/** On the small table a long stub lies a little closer than when dealing, off the hands next to the dealer. */
const CLOSER = 0.92;

/** Chips are pushed in from this far behind the bet (cm). */
const BEHIND = 9;

/** Each card lies on the one before it. */
const level = (k: number) => CARD.t * (0.7 + k * 1.3);
const flat = (row: readonly Vec[]): CardSpot[] => row.map((p, k) => ({ ...p, y: level(k), yaw: 0 }));

/** The table of a question on a screen of this shape (width / height). */
export function arrange(cards: QuizCards, aspect: number): Arrangement {
  if (cards.round) return around(cards, cards.round, aspect);
  if (cards.potCut) return cutting(cards.potCut, aspect);
  if (cards.close) return { ...NOTHING, ...chipsOf(closeLots(cards.close, aspect)), table: tableLayout(6, false), view: "close" };
  const at = spread(cards, aspect);
  const seats = at.hands.map(flat);
  return { ...NOTHING, table: tableLayout(6, false), hands: seats.map((h, i) => (cards.hands[i] ? h : [])), seats, boards: at.boards.map(flat) };
}

const NOTHING: Omit<Arrangement, "table"> = { hands: [], seats: [], boards: [], stub: [], burns: [], muck: [], chips: [], areas: {}, round: null, view: "rows" };
const chipsOf = ({ lots, areas }: Lots) => ({ chips: lots, areas });

/** As when dealing: seat 1 at the dealer's left, then clockwise, the muck at the dealer's right and the burns at the left. */
function around({ hands, boards, stud }: QuizCards, { button, bets, holeCards, stub, burns, muck, pot = 0, dim = [] }: Round, aspect: number): Arrangement {
  const l = stud ? studLayout(hands.length, aspect < WIDE) : tableLayout(hands.length, aspect < WIDE, button, boards.length);
  const at = hands.map((_, seat) => betSpot(l, seat));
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
    chips: [...bets.map((n, seat) => ({ ...betLot(`bet:${seat}`, n, at[seat], { x: at[seat].x + l.out[seat].x * BEHIND, z: at[seat].z + l.out[seat].z * BEHIND }), dim: dim.includes(seat) })), betLot("pot", pot, l.pots[0])],
    areas: { ...Object.fromEntries(at.map((p, seat) => [`bet:${seat}`, betArea(p)])), pot: betArea(l.pots[0]) },
    round: { button: button === undefined ? null : buttonSpot(l, button), middle: boards.length > 0 ? l.front : { x: 0, z: 0 } },
    view: "round",
  };
}

/** The table a pot is cut on: without cards the seats move in, so that the chips look bigger. Shares of the small table, for a screen higher than wide, as wide as high, and at most. */
const CLOSE = { x: 0.72, narrow: 0.62, most: 1.35, high: 0.9, low: 0.74 };
/** The pot lies this far below the far seats, the first row of stacks below the pot, the button beside its seat (cm). */
const FROM_FAR = { wide: 14.5, tall: 19 };
const TO_STACKS = { wide: 14.5, tall: 16 };
const BUTTON_ASIDE = 8.5;

function cutting(cut: PotCut, aspect: number): Arrangement {
  const shape = aspect > 1 ? "wide" : "tall";
  const x = shape === "tall" ? CLOSE.narrow : Math.min(CLOSE.x * aspect, CLOSE.most);
  const small = tableLayout(cut.players, true, cut.button, 0);
    const z = aspect > WIDE ? CLOSE.low : CLOSE.high;
  const seats = small.seats.map((s) => ({ x: s.x * x, z: s.z * z }));
  const potZ = -30 * z + FROM_FAR[shape];
  const l: TableLayout = { ...small, rx: small.rx * x, rz: small.rz * z, seats, pots: [{ x: 0, z: potZ }], work: { x: 0, z: potZ + TO_STACKS[shape] } };
  const [s, o] = [seats[cut.button], small.out[cut.button]];
  return {
    ...NOTHING,
    ...chipsOf(cutLots(l, cut)),
    table: l,
    hands: seats.map(() => []),
    seats: seats.map((p) => [{ ...p, y: 0, yaw: 0 }]),
    round: { button: { x: s.x - o.z * BUTTON_ASIDE, z: s.z + o.x * BUTTON_ASIDE }, middle: { x: 0, z: potZ + TO_STACKS[shape] } },
    view: "cut",
  };
}

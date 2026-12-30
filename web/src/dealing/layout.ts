import type { BoardPlace } from "./boards";
import type { Place } from "./deal";
import { distance, type Target, type Vec } from "./pitch";

/** Real sizes in cm (poker card 63 × 88 mm, casino chip 39 mm). */
export const CARD = { w: 6.35, h: 8.89, t: 0.03 };
export const CHIP = { r: 1.95, h: 0.33 };
/** Width of the big index on a stud card: of a card under another at least this much stays in sight. */
export const JUMBO = 2.2;
/** Board cards side by side, with a finger-wide gap. */
export const BOARD_STEP = CARD.w + 0.75;
/** Two boards, one above the other. */
const BOARD_ROW = CARD.h + 0.5;

/** The dealer button. */
export const BUTTON_R = 2.6;

/** A bet stands this far in front of the seat's cards; closer where a second board needs the room. */
const REACH = { one: 8.5, two: 6.5 };

export interface TableLayout {
  rx: number;
  rz: number;
  /** The seat with the dealer button, whose bet makes room for it. */
  button: number;
  deck: Vec;
  /** The middle of the main pot and of up to two side pots, at the dealer's left. */
  pots: Vec[];
  /** The low half of a pot cut in two: open cloth beside the main pot, away from the side pots. */
  low: Vec;
  /** Double board: the bottom board's part of a pot, until it is pushed or cut itself. */
  second: Vec;
  /** How far in front of the cards a bet stands. */
  reach: number;
  /** Where dead cards go, at the dealer's right. */
  muck: Vec;
  /** Draw games: the discards of this draw, beside the muck until the draw is over. */
  apart: Vec;
  /** The first burn card: its far end is tucked under the pot. */
  burn: Vec;
  /** Open cloth in front of the dealer: where to tap, and where the turn may be opened first. */
  front: Vec;
  /** Chip work in front of the dealer: the middle of its first row. */
  work: Vec;
  /** Where the deck waits meanwhile. */
  aside: Vec;
  /** Five board places, left to right; in a double board game those of the top board. */
  board: Vec[];
  /** The bottom board, nearer the dealer. Empty in other games. */
  board2: Vec[];
  /** Where each seat's cards stop, seat 0 at the dealer's left, going round clockwise. */
  seats: Vec[];
  /** Unit vector from the middle of the table towards each seat. */
  out: Vec[];
  /** There is no board: stud and draw games. */
  bare: boolean;
  /** Stud: every hand is a row of cards across, so chips keep further off its ends. */
  stud: boolean;
  /** The smaller table of a phone held upright. */
  tall: boolean;
}

/** The table is a rectangle with well rounded corners: how far `p` is out, 1 at the edge of the cloth. */
const CORNER = 4;
export const outness = (l: { rx: number; rz: number }, p: Vec) => (Math.abs(p.x / l.rx) ** CORNER + Math.abs(p.z / l.rz) ** CORNER) ** (1 / CORNER);
/** The edge of such a rectangle at the angle `a`. */
export function rim(rx: number, rz: number, a: number): Vec {
  const round = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / CORNER);
  return { x: round(Math.cos(a)) * rx, z: round(Math.sin(a)) * rz };
}

/** One player at either end of the table and the others in a row facing the dealer, as far apart as there is room: `far` of them at most `most` off the middle. */
function around(n: number, side: Vec, farZ: number, most: number): Vec[] {
  const far = n - 2;
  const room = (x: number) => Math.min((2 * x) / (far - 1), Math.hypot(side.x - x, side.z - farZ));
  let x = 0;
  for (let at = 0; far > 1 && at <= most; at += 0.1) if (room(at) >= room(x)) x = at;
  const row = Array.from({ length: far }, (_, i) => ({ x: far === 1 ? 0 : -x + (2 * x * i) / (far - 1), z: farZ }));
  return [{ x: -side.x, z: side.z }, ...row, { ...side }];
}

/** A long table on a wide screen; a deeper, narrower one on a phone held upright. `boards`: 0 without a board. */
export function tableLayout(players: number, tall: boolean, button = -1, boards = 1): TableLayout {
  const two = boards === 2;
  // Fewer players sit closer on the small table, so all of it is seen bigger.
  const side = { x: tall ? (players > 6 ? 40 : 37) : 62, z: tall ? -1 : -4 };
  const rx = side.x + (tall ? 11 : 20);
  const rz = tall ? 45 : 47;
  const seats = around(players, side, tall ? -30 : -34, side.x - (tall ? 8.5 : 7));
  const out = seats.map((_, i) => (i === 0 ? { x: -1, z: 0 } : i === players - 1 ? { x: 1, z: 0 } : { x: 0, z: -1 }));
  // The narrow table has bets level with its middle: the board lies nearer the dealer there.
  const boardZ = two ? (tall ? -6 : -7.4) : -2;
  const line = (z: number): Vec[] => Array.from({ length: 5 }, (_, i) => ({ x: (i - 2) * BOARD_STEP, z }));
  const pots = tall ? [{ x: -14, z: 15.5 }, { x: -25.5, z: 15.5 }, { x: -37, z: 15.5 }] : [{ x: -18, z: 14 }, { x: -31, z: 14 }, { x: -44, z: 14 }];
  return {
    rx,
    rz,
    button,
    deck: { x: 0, z: 27 },
    pots,
    low: { x: pots[0].x + 11.5, z: pots[0].z },
    second: { x: pots[0].x + (tall ? 20.5 : 23), z: pots[0].z },
    reach: two && tall ? REACH.two : REACH.one,
    muck: { x: -pots[0].x, z: pots[0].z },
    apart: { x: -pots[1].x, z: pots[0].z },
    burn: { x: pots[0].x, z: pots[0].z + 5 },
    front: { x: 0, z: tall ? 14.5 : 13 },
    work: { x: 0, z: 22.5 },
    aside: { x: 30, z: 27 },
    board: line(boardZ),
    board2: two ? line(boardZ + BOARD_ROW) : [],
    seats,
    out,
    bare: boards === 0,
    stud: false,
    tall,
  };
}

/** From the middle of a row of stud cards to chips beside it. */
const BESIDE = 11.8;
/**
 * A stud table: no board and no button. Upright the rows of cards lie in two columns, the right one between the rows of the left,
 * since next to each other round the end of the table they would cover one another.
 */
export function studLayout(players: number, tall: boolean): TableLayout {
  const l = { ...tableLayout(players, tall, -1, 0), stud: true };
  if (!tall) return l;
  const left = Math.ceil(players / 2);
  const step = Math.min(22, 44 / Math.max(left - 1, 1));
  const low = -20 + (step * (left - 1)) / 2;
  const seats = l.seats.map((_, i) => {
    const z = i < left ? low - i * step : low - (players - 1 - i + (players % 2) / 2) * step;
    const edge = l.rx * Math.sqrt(1 - (z / l.rz) ** 2);
    return { x: (i < left ? -1 : 1) * (edge - BESIDE - CHIP.r - 1), z };
  });
  return { ...l, seats, out: seats.map((s) => ({ x: Math.sign(s.x), z: 0 })) };
}
/** How far from the middle of a hand its chips lie: `d` in front of or behind the cards, more at the ends of a stud row. */
const off = (l: TableLayout, seat: number, d: number) => (l.stud ? Math.abs(l.out[seat].x) * BESIDE + Math.abs(l.out[seat].z) * d : d);

const before = (l: TableLayout, seat: number, reach: number): Vec => ({ x: l.seats[seat].x - l.out[seat].x * reach, z: l.seats[seat].z - l.out[seat].z * reach });

/** `d` to the side of `p` as its seat sees it, on the side away from the board. */
function aside(l: TableLayout, seat: number, p: Vec, d: number): Vec {
  const o = l.out[seat];
  const sides = [d, -d].map((k) => ({ x: p.x - o.z * k, z: p.z + o.x * k }));
  return distance(sides[0], l.board[2]) > distance(sides[1], l.board[2]) ? sides[0] : sides[1];
}

/** In front of the cards; beside the button where that lies. */
export function betSpot(l: TableLayout, seat: number): Vec {
  const p = before(l, seat, off(l, seat, l.reach));
  return seat === l.button ? aside(l, seat, p, BUTTON_R + CHIP.r + 0.3) : p;
}

/** Cards thrown in lie in front of the hand, beside the button where that lies. */
export function looseSpot(l: TableLayout, seat: number, k: number): Vec {
  const [o, p] = [l.out[seat], before(l, seat, l.reach + 0.8)];
  const at = seat === l.button ? aside(l, seat, p, BUTTON_R + CARD.w / 2 + 2) : p;
  return { x: at.x - o.z * (k - 1) * 1.3, z: at.z + o.x * (k - 1) * 1.3 };
}

/** New cards laid down in front of the dealer overlap, so they can be counted. */
export const laidSpot = (l: TableLayout, k: number): Vec => ({ x: l.front.x + (k - 1.5) * 2.6, z: l.front.z });

/** Draw games: the stub spread face down in front of the dealer, a gap after every five so it is counted at a glance. */
export function stubSpot(l: TableLayout, k: number, n: number): Vec {
  // The narrow table takes twenty in a row; on the wide one they move closer, off the buttons in the corner.
  const row = l.tall ? 20 : n;
  const wide = (i: number) => i * 1.6 + Math.floor(i / 5) * 2.4;
  const x = (i: number) => wide(i) * Math.min(1, 52 / wide(row));
  const first = Math.floor(k / row) * row;
  return { x: x(k - first) - x(Math.min(row, n - first) - 1) / 2, z: l.deck.z + (l.tall ? 0 : 1.5) + (first / row) * 5.8 };
}

export const seatTargets = (l: TableLayout): Target<Place>[] => l.seats.map((s, place) => ({ ...s, place, radius: 10 }));
export const burnTarget = (l: TableLayout): Target<Place> => ({ ...l.burn, place: "burn", radius: 8 });
/** Burn cards lie apart, so they can be counted. */
export const burnSpot = (l: TableLayout, k: number): Vec => ({ x: l.burn.x - k * 1.7, z: l.burn.z });
/** The flop is stacked on the first board place; the turn and river go to the fourth and fifth. */
export const boardSpot = (l: TableLayout, k: number, place: BoardPlace = "board"): Vec => l[place][k < 3 ? 0 : Math.min(k, 4)];
/** With `out` cards on the board, letting go anywhere near the next place counts. */
export const boardTarget = (l: TableLayout, out = 0, place: BoardPlace = "board"): Target<Place> => ({ ...l[place][out < 3 ? 1 : Math.min(out, 4)], place, radius: 13 });
export const FRONT_RADIUS = 6;
export const potTarget = (l: TableLayout): Target<"pot"> => ({ ...l.pots[0], place: "pot", radius: 12 });
export const muckTarget = (l: TableLayout): Target<"muck"> => ({ ...l.muck, place: "muck", radius: 11 });
export const apartTarget = (l: TableLayout): Target<"apart"> => ({ ...l.apart, place: "apart", radius: 9 });
/** An uncalled bet is set beside the called part; next to the button, in front of it. */
export function extraSpot(l: TableLayout, seat: number): Vec {
  const [b, o] = [betSpot(l, seat), l.out[seat]];
  return seat === l.button ? { x: b.x - o.x * 4.4, z: b.z - o.z * 4.4 } : aside(l, seat, b, 4.4);
}
/** The middle of a seat's chips, behind the cards. */
export const stackSpot = (l: TableLayout, seat: number): Vec => before(l, seat, -off(l, seat, l.tall ? 9 : 8.2));

/** The dealer button, in the middle of its seat, right in front of the cards. */
export const buttonSpot = (l: TableLayout, seat: number): Vec => before(l, seat, CARD.h / 2 + BUTTON_R + 0.4);

/** The places printed on the cloth, so an empty table shows where they are. */
export const ZONE = { w: 11.5, h: 9.5 };
export const zones = (l: TableLayout): Vec[] => [l.pots[0], l.muck];

/** The seat the button is put down at, or null in the open. Between two seats it is taken to be the right one (`next`): neighbours are close together on a narrow table. */
export function buttonSeat(l: TableLayout, p: Vec, next: number): number | null {
  const near = l.seats.map((s, i) => Math.min(distance(p, buttonSpot(l, i)), distance(p, s)));
  if (near[next] < 5) return next;
  const seat = near.indexOf(Math.min(...near));
  return near[seat] <= 11 ? seat : null;
}

/** The seat a finger points at: its cards, its chips or its bet. */
export function seatAt(l: TableLayout, p: Vec): number | null {
  const off = l.seats.map((s, i) => Math.min(...[s, stackSpot(l, i), betSpot(l, i), ...(l.stud ? [-5, 5].map((d) => ({ x: s.x + d, z: s.z })) : [])].map((q) => distance(p, q))));
  const near = Math.min(...off);
  return near <= 7.5 ? off.indexOf(near) : null;
}

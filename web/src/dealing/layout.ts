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

/** A bet stands this far in front of the seat's cards. */
const REACH = 8.5;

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

/** Steps the ring of seats is measured in. */
const FINE = 1440;
/** With this many players or fewer nobody sits next to the dealer: there is room enough across from them. */
const FEW = 4;

/** The ring the cards of the seats lie on: `x` to either side, from `top` to `bottom`; next to the dealer it stops `open` off the middle. */
interface SeatRing {
  x: number;
  top: number;
  bottom: number;
  open: number;
}
/** `n` seats all round the table but for the dealer's side, equally far apart along the ring, and the way out from each. */
function around(n: number, r: SeatRing): { seats: Vec[]; out: Vec[] } {
  const [mid, half] = [(r.top + r.bottom) / 2, (r.bottom - r.top) / 2];
  // From the dealer round the left side, the far one and the right.
  const all = Array.from({ length: FINE + 1 }, (_, i) => rim(r.x, half, Math.PI / 2 + (i / FINE) * 2 * Math.PI));
  const ring = all.filter((p) => (n <= FEW ? p.z + mid <= SIDE_LOW : p.z < 0 || Math.abs(p.x) >= r.open));
  let length = 0;
  const way = ring.map((p, i) => (length += i === 0 ? 0 : distance(p, ring[i - 1])));
  const left = Array.from({ length: Math.ceil(n / 2) }, (_, i) => {
    if (2 * i === n - 1) return { x: 0, z: -half };
    const far = (length * i) / (n - 1);
    const k = Math.max(way.findIndex((w) => w >= far), 1);
    const u = (far - way[k - 1]) / (way[k] - way[k - 1]);
    return { x: ring[k - 1].x + (ring[k].x - ring[k - 1].x) * u, z: ring[k - 1].z + (ring[k].z - ring[k - 1].z) * u };
  });
  const at = [...left, ...left.slice(0, Math.floor(n / 2)).reverse().map((p) => ({ x: -p.x, z: p.z }))];
  const out = at.map((p) => {
    const [x, z] = [Math.sign(p.x) * Math.abs(p.x / r.x) ** (CORNER - 1) / r.x, Math.sign(p.z) * Math.abs(p.z / half) ** (CORNER - 1) / half];
    return { x: x / Math.hypot(x, z), z: z / Math.hypot(x, z) };
  });
  return { seats: at.map((p) => ({ x: p.x, z: p.z + mid })), out };
}
/** Seats at the sides of the table lie no lower than this, above the pots, unless they are next to the dealer. */
const SIDE_LOW = 2;

/** A long table on a wide screen; a deeper, narrower one on a phone held upright. `boards`: 0 without a board. */
export function tableLayout(players: number, tall: boolean, button = -1, boards = 1): TableLayout {
  const two = boards === 2;
  const rx = tall ? 45 : 84;
  const rz = tall ? 45 : 47;
  const { seats, out } = around(players, tall ? { x: 33.5, top: -30, bottom: 33, open: 28 } : { x: 59, top: -34, bottom: 32, open: 44 });
  // The narrow table has bets level with its middle: the board lies nearer the dealer there.
  const boardZ = two ? (tall ? -6 : -7.4) : -2;
  const line = (z: number): Vec[] => Array.from({ length: 5 }, (_, i) => ({ x: (i - 2) * BOARD_STEP, z }));
  const pots = tall ? [{ x: -14, z: 15.5 }, { x: -25, z: 15.5 }, { x: -35.5, z: 15.5 }] : [{ x: -18, z: 14 }, { x: -31, z: 14 }, { x: -43, z: 11 }];
  return {
    rx,
    rz,
    button,
    deck: { x: 0, z: 27 },
    pots,
    low: { x: pots[0].x + 11.5, z: pots[0].z },
    second: { x: pots[0].x + (tall ? 20.5 : 23), z: pots[0].z },
    reach: REACH,
    muck: { x: -pots[0].x, z: pots[0].z },
    apart: { x: -pots[1].x, z: pots[0].z },
    burn: { x: pots[0].x, z: pots[0].z + 5 },
    front: { x: 0, z: tall ? 14.5 : 13 },
    work: { x: 0, z: 22.5 },
    aside: tall ? { x: 25, z: 15.5 } : { x: 30, z: 27 },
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
/** A stud table: no board and no button. On the small one the rows of cards lie further in, with their chips at either end. */
export function studLayout(players: number, tall: boolean): TableLayout {
  const l = { ...tableLayout(players, tall, -1, 0), stud: true };
  if (!tall) return l;
  return { ...l, seats: l.seats.map((s) => ({ ...s, x: Math.sign(s.x) * Math.min(Math.abs(s.x), 24.5) })), out: l.out.map((o, i) => (Math.abs(l.seats[i].x) > 12 ? { x: Math.sign(o.x), z: 0 } : { x: 0, z: -1 })) };
}
/** How far from the middle of a hand its chips lie: `d` in front of or behind the cards, more at the ends of a stud row. */
const off = (l: TableLayout, seat: number, d: number) => (l.stud ? Math.abs(l.out[seat].x) * BESIDE + Math.abs(l.out[seat].z) * d : d);

const before = (l: TableLayout, seat: number, reach: number): Vec => ({ x: l.seats[seat].x - l.out[seat].x * reach, z: l.seats[seat].z - l.out[seat].z * reach });

/** `d` to the side of `p` as its seat sees it: both sides, the one nearer the middle of the board first. */
function sides(l: TableLayout, seat: number, p: Vec, d: number): Vec[] {
  const o = l.out[seat];
  return [d, -d].map((k) => ({ x: p.x - o.z * k, z: p.z + o.x * k })).sort((a, b) => distance(a, l.board[2]) - distance(b, l.board[2]));
}
const aside = (l: TableLayout, seat: number, p: Vec, d: number): Vec => sides(l, seat, p, d)[1];

/** The way from the cards of a seat to the middle of the board. */
function inward(l: TableLayout, seat: number): Vec {
  const [s, m] = [l.seats[seat], l.board[2]];
  const d = distance(s, m);
  return { x: (m.x - s.x) / d, z: (m.z - s.z) / d };
}
/** A row of stud cards is left over its long side, not past its end. Next to the dealer on the small table the pot and the muck lie there. */
const overRow = (l: TableLayout, seat: number, way: Vec) => l.reach / Math.abs(way.z) < BESIDE / Math.abs(way.x) && !(l.tall && l.seats[seat].z > 20);

/** Off the cards towards the middle of the table, as a player pushes chips in; beside the button where that lies. */
export function betSpot(l: TableLayout, seat: number): Vec {
  const [s, o, way] = [l.seats[seat], l.out[seat], inward(l, seat)];
  if (seat === l.button) return sides(l, seat, before(l, seat, l.reach), BUTTON_R + CHIP.r + 0.3)[0];
  if (l.stud && l.tall && s.z > 20) return before(l, seat, BESIDE);
  const d = l.stud ? (overRow(l, seat, way) ? l.reach / Math.abs(way.z) : BESIDE / Math.abs(way.x)) : l.reach / -(way.x * o.x + way.z * o.z);
  return { x: s.x + way.x * d, z: s.z + way.z * d };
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
  // The narrow table takes twenty-five in a row, off the hands beside the dealer; on the wide one they move closer, off the buttons in the corner.
  const row = l.tall ? 25 : n;
  const wide = (i: number) => i * 1.6 + Math.floor(i / 5) * 2.4;
  const x = (i: number) => wide(i) * Math.min(1, (l.tall ? 44 : 52) / wide(row));
  const first = Math.floor(k / row) * row;
  return { x: x(k - first) - x(Math.min(row, n - first) - 1) / 2, z: l.deck.z + (l.tall ? 2.5 : 1.5) + (first / row) * 5.8 };
}

export const seatTargets = (l: TableLayout): Target<Place>[] => l.seats.map((s, place) => ({ ...s, place, radius: 10 }));
export const burnTarget = (l: TableLayout): Target<Place> => ({ ...l.burn, place: "burn", radius: 8 });
/** Burn cards lie apart, so they can be counted. */
export const burnSpot = (l: TableLayout, k: number): Vec => ({ x: l.burn.x - k * 1.5, z: l.burn.z });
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
  // Along the row, off its cards.
  if (l.stud && overRow(l, seat, inward(l, seat))) return { x: b.x + (Math.sign(l.seats[seat].x) || 1) * 4.4, z: b.z };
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

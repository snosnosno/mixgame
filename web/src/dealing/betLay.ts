import { cardsOn } from "./boards";
import { cut as columns, CLUSTER } from "./columns";
import { chipsOf, groupOf, type Stack } from "./chipWork";
import type { DealState } from "./deal";
import { announced } from "./announce";
import { betPlace, handSpot, inMiddle, readSpot } from "./handSpots";
import { BUTTON_R, buttonSpot, CARD, CHIP, extraSpot, outness, stackSpot, type TableLayout } from "./layout";
import type { Vec } from "./pitch";

/** How the dealer has laid out a bet to read it. `cut`: into piles of one kind, at most five high. `far`: how far the chips are spread, 0 to 1. */
export interface Lay {
  cut: boolean;
  far: number;
}
export const STACKED: Lay = { cut: false, far: 0 };
/** One chip: its middle, and how far it leans on its neighbour (radians). */
export interface LaidChip extends Vec {
  y: number;
  lean: number;
}

/** From pile to pile, and the open cloth between two spread ones (cm). */
const PILE = 4.4;
/** Chips spread apart: this much of each stays in sight, less when there are many (cm). */
const EDGE = { most: 1.7, least: 0.7, all: 24 };
/** As high as the bank stacks a bet. */
const HIGH = 14;

const pilesOf = (stacks: readonly Stack[], cut: boolean): number[] => {
  const all = stacks.reduce((n, s) => n + s.count, 0);
  return cut ? stacks.flatMap(({ value, count }) => columns(Array.from({ length: count }), groupOf(value)).map((p) => p.length)) : [all];
};
const edgeOf = (stacks: readonly Stack[]) => Math.min(Math.max(EDGE.all / Math.max(stacks.reduce((n, s) => n + s.count, 0) - 1, 1), EDGE.least), EDGE.most);

/** From the middle of the first chip to that of the last. */
export function widthOf(stacks: readonly Stack[], { cut, far }: Lay): number {
  const piles = pilesOf(stacks, cut);
  return (piles.length - 1) * PILE + piles.reduce((n, p) => n + p - 1, 0) * edgeOf(stacks) * far;
}

/** Every chip of a bet around `at`, stack by stack as they are given, biggest first: those lie at the bottom, or on the left. */
export function layChips(stacks: readonly Stack[], lay: Lay, at: Vec): LaidChip[][] {
  const edge = edgeOf(stacks) * lay.far;
  const piles = pilesOf(stacks, lay.cut);
  const high = (h: number) => CHIP.h * (h + 0.5);
  const lean = edge > 1.2 * CHIP.h ? Math.asin(CHIP.h / edge) : 0;
  let x = at.x - widthOf(stacks, lay) / 2;
  const chips = piles.flatMap((n) => {
    const from = x;
    x += PILE + (n - 1) * edge;
    return Array.from({ length: n }, (_, h): LaidChip => {
      // At rest a tall bet stands in columns, as it was put down.
      if (!lay.cut && lay.far === 0) {
        const c = CLUSTER[Math.floor(h / HIGH) % CLUSTER.length];
        return { x: at.x + c.x, z: at.z + c.z, y: high(h % HIGH), lean: 0 };
      }
      // Far enough apart the bottom one lies flat and each of the others leans on the one before it.
      return lean ? { x: from + h * edge, z: at.z, y: (h && CHIP.r * Math.sin(lean)) + CHIP.h / 2, lean: h && -lean } : { x: from + h * edge, z: at.z, y: high(h), lean: 0 };
    });
  });
  let next = 0;
  return stacks.map(({ count }) => chips.slice(next, (next += count)));
}

/** Something on the cloth: half its size each way, and how much the chips keep off it. */
interface Thing extends Vec {
  w: number;
  h: number;
  weight: number;
}
function things(l: TableLayout, s: DealState, seat: number): Thing[] {
  const chips = (p: Vec, r = CHIP.r): Thing => ({ x: p.x, z: p.z, w: r, h: r, weight: 4 });
  const card = (p: Vec): Thing => ({ x: p.x, z: p.z, w: CARD.w / 2, h: CARD.h / 2, weight: 1 });
  const seats = s.stacks.flatMap((stack, i) => {
    const look = { cards: s.spec.holeCards, shown: inMiddle(s, i) ? readSpot(l, s, i) : null, folded: s.table.seats[i].folded };
    return [
      ...(i !== seat && s.front[i] > 0 ? [chips(betPlace(l, s, i))] : []),
      ...(i !== seat && s.back?.seat === i ? [chips(extraSpot(l, i))] : []),
      ...(stack > 0 ? [chips(stackSpot(l, i), 4.2)] : []),
      ...(s.hands[i].length > 0 && !look.folded ? s.hands[i].map((_, k) => card(handSpot(l, i, k, look))) : []),
    ];
  });
  return [
    ...seats,
    ...l.pots.flatMap((p, k) => ((s.pots[k] ?? 0) > 0 ? [chips(p, 5)] : [])),
    ...(["board", "board2"] as const).flatMap((b) => l[b].slice(0, cardsOn(s, b).length).map(card)),
    ...(l.stud ? [] : [chips(buttonSpot(l, s.button), BUTTON_R)]),
    card(l.deck),
    card(l.muck),
  ];
}

const over = (a: number, b: number, room: number) => Math.max(room - Math.abs(a - b), 0);

/** Where a line of chips `wide` across has the most open cloth, as near to the bet as can be. */
export function clearSpot(l: TableLayout, s: DealState, seat: number, wide: number): Vec {
  const home = betPlace(l, s, seat);
  const all = things(l, s, seat);
  const half = wide / 2 + CHIP.r;
  let best = { at: home, cost: Infinity };
  for (let dx = -30; dx <= 30; dx += 1)
    for (let dz = -12; dz <= 12; dz += 1) {
      const at = { x: home.x + dx, z: home.z + dz };
      if ([-half, half].some((e) => outness(l, { x: at.x + e, z: at.z }) > 0.92)) continue;
      const cost = all.reduce((n, t) => n + t.weight * over(at.x, t.x, half + t.w) * over(at.z, t.z, CHIP.r + t.h), 0) + Math.hypot(dx, dz) * 0.4;
      if (cost < best.cost) best = { at, cost };
    }
  return best.at;
}

/** The chips of the bet to be read out, and where they lie however they are laid. */
export function betLayer(l: TableLayout, s: DealState) {
  const { seat, to } = announced(s);
  const stacks = chipsOf(to, s.table.seats[seat].allIn);
  const home = betPlace(l, s, seat);
  const ends = [false, true].map((cut) => [0, 1].map((far) => (!cut && far === 0 ? home : clearSpot(l, s, seat, widthOf(stacks, { cut, far })))));
  const middle = ({ cut, far }: Lay): Vec => {
    const [a, b] = ends[Number(cut)];
    return { x: a.x + (b.x - a.x) * far, z: a.z + (b.z - a.z) * far };
  };
  return { seat, stacks, middle, chips: (lay: Lay) => layChips(stacks, lay, middle(lay)), width: (lay: Lay) => widthOf(stacks, lay) };
}

import { chipBreakdown } from "@/poker/core/chips";
import type { ChipStack } from "@/drills/payout/payout";
import { CLUSTER, cut } from "../columns";
import { CHIP, type TableLayout } from "../layout";
import type { Vec } from "../pitch";
import type { ChipsClose, PotCut } from "./spread";

/** One chip: its middle, on the ones under it. */
export interface ChipSpot extends Vec {
  y: number;
  value: number;
}
/** Chips that lie together. `place`: whose they are ("bet:3", "pot", "s0"). */
export interface ChipLot {
  place: string;
  chips: ChipSpot[];
  /** Chips that are new on the table come from here. */
  from?: Vec;
  dim?: boolean;
}
/** Where a finger can go on the cloth, or a line of text: `w` across, `d` deep and `h` high round (x, z). It is there also without chips. */
export interface Area extends Vec {
  w: number;
  d: number;
  h: number;
}
export interface Lots {
  lots: ChipLot[];
  areas: Record<string, Area>;
}

/** Bets stand in columns of this many. */
const BET_HIGH = 14;
/** Chips drawn on each other when a pot is cut; the numbers beside them say how much it is. */
const HIGH = 20;

const column = (at: Vec, value: number, n: number, below = 0): ChipSpot[] => Array.from({ length: n }, (_, i) => ({ x: at.x, z: at.z, y: CHIP.h * (below + i + 0.5), value }));
const each = (stacks: readonly ChipStack[]) => stacks.flatMap((s) => Array.from({ length: s.count }, () => s.denomination));

/** The fewest chips for an amount, close together, the biggest at the bottom. */
export function betLot(place: string, amount: number, at: Vec, from?: Vec): ChipLot {
  const columns = amount > 0 ? cut(each(chipBreakdown(amount)), BET_HIGH) : [];
  return {
    place,
    from,
    chips: columns.flatMap((values, c) => values.map((value, i) => ({ x: at.x + CLUSTER[c % CLUSTER.length].x, z: at.z + CLUSTER[c % CLUSTER.length].z, y: CHIP.h * (i + 0.5), value }))),
  };
}
/** Room of a bet: its first column. */
export const betArea = (at: Vec): Area => ({ ...at, w: CHIP.r * 2, d: CHIP.r * 2, h: 0 });

/** From one column to the next in a stack, and from one stack to the next. */
const TIGHT = 4.15;
const STACK = TIGHT + CHIP.r * 2;
/** Between the places of the pot's colours at most: enough for a finger. */
const APART = 9.5;
/** A colour's columns beyond the first stand behind it. */
const BEHIND = 4.1;
const POT_COLUMNS = 2;
/** Chips pushed to a seat lie this far in front of its name. */
const INWARD = 4;

/** One column for each colour, two by two. */
function stackLot(place: string, stacks: readonly ChipStack[], at: Vec): ChipLot {
  const [wide, deep] = [Math.min(stacks.length, 2), Math.ceil(stacks.length / 2)];
  return { place, chips: stacks.flatMap((s, k) => column({ x: at.x + ((k % 2) - (wide - 1) / 2) * TIGHT, z: at.z + (Math.floor(k / 2) - (deep - 1) / 2) * TIGHT }, s.denomination, Math.min(s.count, HIGH))) };
}

/** The pot in the middle, the stacks cut from it in rows nearer the dealer, and what was pushed at the seats. */
export function cutLots(l: TableLayout, { colours, pot, stacks, paid }: PotCut): Lots {
  const half = Math.abs(l.seats.reduce((a, s) => Math.max(a, Math.abs(s.x)), 0)) - 6;
  // Below the seats at the sides there is more room.
  const near = half + 4;
  const step = Math.min(APART, (half * 2) / colours.length);
  const potX = (k: number) => (k - (colours.length - 1) / 2) * step;
  const potZ = l.pots[0].z;
  const per = Math.max(Math.min(Math.floor((near * 2) / (STACK + 0.7)), 8), 1);
  const rows = Math.ceil(stacks.length / per);
  const stackAt = (i: number): Vec => {
    const row = Math.floor(i / per);
    const n = row === rows - 1 ? stacks.length - row * per : per;
    const gap = Math.min(STACK + 4, (near * 2) / Math.max(n, 1));
    return { x: (i - row * per - (n - 1) / 2) * gap, z: l.work.z + row * (STACK + 3) };
  };
  return {
    lots: [
      { place: "pot", chips: pot.flatMap((s) => Array.from({ length: Math.min(Math.ceil(s.count / HIGH), POT_COLUMNS) }, (_, c) => column({ x: potX(colours.indexOf(s.denomination)), z: potZ - c * BEHIND }, s.denomination, Math.min(HIGH, s.count - c * HIGH))).flat()) },
      ...stacks.map((s, i) => stackLot(`s${i}`, s, stackAt(i))),
      ...paid.map((p, seat) => stackLot(`paid:${seat}`, p, { x: l.seats[seat].x - l.out[seat].x * INWARD, z: l.seats[seat].z - l.out[seat].z * INWARD })),
    ],
    areas: Object.fromEntries([
      ...colours.map((d, k): [string, Area] => [`pot:${d}`, { x: potX(k), z: potZ, w: step - 0.4, d: STACK, h: CHIP.h * Math.min(pot.find((s) => s.denomination === d)?.count ?? 0, HIGH) }]),
      ...stacks.map((_, i): [string, Area] => [`s${i}`, { ...stackAt(i), w: STACK, d: STACK, h: CHIP.h * 3 }]),
      ...stacks.flatMap((s, i) => {
        const { chips } = stackLot("", s, stackAt(i));
        return s.map((c): [string, Area] => {
          const own = chips.filter((x) => x.value === c.denomination);
          return [`s${i}:${c.denomination}`, { x: own[0].x, z: own[0].z, w: TIGHT, d: TIGHT, h: own.length * CHIP.h }];
        });
      }),
    ]),
  };
}

/** From one chip to the next when each is to be read. */
const SIDE = 4.35;
const LINE = 8;
/** The most chips in one line: the view is the same for every question. */
const MOST = 6;
/** Wider than this (width / height), the new chips lie beside the others, not below them. */
const BESIDE = 1.5;

/** Chips put down one by one, seen from close by: what was taken back at the player's side, the new ones at the dealer's. */
export function closeLots({ prior, pulled, added }: ChipsClose, aspect: number): Lots {
  const wide = aspect > BESIDE;
  const half = wide ? (MOST * SIDE) / 2 + 1.5 : 0;
  const line = (place: string, values: readonly number[], x: number, z: number, dim = false): ChipLot => ({ place, dim, chips: values.map((value, k) => ({ x: x + (k - (values.length - 1) / 2) * SIDE, z, y: CHIP.h / 2, value })) });
  const lots = [line("prior", prior, -half, wide ? (pulled.length ? LINE / 2 : 0) : -1), line("pulled", pulled, -half, wide ? -LINE / 2 : -1 - LINE, true), { ...line("added", added, half, wide ? 0 : LINE - 1), from: { x: half, z: -LINE * 3 } }];
  const row = (z: number, x: number): Area => ({ x, z, w: MOST * SIDE, d: CHIP.r * 2, h: 0 });
  return { lots, areas: { prior: row(wide ? (pulled.length ? LINE / 2 : 0) : -1, -half), pulled: row(wide ? -LINE / 2 : -1 - LINE, -half), added: row(wide ? 0 : LINE - 1, half) } };
}

/** For each chip wanted, which of those on the table it is: one that lies there stays, others of its colour move over; null: a new one. */
export function sameChips(now: readonly { place: string; value: number }[], want: readonly { place: string; value: number }[]): (number | null)[] {
  const free = new Map<string, number[]>();
  const put = (key: string, i: number) => void (free.get(key)?.push(i) ?? free.set(key, [i]));
  now.forEach((c, i) => put(`${c.place}=${c.value}`, i));
  const stays = want.map((c) => free.get(`${c.place}=${c.value}`)?.shift() ?? null);
  const left = new Map<number, number[]>();
  // From the top of the stacks.
  for (const [key, own] of free) left.set(Number(key.split("=")[1]), [...(left.get(Number(key.split("=")[1])) ?? []), ...own.reverse()]);
  return stays.map((i, k) => i ?? left.get(want[k].value)?.shift() ?? null);
}

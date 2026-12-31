import { cardsOn, isBoard, lastBoard } from "./boards";
import { standing } from "./cut";
import { expectedAction, flashedAt, type DealAction, type DealState, type Place } from "./deal";
import { betPlace, inMiddle, readSpot } from "./handSpots";
import { betSpot, buttonSpot, extraSpot, laidSpot, looseSpot, type TableLayout } from "./layout";
import type { Vec } from "./pitch";
import { secondPile, type Side } from "./showdown";

/** Where the chips of a part of a pot lie. */
const pileOf = (s: DealState, l: TableLayout, pot: number, { half, board }: Side): Vec => (half === "low" ? l.low : board === 2 && secondPile(s) > 0 ? l.second : l.pots[pot]);

/** Where the right move, or move `a`, starts and ends on the table. `spot` is where the k-th card of a place lies. */
export function guide(s: DealState, l: TableLayout, spot: (place: Place, k: number) => Vec, a: DealAction | null = expectedAction(s)): { from: Vec; to: Vec } | null {
  const same = (p: Vec) => ({ from: p, to: p });
  switch (a?.type) {
    case undefined:
    case "read":
    case "flash":
    case "prep":
      return null;
    case "card":
      return { from: l.deck, to: typeof a.to === "number" && l.stud ? l.seats[a.to] : spot(a.to, isBoard(a.to) ? cardsOn(s, a.to).length : 0) };
    case "tap":
      return same(l.front);
    case "place":
      return { from: l.front, to: spot(lastBoard(s), cardsOn(s, lastBoard(s)).length - 1) };
    case "point":
    case "show":
      return same(l.seats[a.seat]);
    case "muck":
      return { from: inMiddle(s, a.seat) ? spot(a.seat, 0) : l.seats[a.seat], to: l.muck };
    case "tuck": {
      const seat = flashedAt(s);
      return { from: spot(seat, s.hands[seat].findIndex((c) => s.exposed.includes(c))), to: l.burn };
    }
    case "lay":
      return same(l.deck);
    case "give":
      return { from: laidSpot(l, 0), to: l.seats[a.seat] };
    case "apart":
      return { from: looseSpot(l, a.seat, 0), to: a.muck ? l.muck : l.apart };
    case "merge":
      return { from: l.apart, to: l.muck };
    case "scoop":
      return { from: a.from === "burns" ? l.burn : l.muck, to: l.deck };
    case "return":
      return { from: extraSpot(l, a.seat), to: l.seats[a.seat] };
    case "match":
      return same(betPlace(l, s, a.seat));
    case "collect":
      return { from: betPlace(l, s, a.seats[0] ?? 0), to: l.pots[s.step === "pots" ? s.pots.length - 1 : 0] };
    case "push": {
      const own = standing(s, l).find((p) => p.seat === a.seat);
      return { from: own ? { x: own.x, z: own.stacks[0].z } : pileOf(s, l, a.pot, a), to: inMiddle(s, a.seat) ? readSpot(l, s, a.seat) : l.seats[a.seat] };
    }
    case "award":
      return { from: betPlace(l, s, a.seats[0]), to: inMiddle(s, a.seat) ? readSpot(l, s, a.seat) : l.seats[a.seat] };
    case "count":
    case "announce":
    case "rule":
    case "early":
    case "potSize":
    case "change":
      return same(betSpot(l, a.seat));
    case "halve":
      return same(l.pots[a.pot]);
    case "split":
      return same(pileOf(s, l, a.pot, a));
    case "sweep":
      return same(l.deck);
    case "button":
      return same(buttonSpot(l, a.seat));
    default:
      return same(l[lastBoard(s)][0]);
  }
}

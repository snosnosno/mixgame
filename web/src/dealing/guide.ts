import { expectedAction, type DealAction, type DealState, type Place } from "./deal";
import { betPlace, readSpot } from "./handSpots";
import { betSpot, buttonSpot, extraSpot, type TableLayout } from "./layout";
import type { Vec } from "./pitch";

/** Where the right move, or move `a`, starts and ends on the table. `spot` is where the k-th card of a place lies. */
export function guide(s: DealState, l: TableLayout, spot: (place: Place, k: number) => Vec, a: DealAction | null = expectedAction(s)): { from: Vec; to: Vec } | null {
  const out = s.board.length;
  const same = (p: Vec) => ({ from: p, to: p });
  switch (a?.type) {
    case undefined:
    case "prep":
      return null;
    case "card":
      return { from: l.deck, to: spot(a.to, a.to === "board" ? out : 0) };
    case "tap":
      return same(l.front);
    case "place":
      return { from: l.front, to: spot("board", out - 1) };
    case "point":
    case "show":
      return same(l.seats[a.seat]);
    case "muck":
      return { from: l.seats[a.seat], to: l.muck };
    case "return":
      return { from: extraSpot(l, a.seat), to: l.seats[a.seat] };
    case "match":
      return same(betPlace(l, s, a.seat));
    case "collect":
      return { from: betPlace(l, s, a.seats[0] ?? 0), to: l.pots[s.step === "pots" ? s.pots.length - 1 : 0] };
    case "push":
      return { from: a.half === "low" ? l.low : l.pots[a.pot], to: s.shown[a.seat] ? readSpot(l, s, a.seat) : l.seats[a.seat] };
    case "award":
      return { from: betPlace(l, s, a.seats[0]), to: s.shown[a.seat] ? readSpot(l, s, a.seat) : l.seats[a.seat] };
    case "count":
    case "potSize":
    case "change":
      return same(betSpot(l, a.seat));
    case "halve":
      return same(l.pots[a.pot]);
    case "split":
      return same(a.half === "low" ? l.low : l.pots[a.pot]);
    case "sweep":
      return same(l.deck);
    case "button":
      return same(buttonSpot(l, a.seat));
    default:
      return same(l.board[0]);
  }
}

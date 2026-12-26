import { expectedAction, type DealState, type Place } from "./deal";
import { betSpot, extraSpot, type TableLayout } from "./layout";
import type { Vec } from "./pitch";

/** Where the right move starts and ends on the table. `spot` is where the k-th card of a place lies. */
export function guide(s: DealState, l: TableLayout, spot: (place: Place, k: number) => Vec): { from: Vec; to: Vec } | null {
  const a = expectedAction(s);
  const out = s.board.length;
  const same = (p: Vec) => ({ from: p, to: p });
  switch (a?.type) {
    case undefined:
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
    case "collect":
      return { from: betSpot(l, a.seats[0]), to: l.pots[0] };
    case "push":
      return { from: l.pots[a.pot], to: l.seats[a.seat] };
    default:
      return same(l.board[0]);
  }
}

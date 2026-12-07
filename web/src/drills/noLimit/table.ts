import { act, startTable } from "@/poker/betting/noLimit";
import type { NLQuestion, NLStep } from "./noLimit";

/**
 * What the table looks like after the first `shown` actions of an NL question:
 * chips in front of each seat, folds, all-ins, each seat's actions so far, and whose turn it is.
 * Pure, so the table view and the replay share one source of truth with the engine.
 */
export interface TableSeat {
  position: string;
  /** Chips in front of the seat on this street (blinds included). */
  bet: number;
  folded: boolean;
  allIn: boolean;
  /** This seat's actions so far, with their place in the betting order (1-based). */
  actions: (NLStep & { order: number })[];
}

export interface TableView {
  seats: TableSeat[];
  /** Seat that acts next: the next action in the replay, or the question's target at the end. */
  toAct: number;
  /** Seat with the dealer button. */
  button: number;
  /** Chips in front of all seats together. */
  total: number;
}

/**
 * Position names in seat order. Seat 0 is the small blind, seat 1 the big blind, the last seat the
 * button (heads-up the small blind has the button). From the button back: CO, HJ, LJ; from UTG on: UTG, UTG+1, UTG+2.
 */
export function seatPositions(players: number): string[] {
  if (players === 2) return ["BTN/SB", "BB"];
  const names: string[] = Array.from({ length: players }, (_, i) => (i === 0 ? "SB" : i === 1 ? "BB" : i === 2 ? "UTG" : ""));
  names[players - 1] = "BTN";
  const fromButton = ["CO", "HJ", "LJ"];
  for (let k = 0; k < fromButton.length; k++) {
    const i = players - 2 - k;
    if (i >= 3 && !names[i]) names[i] = fromButton[k];
  }
  for (let i = 3; i < players; i++) if (!names[i]) names[i] = `UTG+${i - 2}`;
  return names;
}

/** Any betting scenario: who sits, the blinds, the street and the actions in order. */
export type BettingScene = Pick<NLQuestion, "players" | "blinds" | "street" | "actions" | "target"> & {
  /** Seats that folded on an earlier street of the same hand (shown folded from the start). */
  out?: readonly number[];
};

export function tableView(q: BettingScene, shown = q.actions.length): TableView {
  const n = Math.max(0, Math.min(shown, q.actions.length));
  const positions = seatPositions(q.players);
  let table = startTable(q.players, q.blinds, q.street);
  for (const seat of q.out ?? []) table.seats[seat].folded = true;
  const seats: TableSeat[] = positions.map((position) => ({ position, bet: 0, folded: false, allIn: false, actions: [] }));
  q.actions.slice(0, n).forEach((s, i) => {
    table = act(table, s);
    seats[s.seat].actions.push({ ...s, order: i + 1 });
  });
  table.seats.forEach((s, i) => Object.assign(seats[i], { bet: s.committed, folded: s.folded, allIn: s.allIn }));
  return {
    seats,
    toAct: n < q.actions.length ? q.actions[n].seat : q.target,
    button: q.players === 2 ? 0 : q.players - 1,
    total: seats.reduce((a, s) => a + s.bet, 0),
  };
}

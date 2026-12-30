import type { VariantSpec } from "@/poker/variants/spec";
import type { DealState } from "./deal";
import { drawDone, isDraw } from "./draw";
import { isStud, studDone } from "./stud";

/** The top board, or the only one, and the bottom board. */
export type BoardNo = 1 | 2;
export type BoardPlace = "board" | "board2";

/** Which board each card goes to on the flop, the turn and the river. One card is burned before each street. */
const ONE: readonly (readonly BoardNo[])[] = [[1, 1, 1], [1], [1]];
/** Double board: top, then bottom, after one burn (confirmed by the user 2026-12-30, plan/2026-12-28-dealing-more-games-design.md §4.1). Change the order only here. */
const TWO: readonly (readonly BoardNo[])[] = [[1, 1, 1, 2, 2, 2], [1, 2], [1, 2]];

const STEPS = ["flop", "turn", "river"] as const;

const streets = (spec: VariantSpec) => (spec.boards === 2 ? TWO : ONE);
/** Every board card of a hand and the burns before them. */
export const cardsForBoards = (spec: VariantSpec) => streets(spec).flat().length + streets(spec).length;

export const placeOf = (board: BoardNo): BoardPlace => (board === 2 ? "board2" : "board");
export const isBoard = (place: unknown): place is BoardPlace => place === "board" || place === "board2";

type Out = Pick<DealState, "spec" | "board" | "board2">;
const out = (s: Out) => s.board.length + s.board2.length;

/** Where the next card for the middle goes, or null when all are out. */
export function nextBoard(s: Out): BoardPlace | null {
  const next = streets(s.spec).flat()[out(s)];
  return next ? placeOf(next) : null;
}
/** Where the last card for the middle went: the flop being turned, or the card to be slid into line. */
export const lastBoard = (s: Out): BoardPlace => placeOf(streets(s.spec).flat()[out(s) - 1] ?? 1);
export const cardsOn = (s: Out, place: BoardPlace) => (place === "board2" ? s.board2 : s.board);

/** The street the next card for the middle belongs to. */
export function streetStep(s: Out): (typeof STEPS)[number] {
  let left = out(s);
  const k = streets(s.spec).findIndex((street) => (left -= street.length) < 0);
  return STEPS[k];
}
/** Every card of the street is out, on both boards. */
export function streetDone(s: Out): boolean {
  let left = out(s);
  return streets(s.spec).some((street) => (left -= street.length) === 0);
}
/** No more cards to come: the boards are full, in stud everybody still in has seven, in a draw game the last draw is over. */
export const cardsOut = (s: DealState) => (isStud(s.spec) ? studDone(s) : isDraw(s.spec) ? drawDone(s) : nextBoard(s) === null);

/** The five cards that will make a board, in order. */
export function boardCards(start: DealState, place: BoardPlace = "board"): string[] {
  if (start.spec.family !== "board") return [];
  let at = start.players * start.spec.holeCards;
  return streets(start.spec).flatMap((street) => {
    at += 1;
    const from = at;
    at += street.length;
    return street.flatMap((board, i) => (placeOf(board) === place ? [start.stub[from + i]] : []));
  });
}

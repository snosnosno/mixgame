import { limitBetSize, type Stakes } from "@/poker/betting/fixedLimit";
import { actLimit, isLimit, limitRound, type LimitTable } from "@/poker/betting/limitRound";
import { act, type NLAction, type NLTable } from "@/poker/betting/noLimit";
import { firstToAct, studDirection } from "@/poker/stud";
import type { VariantSpec } from "@/poker/variants/spec";
import { live, nextToAct } from "./betting";
import type { DealState } from "./deal";

/**
 * What is different at a stud table (plan/2026-12-29-dealing-stud-design.md): antes instead of blinds, no board and no button,
 * cards face down and face up, and the cards showing decide who acts first. Seat 0 is at the dealer's left.
 */
export interface LimitStakes extends Stakes {
  ante: number;
  bringIn: number;
  /** Draw games: the small blind. The big one is a small bet. */
  sb: number;
}

/** Levels 1 to 12 of a real tournament (ARIA Poker Classic, $800 H.O.R.S.E.), the repeated ones once. Stud takes the ante and the bring-in, draw games the blinds. */
export const STRUCTURES: readonly LimitStakes[] = (
  [
    [100, 100, 200, 400],
    [100, 200, 300, 500],
    [200, 200, 300, 600],
    [200, 200, 400, 800],
    [200, 300, 500, 1000],
    [300, 300, 600, 1200],
    [500, 500, 1000, 1500],
    [500, 500, 1000, 2000],
    [500, 1000, 1500, 2500],
    [1000, 1000, 1500, 3000],
  ] as const
).map(([ante, bringIn, sb, small]) => ({ ante, bringIn, sb, small, big: small * 2 }));

export const isStud = (spec: VariantSpec) => spec.family === "stud";

/** Down, down and up before the first betting. */
const FIRST = 3;
const ALL = 7;
const ROUNDS = 5;
/** Betting rounds before this one: a card is burned before every street but 3rd. */
export const studRound = (s: Pick<DealState, "burns">) => s.burns.length;
/** Cards a player still in has on this street. */
const due = (s: Pick<DealState, "burns">) => FIRST + studRound(s);
/** Every player still in has all their cards. */
export const studDone = (s: Pick<DealState, "hands" | "table">) => live(s.table).every((i) => s.hands[i].length === ALL);
/** Dealt face up: the 3rd to the 6th card. */
export const isUp = (k: number) => k >= FIRST - 1 && k < ALL - 1;
/** The cards of a hand everybody can see before it is shown. */
export const upCards = (hand: readonly string[]) => hand.filter((_, k) => isUp(k));

/** Whether card `k` of a seat lies face up now. Hands shown before all cards are out stay open, but the 7th card is still turned. */
export function faceUp(s: DealState, seat: number, k: number): boolean {
  if (s.killed.includes(seat)) return false;
  if (s.shown[seat] || s.exposed.includes(s.hands[seat][k])) return true;
  if (!isStud(s.spec) || s.table.seats[seat].folded) return false;
  return isUp(k) || (s.laidOpen && k < ALL - 1);
}

/** The next seat to get a card on this street, going round from the dealer's left past the folded hands; null when all have theirs. */
export function nextStudSeat(s: DealState): number | null {
  if (s.burns.length === 0) {
    const dealt = s.hands.reduce((n, h) => n + h.length, 0);
    return dealt < s.players * FIRST ? dealt % s.players : null;
  }
  return live(s.table).find((i) => s.hands[i].length < due(s)) ?? null;
}

export const directionOf = (spec: VariantSpec) => studDirection(spec.low !== null, spec.high !== null);
/** The up cards of every seat, null for a folded one. */
export const showing = (s: Pick<DealState, "hands" | "table">) => s.hands.map((h, i) => (s.table.seats[i].folded ? null : upCards(h)));

/** Bets start again. Who brings it in, or opens; all in already, the next player who can still bet. */
export function openStud(s: DealState): { table: LimitTable; turn: number | null } {
  const table: LimitTable = { round: limitRound(limitBetSize(studRound(s), s.stakes!, ROUNDS)), seats: s.table.seats.map((t) => ({ ...t, committed: 0, actedAt: null })) };
  const { seat } = firstToAct(showing(s), directionOf(s.spec));
  return { table, turn: nextToAct(table, seat - 1 + s.players) };
}

/** The table of the hand's game plays the move. */
export const playAt = (t: NLTable, a: NLAction): NLTable => (isLimit(t) ? actLimit(t, a) : act(t, a));

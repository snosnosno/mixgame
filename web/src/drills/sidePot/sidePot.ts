import type { Rng } from "@/poker/core/rng";
import { buildPots, type SidePotResult } from "@/poker/betting/sidePots";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Side-pot drill (06-house-rules §1): the betting is over and every player's chips for the hand are
 * in front of them: some all in at different levels, some folded (dead money), one or more covering.
 * The dealer builds the pots: the amount of each pot and who can win it. Cards play no part, so every
 * game family uses the same scenes (seats are numbered, no button).
 *
 * Scoring (partial): one point per correct pot (amount and eligible players both right). Pots are
 * matched regardless of the order they were entered in. Each pot entered beyond the right number
 * takes a point back, never below 0. The uncalled excess is not a pot: putting it in one makes that
 * pot's amount wrong.
 */
export type SPRole = "allIn" | "bet" | "call" | "fold";

export interface SPSeat {
  /** Chips put in this hand. */
  amount: number;
  role: SPRole;
}

export interface SidePotQuestion {
  variant: string;
  players: number;
  seats: SPSeat[];
  result: SidePotResult;
}

export interface SPRow {
  /** Digits as typed ("" = not entered). */
  amount: string;
  eligible: number[];
}

export interface SidePotAnswer {
  rows: SPRow[];
  submitted: boolean;
}

export const SP_MIN_PLAYERS = 3;
export const SP_MAX_PLAYERS = 6;
/** Chips are counted in units of this (one T100 chip). */
export const SP_UNIT = 100;
/** Share of scenes where one covering player bet more than anyone could call. */
export const UNCALLED_SHARE = 0.35;

export const sidePotDrill: DrillDefinition<SidePotQuestion> = {
  id: "sidePot",
  supports: (spec) => spec.drills.includes("sidePot"),
  playerRange: (spec) => [SP_MIN_PLAYERS, Math.min(SP_MAX_PLAYERS, spec.maxPlayers)],
  generate: (spec, rng, opts) => generateSidePot(spec.id, rng, opts),
};

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

function shuffled<T>(rng: Rng, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** k distinct chip counts in [lo, hi], ascending. */
function distinct(rng: Rng, k: number, lo: number, hi: number): number[] {
  const set = new Set<number>();
  while (set.size < k) set.add(int(rng, lo, hi));
  return [...set].sort((a, b) => a - b);
}

export function generateSidePot(variant: string, rng: Rng, { players }: Pick<DrillOptions, "players">): SidePotQuestion {
  const n = Math.max(SP_MIN_PLAYERS, players);
  // At least one covering player; all-ins 1–4 (more when the table is bigger), folds 0–2.
  const allIns = Math.min(n - 1, 4, int(rng, 1, n >= 5 ? 4 : n - 1));
  const folds = Math.min(n - 1 - allIns, int(rng, 0, 2));
  const covers = n - allIns - folds;
  const levels = distinct(rng, allIns, 2, 40);
  const top = levels[levels.length - 1];

  const roles: SPSeat[] = levels.map((u) => ({ amount: u * SP_UNIT, role: "allIn" as const }));
  const uncalled = covers === 1 ? rng() < UNCALLED_SHARE * 2 : rng() < UNCALLED_SHARE / 2;
  // What the covering players matched: the biggest all-in, or more when two or more cover.
  const matched = covers >= 2 ? top + int(rng, 0, 20) : top;
  for (let c = 0; c < covers; c++) {
    const first = c === 0;
    // The first covering player bet; an uncalled bet goes past what anybody else has in.
    const amount = first && uncalled ? matched + int(rng, 3, 30) : matched;
    roles.push({ amount: amount * SP_UNIT, role: first ? "bet" : "call" });
  }
  for (let f = 0; f < folds; f++) roles.push({ amount: int(rng, 1, matched - 1 || 1) * SP_UNIT, role: "fold" });

  const seats = shuffled(rng, roles);
  return { variant, players: n, seats, result: buildPots(seats.map((s) => ({ amount: s.amount, folded: s.role === "fold" }))) };
}

export const startSidePot = (): SidePotAnswer => ({ rows: [{ amount: "", eligible: [] }], submitted: false });

const sameSet = (a: readonly number[], b: readonly number[]) => a.length === b.length && [...a].sort((x, y) => x - y).every((x, i) => x === [...b].sort((p, q) => p - q)[i]);

/** For each entered row, the index of the pot it got right (each pot counts once), or null. */
export function matchRows(q: SidePotQuestion, a: SidePotAnswer): (number | null)[] {
  const used = new Set<number>();
  return a.rows.map((row) => {
    const amount = Number(row.amount);
    const k = q.result.pots.findIndex((p, i) => !used.has(i) && row.amount !== "" && p.amount === amount && sameSet(p.eligible, row.eligible));
    if (k < 0) return null;
    used.add(k);
    return k;
  });
}

/**
 * Which seats still have chips for pot `k`, going by the pots entered before it: a pot reaches up to
 * its shortest eligible stack, and a seat with no more than that in front of it has nothing left.
 */
export function seatsWithChips(q: Pick<SidePotQuestion, "seats">, rows: readonly SPRow[], k: number): boolean[] {
  const level = Math.max(0, ...rows.slice(0, k).flatMap((r) => (r.eligible.length ? [Math.min(...r.eligible.map((s) => q.seats[s].amount))] : [])));
  return q.seats.map((s) => s.amount > level);
}

/** Rows that are not blank (a blank row the player added and left is ignored). */
export const filledRows = (a: SidePotAnswer) => a.rows.filter((r) => r.amount !== "" || r.eligible.length > 0);

export function sidePotPoints(q: SidePotQuestion, a: SidePotAnswer): number {
  const answer = { ...a, rows: filledRows(a) };
  const right = matchRows(q, answer).filter((k) => k !== null).length;
  const extra = Math.max(0, answer.rows.length - q.result.pots.length);
  return Math.max(0, right - extra);
}

export const sidePotPossible = (q: SidePotQuestion) => q.result.pots.length;

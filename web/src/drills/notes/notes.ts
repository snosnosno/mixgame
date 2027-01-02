import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES, decodeShortDeck, resolveHouseRules } from "@/poker/rules/houseRules";
import { VARIANTS, getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor } from "../registry";

/**
 * Missed-question notebook: every question answered wrong (practice, today's mix, mock exam) is kept
 * by what deals it (variant, drill, rng seed, players, house rule, blind), so the very same question
 * can be dealt again. A right answer puts it off for a few days (NOTE_GAPS), and one right answer more
 * than there are gaps takes it out: once right is often luck or memory of the answer just read.
 */
export interface NoteEntry {
  variant: string;
  drill: DrillId;
  /** The question's own rng seed, e.g. "k3x9…:4" (already including the question number). */
  seed: string;
  players: number;
  /** Short-deck ranking when not the default ("00" …). */
  sd?: string;
  /** Big blind of a picked blind level. */
  bb?: number;
  /** Last missed (ISO). */
  at: string;
  misses: number;
  /** Right answers in a row since the last miss (absent: none). */
  step?: number;
  /** The day it comes back, "2027-01-03" on the player's calendar (absent: now). */
  due?: string;
}

export type NoteQuestion = Omit<NoteEntry, "at" | "misses" | "step" | "due">;

/** Days until a question comes back after the first right answer, the second … */
export const NOTE_GAPS = [1, 3] as const;
export const NOTE_MAX = 100;
export const NOTE_SESSION = 10;

export const noteKey = (e: NoteQuestion) => [e.variant, e.drill, e.seed, e.players, e.sd ?? "", e.bb ?? ""].join("|");

/** At most NOTE_MAX: the ones answered right most often go first, then the oldest. */
export function capNotes(notes: readonly NoteEntry[]): NoteEntry[] {
  const out = [...notes];
  while (out.length > NOTE_MAX) {
    const top = Math.max(...out.map((n) => n.step ?? 0));
    out.splice(out.findIndex((n) => (n.step ?? 0) === top), 1);
  }
  return out;
}

/** Adds a miss: a known question counts one more miss, moves to the back and starts over. */
export function addMiss(notes: readonly NoteEntry[], q: NoteQuestion, now: Date): NoteEntry[] {
  const key = noteKey(q);
  const old = notes.find((n) => noteKey(n) === key);
  const entry: NoteEntry = { ...clean(q), at: now.toISOString(), misses: (old?.misses ?? 0) + 1 };
  return capNotes([...notes.filter((n) => noteKey(n) !== key), entry]);
}

/** `days` after a calendar day, both "2027-01-03". */
function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const isDue = (n: NoteEntry, today: string) => n.due === undefined || n.due <= today;

/**
 * A right answer: the question rests, or leaves after the last gap. One answered ahead of its day
 * changes nothing, so the days between are really days.
 */
export function solveNote(notes: readonly NoteEntry[], q: NoteQuestion, today: string): NoteEntry[] {
  const key = noteKey(q);
  return notes.flatMap((n) => {
    if (noteKey(n) !== key || !isDue(n, today)) return [n];
    const step = n.step ?? 0;
    return step >= NOTE_GAPS.length ? [] : [{ ...n, step: step + 1, due: addDays(today, NOTE_GAPS[step]) }];
  });
}

export const dueNotes = (notes: readonly NoteEntry[], today: string) => notes.filter((n) => isDue(n, today));

/** A review round: the oldest misses due today, or with none due the ones whose day comes first. */
export function noteSession(notes: readonly NoteEntry[], today: string, size = NOTE_SESSION): NoteEntry[] {
  const due = dueNotes(notes, today);
  return (due.length > 0 ? due : [...notes].sort((a, b) => a.due!.localeCompare(b.due!))).slice(0, size);
}

/** The day the next resting question comes back, or null. */
export const nextDue = (notes: readonly NoteEntry[], today: string): string | null =>
  notes.reduce<string | null>((first, n) => (isDue(n, today) || (first !== null && first <= n.due!) ? first : n.due!), null);

function clean(q: NoteQuestion): NoteQuestion {
  return { variant: q.variant, drill: q.drill, seed: q.seed, players: q.players, ...(q.sd ? { sd: q.sd } : {}), ...(q.bb !== undefined ? { bb: q.bb } : {}) };
}

const known = new Set(VARIANTS.map((v) => v.id));

/** Whether an entry can still be dealt (a later version may have dropped a game, drill or player count). */
export function isPlayableNote(e: NoteQuestion): boolean {
  if (!known.has(e.variant)) return false;
  const spec = getVariant(e.variant);
  const def = drillFor(spec, e.drill);
  if (!def) return false;
  const [min, max] = def.playerRange(spec);
  if (!Number.isInteger(e.players) || e.players < min || e.players > max) return false;
  if (e.sd !== undefined && !decodeShortDeck(e.sd)) return false;
  if (e.bb !== undefined && !def.blindLevels?.some((b) => b.big === e.bb)) return false;
  return typeof e.seed === "string" && e.seed.length > 0 && e.seed.length <= 80;
}

/** Saved notes, keeping only well-formed, playable entries. */
export function sanitizeNotes(raw: unknown): NoteEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: NoteEntry[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const e = r as Record<string, unknown>;
    const q = { variant: e.variant, drill: e.drill, seed: e.seed, players: e.players, sd: e.sd, bb: e.bb } as NoteQuestion;
    if (typeof q.variant !== "string" || typeof q.drill !== "string" || typeof q.players !== "number") continue;
    if ((q.sd !== undefined && typeof q.sd !== "string") || (q.bb !== undefined && typeof q.bb !== "number")) continue;
    if (!isPlayableNote(q)) continue;
    const at = typeof e.at === "string" && !Number.isNaN(Date.parse(e.at)) ? e.at : new Date(0).toISOString();
    const misses = Number.isInteger(e.misses) && (e.misses as number) > 0 ? (e.misses as number) : 1;
    const step = Number.isInteger(e.step) && (e.step as number) > 0 && (e.step as number) <= NOTE_GAPS.length ? (e.step as number) : 0;
    const due = step > 0 && typeof e.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.due) && !Number.isNaN(Date.parse(e.due)) ? e.due : null;
    out.push({ ...clean(q), at, misses, ...(due && { step, due }) });
  }
  return capNotes(out);
}

/** Deals the noted question again, exactly as it was first dealt. */
export function dealNote(e: NoteQuestion): unknown {
  const spec = getVariant(e.variant);
  const def = drillFor(spec, e.drill)!;
  const rules = e.sd ? resolveHouseRules({ shortDeck: decodeShortDeck(e.sd) }) : APT_HOUSE_RULES;
  return def.generate(spec, createRng(e.seed), { players: e.players, rules, bigBlind: e.bb });
}

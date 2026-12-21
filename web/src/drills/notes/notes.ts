import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES, decodeShortDeck, resolveHouseRules } from "@/poker/rules/houseRules";
import { VARIANTS, getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor } from "../registry";

/**
 * Missed-question notebook: every question answered wrong (practice, today's mix, mock exam) is kept
 * by what deals it (variant, drill, rng seed, players, house rule, blind), so the very same question
 * can be dealt again. Answering it right takes it out.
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
}

export type NoteQuestion = Omit<NoteEntry, "at" | "misses">;

export const NOTE_MAX = 60;
export const NOTE_SESSION = 10;

export const noteKey = (e: NoteQuestion) => [e.variant, e.drill, e.seed, e.players, e.sd ?? "", e.bb ?? ""].join("|");

/** Adds a miss: a known question counts one more miss and moves to the back; the oldest go past NOTE_MAX. */
export function addMiss(notes: readonly NoteEntry[], q: NoteQuestion, now: Date): NoteEntry[] {
  const key = noteKey(q);
  const old = notes.find((n) => noteKey(n) === key);
  const entry: NoteEntry = { ...clean(q), at: now.toISOString(), misses: (old?.misses ?? 0) + 1 };
  return [...notes.filter((n) => noteKey(n) !== key), entry].slice(-NOTE_MAX);
}

export const resolveNote = (notes: readonly NoteEntry[], q: NoteQuestion): NoteEntry[] => notes.filter((n) => noteKey(n) !== noteKey(q));

/** A review round: the oldest misses first. */
export const noteSession = (notes: readonly NoteEntry[], size = NOTE_SESSION): NoteEntry[] => notes.slice(0, size);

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
    out.push({ ...clean(q), at, misses });
  }
  return out.slice(-NOTE_MAX);
}

/** Deals the noted question again, exactly as it was first dealt. */
export function dealNote(e: NoteQuestion): unknown {
  const spec = getVariant(e.variant);
  const def = drillFor(spec, e.drill)!;
  const rules = e.sd ? resolveHouseRules({ shortDeck: decodeShortDeck(e.sd) }) : APT_HOUSE_RULES;
  return def.generate(spec, createRng(e.seed), { players: e.players, rules, bigBlind: e.bb });
}

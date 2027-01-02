import type { DrillId, VariantSpec } from "@/poker/variants/spec";
import { recentTag, recordKey, type DrillRecord, type TaggedAnswer } from "@/stores/records";

/**
 * Records screen (S12) and weakness analysis: pure aggregation of the saved drill records
 * (stores/records.ts), so the screen only renders what these return.
 */

export const accuracyOf = (r: Pick<DrillRecord, "correct" | "total"> | undefined): number | null => (r && r.total > 0 ? r.correct / r.total : null);

/** The latest plays added up (stores/records.ts LATELY). */
export function lately(r: Pick<DrillRecord, "lately"> | undefined): { plays: number; correct: number; total: number } {
  const plays = r?.lately ?? [];
  return { plays: plays.length, correct: plays.reduce((s, [c]) => s + c, 0), total: plays.reduce((s, [, n]) => s + n, 0) };
}

/** Best score over every player count (0 if none). */
export const bestOf = (r: DrillRecord | undefined) => (r ? Math.max(0, ...Object.values(r.best)) : 0);

export function splitKey(key: string): { variant: string; drill: string } {
  const i = key.indexOf("/");
  return { variant: key.slice(0, i), drill: key.slice(i + 1) };
}

export interface StatCell {
  variant: string;
  drill: DrillId;
  accuracy: number | null;
  best: number;
  plays: number;
  lastPlayed: string | null;
}

/** One drill to the player, asked by the betting structure of the game: each game has one of them. */
const BET_DRILLS: readonly DrillId[] = ["noLimit", "potLimit", "fixedLimit"];
/** The bet drills share a column and go by the first one's name: the pot-limit one says POT! where it stands alone. */
export const columnOf = (drill: DrillId): DrillId => (BET_DRILLS.includes(drill) ? BET_DRILLS[0] : drill);

export interface StatGrid {
  /** Columns: every drill playable in at least one of the games (the bet amounts are one), in the games' own order. */
  drills: DrillId[];
  /** One row per game; a cell is null where the game has no such drill. */
  rows: { variant: string; cells: (StatCell | null)[] }[];
}

/** Game × drill grid of accuracy, best score, plays and the last play. */
export function statsGrid(records: Record<string, DrillRecord>, variants: readonly VariantSpec[], drillsOf: (spec: VariantSpec) => DrillId[]): StatGrid {
  const drills: DrillId[] = [];
  for (const spec of variants) for (const d of drillsOf(spec).map(columnOf)) if (!drills.includes(d)) drills.push(d);
  const rows = variants
    .filter((spec) => drillsOf(spec).length > 0)
    .map((spec) => {
      const own = drillsOf(spec);
      return {
        variant: spec.id,
        cells: drills.map((column): StatCell | null => {
          const drill = own.find((d) => columnOf(d) === column);
          if (!drill) return null;
          const r = records[recordKey(spec.id, drill)];
          return { variant: spec.id, drill, accuracy: accuracyOf(r), best: bestOf(r), plays: r?.plays ?? 0, lastPlayed: r?.lastPlayed ?? null };
        }),
      };
    });
  return { drills, rows };
}

/**
 * Records of drills that still have a page. A removed drill keeps its record (its points count toward
 * the dealer rank) but must not be linked to.
 */
export function playableRecords(records: Record<string, DrillRecord>, variants: readonly VariantSpec[], drillsOf: (spec: VariantSpec) => DrillId[]): Record<string, DrillRecord> {
  const keys = new Set(variants.flatMap((spec) => drillsOf(spec).map((d) => recordKey(spec.id, d))));
  return Object.fromEntries(Object.entries(records).filter(([key]) => keys.has(key)));
}

export interface StatSummary {
  plays: number;
  correct: number;
  total: number;
  accuracy: number | null;
  lastPlayed: string | null;
}

export function summary(records: Record<string, DrillRecord>): StatSummary {
  const all = Object.values(records);
  const correct = all.reduce((s, r) => s + r.correct, 0);
  const total = all.reduce((s, r) => s + r.total, 0);
  const last = all.map((r) => r.lastPlayed).filter((x): x is string => !!x).sort().at(-1) ?? null;
  return { plays: all.reduce((s, r) => s + r.plays, 0), correct, total, accuracy: total > 0 ? correct / total : null, lastPlayed: last };
}

/** Questions a drill needs before it can count as a weak spot. */
export const MIN_ATTEMPTS = 10;

export interface WeakDrill {
  variant: string;
  drill: string;
  accuracy: number;
  total: number;
  /** By the latest plays, not by every play so far. */
  recent?: true;
}

/** Lowest-accuracy drills with enough questions answered lately, or ever where the latest plays are too few (perfect drills are never weak). */
export function weakDrills(records: Record<string, DrillRecord>, { minTotal = MIN_ATTEMPTS, limit = 3 } = {}): WeakDrill[] {
  return Object.entries(records)
    .map(([key, r]) => {
      const late = lately(r);
      const recent = late.total >= minTotal;
      const { correct, total } = recent ? late : r;
      return { ...splitKey(key), accuracy: total > 0 ? correct / total : 1, total, ...(recent && { recent: true as const }) };
    })
    .filter((w) => w.total >= minTotal && w.accuracy < 1)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total || `${a.variant}/${a.drill}`.localeCompare(`${b.variant}/${b.drill}`))
    .slice(0, limit);
}

export interface WeakTag {
  /** The game it was missed in most: there it is practised. */
  variant: string;
  drill: string;
  tag: string;
  seen: number;
  wrong: number;
  rate: number;
}

/** Question types missed most often lately (recentTag), added up over every game of the drill. */
export function weakTags(records: Record<string, DrillRecord>, { minSeen = 5, limit = 5 } = {}): WeakTag[] {
  const sum = new Map<string, WeakTag>();
  const most = new Map<string, number>();
  for (const [key, r] of Object.entries(records)) {
    const { variant, drill } = splitKey(key);
    for (const [tag, count] of Object.entries(r.tags ?? {})) {
      const c = recentTag(count);
      const k = `${drill}/${tag}`;
      const prev = sum.get(k) ?? { variant, drill, tag, seen: 0, wrong: 0, rate: 0 };
      const here = c.wrong > (most.get(k) ?? 0);
      if (here) most.set(k, c.wrong);
      sum.set(k, { ...prev, variant: here ? variant : prev.variant, seen: prev.seen + c.seen, wrong: prev.wrong + c.wrong });
    }
  }
  return [...sum.values()]
    .filter((x) => x.seen >= minSeen && x.wrong > 0)
    .map((x) => ({ ...x, rate: x.wrong / x.seen }))
    .sort((a, b) => b.rate - a.rate || b.wrong - a.wrong || `${a.drill}/${a.tag}`.localeCompare(`${b.drill}/${b.tag}`))
    .slice(0, limit);
}

/** The stages of a dealt hand that went wrong most lately, over every game dealt. Games that are gone are left out. */
export function weakStages(records: Record<string, DrillRecord>, games: readonly string[]): WeakTag[] {
  return weakTags(Object.fromEntries(games.flatMap((g) => (records[recordKey(g, "dealing")] ? [[recordKey(g, "dealing"), records[recordKey(g, "dealing")]]] : []))), { minSeen: 3, limit: 3 });
}

/** Most recently played drills. */
export function recentPlays(records: Record<string, DrillRecord>, limit = 5): (StatCell & { key: string })[] {
  return Object.entries(records)
    .filter(([, r]) => r.lastPlayed)
    .sort(([, a], [, b]) => b.lastPlayed!.localeCompare(a.lastPlayed!))
    .slice(0, limit)
    .map(([key, r]) => {
      const { variant, drill } = splitKey(key);
      return { key, variant, drill: drill as DrillId, accuracy: accuracyOf(r), best: bestOf(r), plays: r.plays, lastPlayed: r.lastPlayed };
    });
}

/** Question types missed in one game (S9 result), most missed first. */
export function sessionMisses(answers: readonly TaggedAnswer[]): { tag: string; wrong: number; seen: number }[] {
  const m = new Map<string, { tag: string; wrong: number; seen: number }>();
  for (const a of answers) {
    const c = m.get(a.tag) ?? { tag: a.tag, wrong: 0, seen: 0 };
    m.set(a.tag, { ...c, seen: c.seen + 1, wrong: c.wrong + (a.correct ? 0 : 1) });
  }
  return [...m.values()].filter((x) => x.wrong > 0).sort((a, b) => b.wrong - a.wrong || a.tag.localeCompare(b.tag));
}

/** Heat level 0–4 for a cell (null = not played). */
export function heatLevel(accuracy: number | null): number | null {
  if (accuracy === null) return null;
  return accuracy >= 0.95 ? 4 : accuracy >= 0.85 ? 3 : accuracy >= 0.7 ? 2 : accuracy >= 0.5 ? 1 : 0;
}

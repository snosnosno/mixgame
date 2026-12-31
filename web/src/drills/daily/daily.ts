import { createRng, randomInt, type Rng } from "@/poker/core/rng";
import { shuffle } from "@/poker/core/cards";
import { GROUPS } from "@/lib/groups";
import { getVariant, mergedInto, VARIANTS } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor, playableDrills } from "../registry";

/**
 * Today's mix (plan/01-product.md §4, S11): the date picks the questions, so everyone playing on the
 * same day gets the same games, drills and deals.
 * - Dealer's choice draws eight games from the whole app: one from every group, then two more.
 * - Each game is a short block of one drill. Every day has a POT! and a showdown block, and the other
 *   games take drills the day has not used yet.
 * - Questions come from `daily:<date>:dealersChoice:<variant>:<n>` and are judged by the default APT rules
 *   with a fixed player count, so a saved house-rule option cannot change anyone's questions.
 */
/** The one rotation. Records from before 2026-12-27 may also be "horse" or "eightGame" runs. */
export const DAILY_MIX = "dealersChoice";
export const DEALERS_CHOICE_GAMES = 8;
export const QUESTIONS_PER_GAME = 3;
export const DAILY_PLAYERS = 4;
/** Drills every day has. POT! first: only the pot-limit games have it. */
const DAILY_MUSTS: readonly DrillId[] = ["potLimit", "showdown"];
/** Drills no day has: the showdown order asks much the same question in every game. */
const DAILY_SKIPS: readonly DrillId[] = ["showdownOrder"];

export interface DailySegment {
  variant: string;
  drill: DrillId;
  players: number;
  /** Question n (1-based) uses createRng(`${seed}:${n}`). */
  seed: string;
  questions: number;
}

export interface DailyPlan {
  date: string;
  mix: string;
  segments: DailySegment[];
}

/** "2026-12-06" in the player's own time zone (the day they see on their calendar). */
export function localDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/** `count` different games in random order: one from every group first, then any others. */
export function dealersChoiceGames(rng: Rng, count: number): string[] {
  const firsts = GROUPS.map((g) => g.variants[randomInt(rng, g.variants.length)]);
  const rest = VARIANTS.map((v) => v.id).filter((id) => !firsts.includes(id));
  return shuffle([...firsts, ...shuffle(rest, rng).slice(0, count - firsts.length)], rng);
}

/**
 * What a game is drawn from, in the order it always was: a practice that was merged into another one is still drawn, and
 * asked as that one. So exam numbers shared before keep their exam.
 */
function drawnFrom(variant: string): string[] {
  const had = (d: string) => (mergedInto(variant, d) ? [d] : []);
  return playableDrills(getVariant(variant))
    .filter((d) => !DAILY_SKIPS.includes(d))
    .flatMap((d) => (d === "showdown" ? [d, ...had("lowCompare")] : d === "payout" ? [...had("handName"), d] : [d]));
}

/** One drill per game: one POT! and one showdown for sure, the rest from drills not used yet today where possible. */
export function pickDrills(games: readonly string[], rng: Rng): DrillId[] {
  const options = games.map(drawnFrom);
  const picked = new Map<number, string>();
  const open = (d: string) => options.map((_, i) => i).filter((i) => !picked.has(i) && options[i].includes(d));
  for (const d of DAILY_MUSTS) {
    const seats = open(d);
    if (seats.length > 0) picked.set(seats[randomInt(rng, seats.length)], d);
  }
  options.forEach((own, i) => {
    if (picked.has(i)) return;
    const used = (d: string) => [...picked.values()].filter((x) => x === d).length;
    const least = Math.min(...own.map(used));
    const fresh = own.filter((d) => used(d) === least);
    picked.set(i, fresh[randomInt(rng, fresh.length)]);
  });
  return games.map((id, i) => mergedInto(id, picked.get(i)!) ?? (picked.get(i) as DrillId));
}

/** The day's rotation: games in order, each with its drill, players and question seed. */
export function dailyPlan(date: string): DailyPlan {
  if (!isDateString(date)) throw new Error(`Bad date: ${date}`);
  const mix = DAILY_MIX;
  const rng = createRng(`daily:${date}:${mix}`);
  const games = dealersChoiceGames(rng, DEALERS_CHOICE_GAMES);
  const drills = pickDrills(games, rng);
  const segments = games.map((variant, i): DailySegment => {
    const spec = getVariant(variant);
    const drill = drills[i];
    const [min, max] = drillFor(spec, drill)!.playerRange(spec);
    return { variant, drill, players: Math.max(min, Math.min(max, DAILY_PLAYERS)), seed: `daily:${date}:${mix}:${variant}`, questions: QUESTIONS_PER_GAME };
  });
  return { date, mix, segments };
}

/** Points per game of a finished run (S11 subtotals). */
export interface Subtotal {
  segment: number;
  score: number;
  possible: number;
}

export function subtotals(plan: { segments: readonly DailySegment[] }, answers: readonly { segment: number; score: number; possible: number }[]): Subtotal[] {
  return plan.segments.map((_, segment) => {
    const mine = answers.filter((a) => a.segment === segment);
    return { segment, score: mine.reduce((s, a) => s + a.score, 0), possible: mine.reduce((s, a) => s + a.possible, 0) };
  });
}

/** The game with the lowest share of points (ties: the earlier one); null when every game was perfect. */
export function weakestSegment(subs: readonly Subtotal[]): number | null {
  let worst: Subtotal | null = null;
  for (const s of subs) {
    if (s.possible === 0 || s.score === s.possible) continue;
    if (!worst || s.score / s.possible < worst.score / worst.possible) worst = s;
  }
  return worst?.segment ?? null;
}

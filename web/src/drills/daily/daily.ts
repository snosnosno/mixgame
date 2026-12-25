import { createRng, randomInt, type Rng } from "@/poker/core/rng";
import { shuffle } from "@/poker/core/cards";
import { GROUPS } from "@/lib/groups";
import { getVariant, MIXES, VARIANTS } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor, playableDrills } from "../registry";

/**
 * Today's mix (plan/01-product.md §4, S11): the date picks the questions, so everyone playing the
 * same rotation on the same day gets the same games, drills and deals.
 * - Dealer's choice (the default) draws eight games from the whole app: one from every group, then two more.
 * - HORSE and 8-Game keep their own order (H-O-R-S-E …) but start at a different game each day.
 * - Each game is a short block of one drill. Every day has a POT! and a showdown block, and the other
 *   games take drills the day has not used yet.
 * - Questions come from `daily:<date>:<mix>:<variant>:<n>` and are judged by the default APT rules
 *   with a fixed player count, so a saved house-rule option cannot change anyone's questions.
 */
export type MixId = "dealersChoice" | keyof typeof MIXES;
export const MIX_IDS: readonly MixId[] = ["dealersChoice", "eightGame", "horse"];
export const DEFAULT_MIX: MixId = "dealersChoice";
export const DEALERS_CHOICE_GAMES = 8;
export const QUESTIONS_PER_GAME = 3;
export const DAILY_PLAYERS = 4;
/** Drills every day has. POT! first: only the pot-limit games have it, and HORSE has just one of those. */
const DAILY_MUSTS: readonly DrillId[] = ["potLimit", "showdown"];
/**
 * Drills no day (and no mock exam) has: the showdown order asks much the same question in every game, and
 * an all-in hand is several questions long. Taking one off this list changes the exams of numbers already shared.
 */
const DAILY_SKIPS: readonly DrillId[] = ["showdownOrder", "allInHand"];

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
  mix: MixId;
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

/** Days since 1970-01-01 for a date string (time zone free). */
export function dayNumber(date: string): number {
  if (!isDateString(date)) throw new Error(`Bad date: ${date}`);
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

export const isMixId = (s: string | null | undefined): s is MixId => !!s && (MIX_IDS as readonly string[]).includes(s);

/** `count` different games in random order: one from every group first, then any others. */
export function dealersChoiceGames(rng: Rng, count: number): string[] {
  const firsts = GROUPS.map((g) => g.variants[randomInt(rng, g.variants.length)]);
  const rest = VARIANTS.map((v) => v.id).filter((id) => !firsts.includes(id));
  return shuffle([...firsts, ...shuffle(rest, rng).slice(0, count - firsts.length)], rng);
}

/** Today's games, in playing order. */
function gamesFor(date: string, mix: MixId, rng: Rng): string[] {
  if (mix === "dealersChoice") return dealersChoiceGames(rng, DEALERS_CHOICE_GAMES);
  const games = MIXES[mix];
  const start = dayNumber(date) % games.length;
  return [...games.slice(start), ...games.slice(0, start)];
}

/** One drill per game: one POT! and one showdown for sure, the rest from drills not used yet today where possible. */
export function pickDrills(games: readonly string[], rng: Rng): DrillId[] {
  const options = games.map((id) => playableDrills(getVariant(id)).filter((d) => !DAILY_SKIPS.includes(d)));
  const picked = new Map<number, DrillId>();
  const open = (d: DrillId) => options.map((_, i) => i).filter((i) => !picked.has(i) && options[i].includes(d));
  for (const d of DAILY_MUSTS) {
    const seats = open(d);
    if (seats.length > 0) picked.set(seats[randomInt(rng, seats.length)], d);
  }
  options.forEach((own, i) => {
    if (picked.has(i)) return;
    const used = (d: DrillId) => [...picked.values()].filter((x) => x === d).length;
    const least = Math.min(...own.map(used));
    const fresh = own.filter((d) => used(d) === least);
    picked.set(i, fresh[randomInt(rng, fresh.length)]);
  });
  return options.map((_, i) => picked.get(i)!);
}

/** The day's rotation for a mix: games in order, each with its drill, players and question seed. */
export function dailyPlan(date: string, mix: MixId = DEFAULT_MIX): DailyPlan {
  if (!isDateString(date)) throw new Error(`Bad date: ${date}`);
  const rng = createRng(`daily:${date}:${mix}`);
  const games = gamesFor(date, mix, rng);
  const drills = pickDrills(games, rng);
  const segments = games.map((variant, i): DailySegment => {
    const spec = getVariant(variant);
    const drill = drills[i];
    const [min, max] = drillFor(spec, drill)!.playerRange(spec);
    return { variant, drill, players: Math.max(min, Math.min(max, DAILY_PLAYERS)), seed: `daily:${date}:${mix}:${variant}`, questions: QUESTIONS_PER_GAME };
  });
  return { date, mix, segments };
}

export const totalQuestions = (plan: DailyPlan) => plan.segments.reduce((n, s) => n + s.questions, 0);

/** Points per game of a finished run (S11 subtotals). */
export interface Subtotal {
  segment: number;
  score: number;
  possible: number;
}

export function subtotals(plan: DailyPlan, answers: readonly { segment: number; score: number; possible: number }[]): Subtotal[] {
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

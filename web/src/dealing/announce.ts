import { MIN_CHIP } from "@/poker/core/chips";
import { createRng, randomInt } from "@/poker/core/rng";
import { chipsOf } from "./chipWork";
import type { DealState } from "./deal";

const OFFERED = 4;

/** Who made the bet that is to be read out, and what is in front of them. */
export function announced(s: DealState) {
  const { seat, kind } = s.street[s.street.length - 1];
  return { seat, kind, to: s.front[seat] };
}

/** The chips the dealer has to read now, and whose they are: a bet, or what a player put out without a word. */
export function toRead(s: DealState): { seat: number; to: number } | null {
  if (s.step === "rule" && s.surprise?.kind === "silent") return { seat: s.turn!, to: s.surprise.put };
  return s.step === "announce" ? announced(s) : null;
}

/**
 * What the dealer can say a bet or raise comes to, smallest first: the right amount and three likely slips.
 * Those are how much it went up instead of what it comes to, both bets added up, only the chips just put in, and one chip read wrong.
 * Always the same for the same bet.
 */
export function announceOptions(s: DealState): number[] {
  const { seat, to } = announced(s);
  const rng = createRng(`${s.seed}:say:${s.turns}`);
  const before = Math.max(...s.table.seats.map((p, i) => (i === seat ? 0 : p.committed)));
  const own = s.street.slice(0, -1).findLast((a) => a.seat === seat)?.to ?? 0;
  const slips = [to - before, to + before, to - own];
  const misread = chipsOf(to, s.table.seats[seat].allIn).flatMap(({ value }) => [to - value, to + value]);
  const pick = (from: readonly number[], n: number, taken: readonly number[]): number[] => {
    const left = [...new Set(from)].filter((v) => v >= MIN_CHIP && !taken.includes(v));
    if (n === 0 || left.length === 0) return [...taken];
    return pick(left, n - 1, [...taken, left[randomInt(rng, left.length)]]);
  };
  // One slip at least when there is one, the rest from all of them.
  const some = pick(slips, 1, [to]);
  const all = pick([...slips, ...misread, to + 5 * MIN_CHIP, to + 10 * MIN_CHIP, to + 20 * MIN_CHIP], OFFERED - some.length, some);
  return all.sort((a, b) => a - b);
}

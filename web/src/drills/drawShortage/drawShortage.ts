import { randomInt, type Rng } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Running out of cards in a draw game (06-house-rules §3). APT only says the cards are reshuffled;
 * which cards go in is the house procedure the app's owner works by (2026-12-13): before dealing the
 * draw the dealer checks the stub against a burn plus every card asked for.
 * Enough → deal as usual. Short → scramble the stub with the burns first. Still short → the muck
 * (folded hands and discards of earlier draws) goes in too. Then burn one and deal.
 * The cards thrown away for this draw stay out, so nobody is dealt their own discard back.
 */
export type DrawShortageAction = "normal" | "burns" | "muck";
export const DRAW_SHORTAGE_ACTIONS: readonly DrawShortageAction[] = ["normal", "burns", "muck"];

const DECK_SIZE = 52;

export interface DrawShortageSeat {
  /** Cards drawn on each draw the seat took part in (0 = stood pat); the last one is asked for now. */
  draws: number[];
  folded: boolean;
}

export interface DrawShortageQuestion {
  variant: string;
  /** The draw about to be dealt (2 or 3: on the first there is always enough and no burn yet). */
  draw: number;
  /** Cards in a hand. */
  hold: number;
  /** Seat 0 is left of the button. */
  seats: DrawShortageSeat[];
  /** Cards asked for now. */
  need: number;
  burns: number;
  stub: number;
  /** Folded hands and discards of the earlier draws. */
  muck: number;
  answer: DrawShortageAction;
}

export interface DrawShortageAnswer {
  pick: DrawShortageAction | null;
}

const MIN_PLAYERS = 5;
const TRIES = 400;
/** Most cards a player asks for on the 1st, 2nd and 3rd draw. */
const MOST_DRAWN = [4, 3, 2];

export const drawShortageDrill: DrillDefinition<DrawShortageQuestion> = {
  id: "drawShortage",
  supports: (spec) => spec.family === "draw" && spec.drills.includes("drawShortage"),
  playerRange: (spec) => [MIN_PLAYERS, spec.maxPlayers],
  generate: (spec, rng, opts) => generateDrawShortage(spec, rng, opts),
};

/** One burn comes off whatever the dealer deals from. */
export function judgeDrawShortage({ stub, burns, need }: Pick<DrawShortageQuestion, "stub" | "burns" | "need">): DrawShortageAction {
  if (stub - 1 >= need) return "normal";
  return stub + burns - 1 >= need ? "burns" : "muck";
}

/** Cards the dealer deals from, before the burn. */
export const shortagePool = (q: Pick<DrawShortageQuestion, "answer" | "stub" | "burns" | "muck">) =>
  q.answer === "normal" ? q.stub : q.answer === "burns" ? q.stub + q.burns : q.stub + q.burns + q.muck;

/** The dealer's count before draw `draw`, or null when an earlier draw already ran short. */
export function countDraw(variant: string, hold: number, draw: number, seats: DrawShortageSeat[]): DrawShortageQuestion | null {
  const drawn = (d: number) => seats.reduce((n, s) => n + (s.draws[d] ?? 0), 0);
  let stub = DECK_SIZE - seats.length * hold;
  let muck = seats.filter((s) => s.folded).length * hold;
  for (let d = 0; d < draw - 1; d++) {
    stub -= 1 + drawn(d);
    muck += drawn(d);
    if (stub < 0) return null;
  }
  const counts = { need: drawn(draw - 1), burns: draw - 1, stub };
  return { variant, draw, hold, seats, muck, ...counts, answer: judgeDrawShortage(counts) };
}

function playSeats(rng: Rng, players: number, hold: number, draw: number, foldChance: number): DrawShortageSeat[] {
  let seats: DrawShortageSeat[] = Array.from({ length: players }, () => ({ draws: [], folded: false }));
  for (let d = 0; d < draw; d++) {
    let left = seats.filter((s) => !s.folded).length;
    seats = seats.map((s) => {
      if (s.folded) return s;
      if (left > 2 && rng() < foldChance) {
        left--;
        return { ...s, folded: true };
      }
      return { ...s, draws: [...s.draws, randomInt(rng, Math.min(hold, MOST_DRAWN[d]) + 1)] };
    });
  }
  return seats;
}

/** The three answers come up about equally often. */
export function generateDrawShortage(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">): DrawShortageQuestion {
  const want = DRAW_SHORTAGE_ACTIONS[randomInt(rng, DRAW_SHORTAGE_ACTIONS.length)];
  // Folds save cards, so a shortage needs few of them.
  const foldChance = want === "normal" ? 0.15 : 0.05;
  let found: DrawShortageQuestion | null = null;
  for (let i = 0; i < TRIES || !found; i++) {
    const draw = 2 + randomInt(rng, (spec.draws ?? 1) - 1);
    const q = countDraw(spec.id, spec.holeCards, draw, playSeats(rng, players, spec.holeCards, draw, foldChance));
    if (!q || q.need === 0) continue;
    found = q;
    if (q.answer === want) break;
  }
  return found!;
}

export const startDrawShortage = (): DrawShortageAnswer => ({ pick: null });
export const drawShortagePoints = (q: DrawShortageQuestion, a: DrawShortageAnswer) => (a.pick === q.answer ? 1 : 0);

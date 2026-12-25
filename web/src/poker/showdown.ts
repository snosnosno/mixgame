import { anyFive, omahaHands } from "./core/combos";
import { evaluateBadugi, type BadugiHand } from "./eval/badugi";
import { evaluateHigh, type HighHand } from "./eval/high";
import { evaluateLow27, type Low27Hand } from "./eval/low27";
import { evaluateLowA5, type LowHand } from "./eval/lowA5";
import { best, compareScore, type Ranked } from "./eval/score";
import { APT_HOUSE_RULES, type HouseRules } from "./rules/houseRules";
import type { HighRule, LowRule, VariantSpec } from "./variants/spec";

export type EvalRule = HighRule | LowRule;
export type AnyHand = HighHand | LowHand | Low27Hand | BadugiHand;

/** What each rule evaluates a hand to. */
export interface RuleHands {
  standard: HighHand;
  shortDeck: HighHand;
  "a5-8": LowHand;
  a5: LowHand;
  "27": Low27Hand;
  badugi: BadugiHand;
  badugiAceHigh: BadugiHand;
}

interface RuleDef<H extends AnyHand> {
  /** Poker rules play 5 cards (Omaha 2 + 3, otherwise any 5); badugi plays from the hand itself. */
  plays: "five" | "hand";
  /** null = this hand does not qualify (8-or-better). */
  evaluate(cards: readonly string[], rules: HouseRules): H | null;
}

/** One table from rule to evaluator, so the showdown never switches on the game. */
const RULES: { [R in EvalRule]: RuleDef<RuleHands[R]> } = {
  standard: { plays: "five", evaluate: (c) => evaluateHigh(c) },
  shortDeck: { plays: "five", evaluate: (c, rules) => evaluateHigh(c, { shortDeck: rules.shortDeck }) },
  "a5-8": { plays: "five", evaluate: (c) => evaluateLowA5(c, { qualifier: 8 }) },
  a5: { plays: "five", evaluate: (c) => evaluateLowA5(c, { qualifier: null }) },
  "27": { plays: "five", evaluate: (c) => evaluateLow27(c) },
  badugi: { plays: "hand", evaluate: (c) => evaluateBadugi(c) },
  badugiAceHigh: { plays: "hand", evaluate: (c) => evaluateBadugi(c, { aceHigh: true }) },
};

export interface Deal {
  /** Each player's own cards (hole cards; stud: all 7 up + down; draw: final hand). */
  hands: readonly (readonly string[])[];
  /** Community cards (board games; a stud community 7th card when the deck runs out). */
  board?: readonly string[];
  /** Double board games: the second board (`board` is the first). */
  board2?: readonly string[];
}

/** One half of the pot (or the whole pot in a single-winner game). */
export interface Side<H extends Ranked = AnyHand> {
  rule: EvalRule;
  /**
   * "high" or "low" half; lowball-only games (razz, 2-7, badugi) have one "low" side.
   * Split draw games (badeucey, badacey): a "low" half (2-7 / A-5) and a "badugi" half.
   */
  half: "high" | "low" | "badugi";
  /** Double board games: which board this side is judged on. */
  board?: 1 | 2;
  /** Player indexes holding the best hand. Empty only when nobody qualifies (8-or-better). */
  winners: number[];
  best: H | null;
  perPlayer: (H | null)[];
}

export interface ShowdownResult {
  /** In pot order: high first, then low, then badugi (06 §2 names the side that takes an odd chip between halves). */
  sides: Side[];
  high?: Side<HighHand>;
  low?: Side;
  /** Players who take the whole pot (every side's winners are the same set), else null. */
  wholePot: number[] | null;
  /** Double board games: each board's own result (high / low above are board 1's). */
  boards?: readonly [ShowdownResult, ShowdownResult];
}

/** The 5-card hands a player may make in this game (Omaha: exactly 2 hole + 3 board). */
export function playableHands(spec: VariantSpec, hole: readonly string[], board: readonly string[] = []): string[][] {
  if (spec.use === "omaha") {
    if (board.length < 3) throw new Error("Omaha needs at least 3 board cards");
    return omahaHands(hole, board);
  }
  const cards = [...hole, ...board];
  if (cards.length < 5) throw new Error("A showdown hand needs at least 5 cards");
  return anyFive(cards);
}

/**
 * Best hand for one rule, or null if nothing qualifies. Ties between equal scores keep the
 * first combination found (hole pairs outer, board triples inner), the order the original
 * PLO games used for highlighting.
 */
export function bestHandFor<R extends EvalRule>(rule: R, spec: VariantSpec, hole: readonly string[], board: readonly string[] = [], rules: HouseRules = APT_HOUSE_RULES): RuleHands[R] | null {
  const def = RULES[rule] as RuleDef<RuleHands[R]>;
  const candidates = def.plays === "hand" ? [hole] : playableHands(spec, hole, board);
  return best(candidates.map((cards) => def.evaluate(cards, rules)));
}

function side<R extends EvalRule>(rule: R, half: Side["half"], spec: VariantSpec, deal: Deal, rules: HouseRules): Side<RuleHands[R]> {
  const perPlayer = deal.hands.map((h) => bestHandFor(rule, spec, h, deal.board, rules));
  const top = best(perPlayer);
  const winners = top ? perPlayer.flatMap((h, i) => (h && compareScore(h.score, top.score) === 0 ? [i] : [])) : [];
  return { rule, half, winners, best: top, perPlayer };
}

/** Players who win every side that pays, else null (a low nobody qualifies for pays nothing). */
function wholePotOf(sides: readonly Side[]): number[] | null {
  const awarded = sides.filter((s) => s.winners.length > 0);
  const first = awarded[0]?.winners ?? [];
  const same = awarded.every((s) => s.winners.length === first.length && s.winners.every((w) => first.includes(w)));
  return same && first.length > 0 ? first : null;
}

/**
 * The same showdown among some of the players only (a side pot): the others keep their seat but have
 * no hand in it (null). One-board games.
 */
export function showdownAmong(result: ShowdownResult, seats: readonly number[]): ShowdownResult {
  const among = <H extends AnyHand>(s: Side<H>): Side<H> => {
    const perPlayer = s.perPlayer.map((h, i) => (seats.includes(i) ? h : null));
    const top = best(perPlayer);
    return { ...s, perPlayer, best: top, winners: top ? perPlayer.flatMap((h, i) => (h && compareScore(h.score, top.score) === 0 ? [i] : [])) : [] };
  };
  const sides = result.sides.map(among);
  return { sides, high: result.high && among(result.high), low: result.low && among(result.low), wholePot: wholePotOf(sides) };
}

/** Judges a showdown for any variant: winners of each half, each player's best hand and its cards. */
export function showdown(spec: VariantSpec, deal: Deal, rules: HouseRules = APT_HOUSE_RULES): ShowdownResult {
  if (deal.hands.length < 1) throw new Error("A showdown needs at least one player");
  if (spec.boards === 2) {
    if (!deal.board2) throw new Error("A double board game needs a second board");
    const one = { ...spec, boards: undefined };
    const r1 = showdown(one, { hands: deal.hands, board: deal.board }, rules);
    const r2 = showdown(one, { hands: deal.hands, board: deal.board2 }, rules);
    const sides = [...r1.sides.map((s) => ({ ...s, board: 1 as const })), ...r2.sides.map((s) => ({ ...s, board: 2 as const }))];
    return { sides, high: r1.high, low: r1.low, wholePot: wholePotOf(sides), boards: [r1, r2] };
  }
  const sides: Side[] = [];
  const high = spec.high ? side(spec.high, "high", spec, deal, rules) : undefined;
  if (high) sides.push(high);
  const low = spec.low ? side(spec.low, "low", spec, deal, rules) : undefined;
  if (low) sides.push(low);
  if (spec.badugi) sides.push(side(spec.badugi, "badugi", spec, deal, rules));

  // A low side with no qualifier goes to the high hand (APT O8 / Stud8).
  return { sides, high, low, wholePot: wholePotOf(sides) };
}

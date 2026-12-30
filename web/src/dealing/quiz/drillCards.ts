import type { ChipQuestion } from "@/drills/noLimit/chips";
import { tableView, type BettingScene } from "@/drills/noLimit/table";
import type { FLQuestion } from "@/drills/fixedLimit/fixedLimit";
import { denominations, type ChipPiles, type PayoutQuestion } from "@/drills/payout/payout";
import type { SidePotQuestion } from "@/drills/sidePot/sidePot";
import { withoutChips } from "@/poker/betting/chipRuling";
import type { VariantSpec } from "@/poker/variants/spec";
import type { BringInQuestion } from "@/drills/bringIn/bringIn";
import { shortagePool, type DrawShortageQuestion } from "@/drills/drawShortage/drawShortage";
import { buttonSeat, type ShowdownOrderQuestion } from "@/drills/showdownOrder/showdownOrder";
import { getVariant } from "@/poker/variants/registry";
import { DOWN, type QuizCards } from "./spread";

const down = (n: number) => Array.from({ length: n }, () => DOWN);
/** A stud hand as it lies: two down, the open cards, and on 7th street one more down. */
const studHand = (up: readonly string[], seventh: boolean) => [...down(2), ...up, ...down(seventh ? 1 : 0)];

export const bringInCards = (q: BringInQuestion): QuizCards => ({ hands: q.up.map((up) => up && studHand(up, q.street === 7)), boards: [], stud: true });

/** Burned before the flop, the turn and the river. */
const BOARD_BURNS = 3;

/** The final round after its first `shown` actions. Stud hands lie in rows, for their open cards are to be read; the others are face down round the table. */
export function showdownOrderCards(q: ShowdownOrderQuestion, shown: number): QuizCards {
  const seen = q.actions.slice(0, shown);
  const out = q.foldedBefore.map((f, seat) => f || seen.some((s) => s.seat === seat && s.kind === "fold"));
  if (q.up) return { hands: q.up.map((up, seat) => (up && !out[seat] ? studHand(up, true) : null)), boards: [], stud: true };
  const { holeCards } = getVariant(q.variant);
  return {
    hands: out.map((o) => (o ? null : down(holeCards))),
    boards: q.board?.length ? [q.board] : [],
    stud: false,
    round: {
      button: q.button!,
      bets: out.map((_, seat) => seen.findLast((s) => s.seat === seat && s.to !== undefined)?.to ?? 0),
      holeCards,
      stub: 0,
      burns: q.draws ?? BOARD_BURNS,
      muck: out.filter(Boolean).length * holeCards,
    },
  };
}

/** Before the draw is dealt, this draw's discards already away; `after`: dealt from the stub, or from what was scrambled into it. */
export function drawShortageCards(q: DrawShortageQuestion, after: boolean): QuizCards {
  const scrambled = after && q.answer !== "normal";
  return {
    hands: q.seats.map((s) => (s.folded ? null : down(after ? q.hold : q.hold - (s.draws[q.draw - 1] ?? 0)))),
    boards: [],
    stud: false,
    round: {
      button: buttonSeat(q.seats.length),
      bets: q.seats.map(() => 0),
      holeCards: q.hold,
      stub: after ? shortagePool(q) - 1 - q.need : q.stub,
      burns: scrambled ? 1 : q.burns + (after ? 1 : 0),
      muck: after && q.answer === "muck" ? 0 : q.muck,
    },
  };
}

const burnsFor = (boardCards: number) => Math.max(0, boardCards - 2);

/** A no-limit or pot-limit round after its first `shown` actions, with what earlier rounds put in the pot. */
export function betCards(q: BettingScene & { board?: string[]; deadPot?: number }, spec: Pick<VariantSpec, "holeCards" | "family">, shown: number): QuizCards {
  const v = tableView(q, shown);
  const boards = q.board?.length ? [q.board] : [];
  return {
    hands: v.seats.map((s) => (s.folded ? null : down(spec.holeCards))),
    boards,
    stud: false,
    round: {
      button: v.button,
      bets: v.seats.map((s) => s.bet),
      holeCards: spec.holeCards,
      stub: 0,
      burns: spec.family === "draw" ? (q.street === "preflop" ? 0 : 1) : burnsFor(boards[0]?.length ?? 0),
      muck: v.seats.filter((s) => s.folded).length * spec.holeCards,
      pot: q.deadPot,
    },
  };
}

/** A limit round after its first `shown` actions. Stud hands show their open cards: they say who acts first. */
export function fixedLimitCards(q: FLQuestion, shown: number): QuizCards {
  const seen = q.actions.slice(0, shown);
  const seats = Array.from({ length: q.players }, (_, seat) => seat);
  const out = seats.map((seat) => seen.some((a) => a.seat === seat && a.kind === "fold"));
  const holeCards = q.up ? q.up[0].length + (q.round === 4 ? 3 : 2) : getVariant(q.variant).holeCards;
  return {
    hands: seats.map((seat) => (out[seat] ? null : q.up ? studHand(q.up[seat], q.round === 4) : down(holeCards))),
    boards: q.board?.length ? [q.board] : [],
    stud: !!q.up,
    round: {
      button: q.up ? undefined : q.players - 1,
      // Chips stay in front of a seat that folds (they are in the pot).
      bets: seats.map((seat) => seen.findLast((a) => a.seat === seat && a.kind !== "fold")?.to ?? 0),
      holeCards,
      stub: 0,
      burns: q.up ? 0 : q.family === "draw" ? q.round : burnsFor(q.board?.length ?? 0),
      muck: out.filter(Boolean).length * holeCards,
    },
  };
}

/** What everybody put in this hand lies in front of them; `dim`: seats with nothing left for the pot being made. */
export function sidePotCards(q: SidePotQuestion, dim: readonly number[] = []): QuizCards {
  const { holeCards } = getVariant(q.variant);
  const out = q.seats.map((s) => s.role === "fold");
  return {
    hands: out.map((o) => (o ? null : down(holeCards))),
    boards: [],
    stud: false,
    round: { bets: q.seats.map((s) => s.amount), holeCards, stub: 0, burns: 0, muck: out.filter(Boolean).length * holeCards, dim },
  };
}

/** The pot, the dealer's stacks and what the winners were pushed (`piles`: the pot first, then each winner). */
export const payoutCards = (q: PayoutQuestion, piles: ChipPiles, stacks: ChipPiles): QuizCards => ({
  hands: [],
  boards: [],
  stud: false,
  potCut: {
    players: q.players,
    button: q.button,
    colours: denominations(q),
    pot: piles[0],
    stacks,
    paid: Array.from({ length: q.players }, (_, seat) => piles[q.winners.indexOf(seat) + 1] ?? []).map((p, seat) => (q.winners.includes(seat) ? p : [])),
  },
});

/** The chips a player put out without a word. */
export const chipCards = ({ prior, pulled, added }: ChipQuestion): QuizCards => ({ hands: [], boards: [], stud: false, close: { prior: withoutChips(prior, pulled), pulled, added } });

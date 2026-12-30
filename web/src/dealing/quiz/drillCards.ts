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

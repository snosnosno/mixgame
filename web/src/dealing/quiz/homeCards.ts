import { deckFor, shuffle } from "@/poker/core/cards";
import { createRng } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";
import { DOWN, type QuizCards } from "./spread";

const SEATS = 6;
/** Out of the hand: their cards lie in the muck. In stud everybody is still in, so that the open cards fill the table. */
const FOLDED = [4];
const BUTTON = 5;
const UP = 3;

/** A hand of this game in the middle of play, for the table on the home page: always the same one. */
export function homeCards(spec: VariantSpec): QuizCards {
  const deck = shuffle(deckFor(spec.deck), createRng(`home:${spec.id}`));
  const take = (n: number) => deck.splice(0, n);
  const down = (n: number) => Array.from({ length: n }, () => DOWN);
  if (spec.family === "stud")
    return {
      hands: Array.from({ length: SEATS }, () => [...down(2), ...take(UP)]),
      boards: [],
      stud: true,
      round: { bets: [0, 0, 400, 400, 0, 0], holeCards: 2 + UP, stub: 0, burns: 2, muck: 0, pot: 1_500, plain: true },
    };
  const boards = spec.family === "board" ? Array.from({ length: spec.boards ?? 1 }, () => take(5)) : [];
  return {
    hands: Array.from({ length: SEATS }, (_, seat) => (FOLDED.includes(seat) ? null : down(spec.holeCards))),
    boards,
    stud: false,
    round: { button: BUTTON, bets: [600, 600, 200, 0, 0, 0], holeCards: spec.holeCards, stub: 0, burns: boards.length > 0 ? 3 : 1, muck: FOLDED.length * spec.holeCards, pot: 2_700, plain: true },
  };
}

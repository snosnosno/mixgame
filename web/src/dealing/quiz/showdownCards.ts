import type { ShowdownQuestion } from "@/drills/showdown/showdown";
import { getVariant } from "@/poker/variants/registry";
import type { QuizCards } from "./spread";

/** A showdown question as cards on the table. */
export const showdownCards = (q: ShowdownQuestion): QuizCards => ({
  hands: q.hands,
  boards: [q.board, ...(q.board2 ? [q.board2] : [])].filter((b) => b.length > 0),
  stud: getVariant(q.variant).family === "stud",
});

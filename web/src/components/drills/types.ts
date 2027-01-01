import type { ComponentType } from "react";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";

/** React side of a drill: how the runner starts, scores and shows one question. */
export interface DrillUI<Q, A> {
  pointRule: MessageKey;
  /** Its questions are on the 3D table: before a round is paid for, the browser has to be able to show it. */
  table3D?: boolean;
  begin(q: Q): A;
  isDone(q: Q, a: A): boolean;
  points(q: Q, a: A): number;
  possible(q: Q): number;
  /**
   * Optional question type for the weakness analysis (stats, S12), e.g. "lastAggressor"; null for a question of no type worth naming.
   * Its label is the message `tag_<drill>_<tag>`.
   */
  tag?(q: Q): string | null;
  Play: ComponentType<{ spec: VariantSpec; q: Q; a: A; onChange: (a: A) => void }>;
  /** Finished question with answers and the explanation. */
  Review: ComponentType<{ spec: VariantSpec; q: Q; a: A }>;
}

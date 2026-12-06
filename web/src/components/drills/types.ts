import type { ComponentType } from "react";
import type { MessageKey } from "@/i18n/messages";
import type { VariantSpec } from "@/poker/variants/spec";

/** React side of a drill: how the runner starts, scores and shows one question. */
export interface DrillUI<Q, A> {
  description: MessageKey;
  pointRule: MessageKey;
  begin(q: Q): A;
  isDone(q: Q, a: A): boolean;
  points(q: Q, a: A): number;
  possible(q: Q): number;
  Play: ComponentType<{ spec: VariantSpec; q: Q; a: A; onChange: (a: A) => void }>;
  /** Finished question with answers and the explanation. */
  Review: ComponentType<{ spec: VariantSpec; q: Q; a: A }>;
}

import type { DrillId } from "@/poker/variants/spec";
import { bestHandUI } from "./BestHandDrill";
import { handNameUI } from "./HandNameDrill";
import { noLimitUI } from "./NoLimitDrill";
import { showdownUI } from "./ShowdownDrill";
import type { DrillUI } from "./types";

/** React views for the drills in src/drills/registry.ts (same ids). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill pairs its own question/answer types
export const DRILL_UI: Partial<Record<DrillId, DrillUI<any, any>>> = {
  showdown: showdownUI,
  bestHand: bestHandUI,
  noLimit: noLimitUI,
  handName: handNameUI,
};

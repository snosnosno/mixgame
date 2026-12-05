import type { DrillId } from "@/poker/variants/spec";
import { bestHandUI, handNameUI } from "./HandDrills";
import { noLimitUI } from "./NoLimitDrill";
import { showdownUI } from "./ShowdownDrill";
import type { DrillUI } from "./types";

/** React views for the drills in src/drills/registry.ts (same ids). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill pairs its own question/answer types
export const DRILL_UI: Partial<Record<DrillId, DrillUI<any, any>>> = {
  showdown: showdownUI,
  bestHand: bestHandUI,
  handName: handNameUI,
  noLimit: noLimitUI,
};

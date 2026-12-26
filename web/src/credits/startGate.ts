import type { Access } from "./ledger";

/**
 * What a start screen shows before a round (ADR 0007): nothing while the ledger loads, the lock
 * screen once today's rounds are gone, else the start button. Credits off: always the button.
 */
export type StartGate = "wait" | "locked" | "open";

export function startGate(enabled: boolean, ready: boolean, access: Access | "free" | null): StartGate {
  if (!enabled) return "open";
  if (!ready || access === null) return "wait";
  return access === "locked" ? "locked" : "open";
}

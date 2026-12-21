import { describe, expect, it } from "vitest";
import { startGate, startStep } from "./startGate";

describe("start screen gate", () => {
  it("credits off: always the start button", () => {
    expect(startGate(false, false, null)).toBe("open");
    expect(startGate(false, true, "locked")).toBe("open");
  });

  it("waits for the ledger, then locks or opens", () => {
    expect(startGate(true, false, "credit")).toBe("wait");
    expect(startGate(true, true, null)).toBe("wait");
    expect(startGate(true, true, "locked")).toBe("locked");
    for (const a of ["pass", "freePlay", "credit"] as const) expect(startGate(true, true, a)).toBe("open");
  });

  it("a start goes to the lock screen before any ad, then the ad, then pays", () => {
    expect(startStep(true, "locked", true)).toBe("locked");
    expect(startStep(false, "locked", false)).toBe("pay");
    expect(startStep(true, "credit", true)).toBe("ad");
    expect(startStep(true, "credit", false)).toBe("pay");
  });
});

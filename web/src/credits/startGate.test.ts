import { describe, expect, it } from "vitest";
import { startGate } from "./startGate";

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
});

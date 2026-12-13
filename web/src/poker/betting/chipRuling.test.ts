import { describe, expect, it } from "vitest";
import { chipRuling, type ChipMove } from "./chipRuling";

/** Adds nothing to the table but the chips named; nothing is pulled back unless the test says so. */
const rule = (call: number, full: number, prior: number[], added: number[], pulled: number[] = []) => {
  const move: ChipMove = { prior, pulled, added };
  const r = chipRuling({ call, full }, move);
  return r && `${r.action} ${r.to}`;
};

describe("TDA 2026 Rule 48 addendum", () => {
  it("situation 1: prior chips left alone (blinds 25/50, raise to 600)", () => {
    expect(rule(600, 550, [25, 25], [1000])).toBe("call 600");
    expect(rule(600, 550, [25, 25], [500, 500])).toBe("call 600");
    expect(rule(600, 550, [25, 25], [100, 500])).toBe("call 600");
    expect(rule(600, 550, [25, 25], [1000, 500])).toBe("raise 1550");
  });
  it("situation 2: prior chips fully pulled back", () => {
    expect(rule(600, 550, [25, 25], [1000], [25, 25])).toBe("call 600");
    expect(rule(600, 550, [25, 25], [500, 500], [25, 25])).toBe("call 600");
    expect(rule(600, 550, [25, 25], [1000, 1000], [25, 25])).toBe("raise 2000");
  });
  it("situation 3: partly pulled back, so even one overchip is counted with what stayed", () => {
    expect(rule(600, 550, [25, 25], [1000], [25])).toBe("raise 1150");
    expect(rule(600, 550, [100, 100], [500, 100], [100])).toBe("call 600");
  });
  it("situation 4: prior chip covers the call (blinds 50/100, raise to 700)", () => {
    expect(rule(700, 600, [1000], [100])).toBe("raise 1300"); // 1100 ≥ 1000
    expect(rule(900, 800, [1000], [100])).toBe("call 900"); // 1100 < 1300
    expect(rule(700, 600, [1000], [500])).toBe("raise 1500");
  });
});

describe("TDA 2026 Rule 47 addendum (no prior chips)", () => {
  it("every chip needed is a call; otherwise the 50% standard decides", () => {
    expect(rule(1200, 1200, [], [1000, 1000])).toBe("call 1200");
    expect(rule(1100, 600, [], [500, 1000])).toBe("call 1100");
    expect(rule(1100, 600, [], [1000, 100, 100, 100, 100, 100])).toBe("raise 1700");
    expect(rule(1100, 600, [], [1000, 100, 100, 100])).toBe("call 1100");
    expect(rule(1400, 1400, [], [1000, 500, 500, 500])).toBe("raise 2800");
    expect(rule(1400, 1400, [], [1000, 500, 500])).toBe("call 1400");
  });
  it("exactly half is a raise, one chip less is a call", () => {
    expect(rule(1100, 600, [500], [500, 100, 100, 100, 100])).toBe("raise 1700"); // 1400
    expect(rule(1100, 600, [500], [500, 100, 100, 100])).toBe("call 1100"); // 1300
  });
});

describe("moves the rules do not settle", () => {
  it("one chip of exactly the call is a call, not an overchip", () => {
    expect(chipRuling({ call: 500, full: 300 }, { prior: [100, 100], pulled: [100, 100], added: [500] })).toMatchObject({ action: "call", reason: "needed" });
    expect(chipRuling({ call: 600, full: 400 }, { prior: [100, 100], pulled: [100, 100], added: [1000] })).toMatchObject({ action: "call", reason: "overchip" });
  });
  it("returns null when the chips do not reach the call", () => {
    expect(rule(1100, 600, [500], [500])).toBeNull();
  });
  it("returns null when Rules 47-A and 48-C2 disagree on a partly pulled-back bet", () => {
    // 500 stays + 1000 = 1500: past 50%, yet the 500 is needed to call 1100.
    expect(rule(1100, 600, [500, 500], [1000], [500])).toBeNull();
  });
  it("rejects pulling back chips that were not out", () => {
    expect(() => rule(1100, 600, [500], [1000], [100])).toThrow();
  });
});

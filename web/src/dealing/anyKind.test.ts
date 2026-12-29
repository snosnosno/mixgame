import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { anyKind, dealHand, playOut, SCENARIOS } from "./scenario";

describe("any kind of hand", () => {
  it("is now and then each kind, and seldom a split on purpose", () => {
    const rng = createRng("any");
    const kinds = Array.from({ length: 4000 }, () => anyKind(rng));
    const share = (kind: string) => kinds.filter((k) => k === kind).length / kinds.length;
    for (const kind of SCENARIOS) expect(share(kind)).toBeGreaterThan(0.03);
    expect(share("split")).toBeLessThan(0.07);
    expect(share("showdown")).toBeGreaterThan(0.35);
  });

  it("ends in a tie about as often as a real game does", () => {
    const rng = createRng("tied");
    const tied = Array.from({ length: 200 }, (_, i) => playOut(dealHand(getVariant("nlhe"), 6, anyKind(rng), `tied:${i}`)).won).filter((won) => won.some((a, i) => won.slice(i + 1).some((b) => a.pot === b.pot)));
    expect(tied.length / 200).toBeLessThan(0.14);
  });
});

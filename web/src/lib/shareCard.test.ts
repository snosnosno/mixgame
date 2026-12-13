import { describe, expect, it } from "vitest";
import { fitSize, shareFileName, shareUrl } from "./shareCard";

describe("result picture", () => {
  it("shrinks long titles until they fit, but not below the minimum", () => {
    const wide = (chars: number) => (size: number) => chars * size;
    expect(fitSize(wide(5), 64, 900)).toBe(64);
    const s = fitSize(wide(20), 64, 900);
    expect(s * 20).toBeLessThanOrEqual(900);
    expect(s).toBeGreaterThan(40);
    expect(fitSize(wide(500), 64, 900)).toBe(28);
  });

  it("links to the drill, marked as a shared visit, with no seed or score", () => {
    expect(shareUrl("https://dealer-master.pages.dev", "/games/badugi/showdown/")).toBe("https://dealer-master.pages.dev/games/badugi/showdown/?ref=share");
    expect(shareFileName("2026-12-13")).toBe("dealer-master-2026-12-13.png");
  });
});

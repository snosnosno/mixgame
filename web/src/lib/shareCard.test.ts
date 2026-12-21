import { describe, expect, it } from "vitest";
import { certificateFileName, drawCertificate, wrapLines } from "./certificate";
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

describe("certificate picture", () => {
  const width = (s: string) => [...s].length * 10;
  it("wraps by words, or by characters when there are no spaces, within the line limit", () => {
    expect(wrapLines("aaa bbb ccc", width, 75)).toEqual(["aaa bbb", "ccc"]);
    expect(wrapLines("가나다라마바", width, 30)).toEqual(["가나다", "라마바"]);
    expect(wrapLines("a b c d e f", width, 10, 2)).toEqual(["a", "b c d e f"]);
    expect(wrapLines("short", width, 500)).toEqual(["short"]);
  });

  it("names the file by date and exam number", () => {
    expect(certificateFileName("K7MQ2XRA", "2026-12-21")).toBe("dealer-master-certificate-2026-12-21-K7MQ2XRA.png");
  });

  it("draws the name, score line and every fact", () => {
    const drawn: string[] = [];
    const ctx = new Proxy(
      { measureText: (s: string) => ({ width: [...s].length * 10 }), fillText: (s: string) => drawn.push(s), roundRect: () => {} },
      { get: (t, k) => (k in t ? t[k as keyof typeof t] : () => {}), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
    drawCertificate(ctx, { heading: "수료증", title: "모의 시험", name: "홍길동", body: "합격", facts: [{ label: "점수", value: "18/20" }, { label: "시험 번호", value: "K7MQ2XRA" }], note: "공인 자격이 아닙니다", site: "dealer-master.pages.dev" }, null);
    for (const s of ["수료증", "모의 시험", "홍길동", "합격", "점수", "18/20", "K7MQ2XRA", "공인 자격이 아닙니다", "dealer-master.pages.dev"]) expect(drawn).toContain(s);
  });
});

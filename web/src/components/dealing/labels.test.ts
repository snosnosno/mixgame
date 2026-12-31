import { describe, expect, it } from "vitest";
import { apart, type Box } from "@/components/dealing/labels";

const box = (x: number, y: number, w = 30, h = 15): Box => ({ x, y, w, h });
const clear = (a: Box, b: Box) => Math.abs(a.x - b.x) >= a.w + b.w || Math.abs(a.y - b.y) >= a.h + b.h;

describe("labels over the table", () => {
  it("come out from under the prompt and the buttons, and off one another", () => {
    const prompt = box(195, 30, 140, 20);
    const button = box(330, 780, 50, 22);
    const free = apart([box(140, 45), box(250, 50), box(330, 760), box(330, 735), box(60, 400, 90, 24), box(100, 410)], [prompt, button], 844);
    free.forEach((a, i) => {
      for (const b of [prompt, button, ...free.slice(i + 1)]) expect(clear(a, b)).toBe(true);
    });
  });

  it("of far seats go under the text when there is no room over it, but not far from their seat", () => {
    const prompt = box(180, 28, 140, 20);
    const [name] = apart([{ ...box(95, 14), way: -1 }], [prompt], 640);
    expect(clear(name, prompt)).toBe(true);
    expect(name.y).toBeGreaterThan(prompt.y);
    const warnings = box(180, 90, 140, 90);
    expect(apart([{ ...box(95, 20), way: -1 }], [warnings], 640)[0].y).toBe(20);
  });

  it("stay where they are when nothing is in the way, or when there is no room", () => {
    const at = [box(50, 50), box(150, 50)];
    expect(apart(at, [box(300, 50)], 800)).toEqual(at);
    expect(apart([box(50, 20)], [box(50, 20, 100, 20)], 50)).toEqual([box(50, 20)]);
  });
});

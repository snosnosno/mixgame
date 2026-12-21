import { describe, expect, it } from "vitest";
import { fill } from "./fill";

describe("message placeholders", () => {
  it("fills every placeholder, numbers included, and leaves no 'undefined'", () => {
    expect(fill("{n}문제 중 {right}문제", { n: 20, right: 16 })).toBe("20문제 중 16문제");
    expect(fill("{a}-{a}", { a: "x" })).toBe("x-x");
    expect(fill("{zero}", { zero: 0 })).toBe("0");
    expect(fill("hi {missing}", {})).toBe("hi ");
    expect(fill("no braces", { n: 1 })).toBe("no braces");
  });
});

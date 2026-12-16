import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();

async function load(unit: string, credits = "") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_REWARDED_AD_UNIT", unit);
  vi.stubEnv("NEXT_PUBLIC_CREDITS_ENABLED", credits);
  return import("./gate");
}

describe("ad gate", () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is due after every third finished game", async () => {
    const g = await load("/1/x");
    for (let i = 0; i < 2; i++) g.countGame();
    expect(g.adDue(false)).toBe(false);
    g.countGame();
    expect(g.adDue(false)).toBe(true);
    g.resetGames();
    expect(g.adDue(false)).toBe(false);
  });
  it("never comes up without an ad unit", async () => {
    store.set("mixgame-ad-games", "9");
    expect((await load("")).adDue(false)).toBe(false);
  });
  it("counts games and comes up for free players with credits on", async () => {
    const g = await load("/1/x", "1");
    for (let i = 0; i < 3; i++) g.countGame();
    expect(g.adDue(false)).toBe(true);
  });
  it("ad-free players never get the gate", async () => {
    const g = await load("/1/x", "1");
    for (let i = 0; i < 3; i++) g.countGame();
    expect(g.adDue(true)).toBe(false);
    expect(g.adDue(false)).toBe(true);
  });
  it("lets the player go on when storage is blocked or broken", async () => {
    const g = await load("/1/x");
    store.set(g.AD_GAMES_KEY, "abc");
    expect(g.adDue(false)).toBe(false);
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(() => g.countGame()).not.toThrow();
    expect(g.adDue(false)).toBe(false);
  });
});

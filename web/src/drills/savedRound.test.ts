import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { VARIANTS } from "@/poker/variants/registry";
import { DRILL_UI } from "@/components/drills/index";
import { drillFor, playableDrills } from "./registry";
import { KEPT_MS, pack, replay, unpack, type SavedRound } from "./savedRound";

const setup = { players: 4, bigBlind: null, untimed: false, remaining: 31 };
const round: SavedRound = { seed: "abc", at: 1000, answers: [{ a: { value: 300 }, right: true }, { a: { value: null }, right: false }], setup };

describe("an unfinished round on the device", () => {
  it("comes back as it was saved", () => {
    expect(unpack(pack(round), 2000)).toEqual(round);
    const exam = { seed: "K7MQ2XRA", at: 1000, answers: [] };
    expect(unpack(pack(exam), 2000)).toEqual(exam);
    expect(unpack(pack({ ...round, setup: { ...setup, sd: "10" } }), 2000)?.setup?.sd).toBe("10");
    expect(unpack(pack({ seed: "2026-12-06", at: 1000, answers: [], ms: 61_000 }), 2000)).toEqual({ seed: "2026-12-06", at: 1000, answers: [], ms: 61_000 });
    expect(unpack(pack({ seed: "2026-12-06", at: 1000, answers: [], ms: -5 }), 2000)).toEqual({ seed: "2026-12-06", at: 1000, answers: [] });
  });

  it("is let go when it is old, broken or of another app version", () => {
    expect(unpack(pack(round), 1000 + KEPT_MS)).toBeNull();
    for (const bad of [null, "", "{", "[]", "1", pack(round).replace('"v":1', '"v":0'), pack({ ...round, seed: 3 as never }), pack({ ...round, answers: [null as never] }), pack({ ...round, setup: { ...setup, players: -1 } }), pack({ ...round, setup: { ...setup, remaining: NaN } })]) expect(unpack(bad, 2000)).toBeNull();
  });

  it("is not offered when a question is judged otherwise now, or cannot take the answer", () => {
    const deal = (i: number) => ({ n: i + 1, a: null as unknown });
    const even = (p: { n: number; a: unknown }) => p.a === p.n;
    expect(replay([{ a: 1, right: true }, { a: 5, right: false }], deal, even)).toEqual([{ n: 1, a: 1 }, { n: 2, a: 5 }]);
    expect(replay([{ a: 1, right: false }], deal, even)).toBeNull();
    expect(replay([{ a: 1, right: true }], () => { throw new Error("no such question"); }, even)).toBeNull();
  });
});

describe("the same questions are dealt again in every drill", () => {
  for (const spec of VARIANTS)
    for (const drill of playableDrills(spec))
      it(`${spec.id}/${drill}`, () => {
        const def = drillFor(spec, drill)!;
        const deal = () => def.generate(spec, createRng("resume:3"), { players: Math.max(4, def.playerRange(spec)[0]), rules: APT_HOUSE_RULES });
        const [q, again] = [deal(), deal()];
        expect(again).toEqual(q);
        // What an answer is made of survives being written down.
        const a = DRILL_UI[drill]!.begin(q);
        expect(JSON.parse(JSON.stringify(a))).toEqual(a);
      });
});

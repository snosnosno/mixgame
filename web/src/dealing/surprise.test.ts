import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { minRaiseTo } from "@/poker/betting/noLimit";
import { choices } from "./choices";
import { expectedAction, perform, type DealState } from "./deal";
import { DEALT, type Dealt } from "./games";
import { pack, unpack } from "./saved";
import { dealHand, playOut, SCENARIOS } from "./scenario";
import { asReal, ruleOptions, spoken, surprisesIn } from "./surprise";

function states(start: DealState): DealState[] {
  const all = [start];
  for (let a = expectedAction(start); a; a = expectedAction(all.at(-1)!)) {
    const { state, mistake, skipped } = perform(all.at(-1)!, a);
    expect([mistake, skipped]).toEqual([null, undefined]);
    all.push(state);
  }
  return all;
}
const hands = (game: Dealt, n: number) => SCENARIOS.flatMap((kind) => Array.from({ length: n }, (_, i) => dealHand(getVariant(game), 5, kind, `odd:${i}`)));
/** One of each kind that can come up in each hand. */
const all = DEALT.flatMap((game) => hands(game, 2).flatMap((hand) => surprisesIn(hand).map((list) => ({ hand, start: { ...hand, real: true, surprise: list[list.length >> 1] } }))));
const at = (step: "rule" | "early") => all.flatMap(({ start }) => (start.surprise.kind === (step === "rule" ? "silent" : "early") ? [states(start).find((s) => s.step === step)!] : []));

describe("players who do not keep to the rules", () => {
  it("each comes up once in the hand, which goes on and ends as without it unless a raise is smaller", () => {
    for (const { hand, start } of all) {
      const seen = states(start);
      expect(seen.filter((s) => s.step === "rule" || s.step === "early")).toHaveLength(1);
      if (start.surprise.kind === "silent" && start.surprise.to > start.surprise.put) continue;
      const [end, plain] = [seen.at(-1)!, playOut(hand)];
      expect([end.stacks, end.won, end.turns, end.surprise]).toEqual([plain.stacks, plain.won, plain.turns, null]);
    }
    for (const step of ["rule", "early"] as const) expect(at(step).length).toBeGreaterThan(20);
  });

  it("silent chips: at least half a raise over the call is a raise, made up to the minimum; less is a call (TDA 45 to 47)", () => {
    const seen = { call: 0, whole: 0, filled: 0 };
    for (const s of at("rule")) {
      const { put } = s.surprise as { put: number };
      const { currentBet: call } = s.table.round;
      const least = minRaiseTo(s.table.round);
      const right = expectedAction(s) as { as: string; to: number };
      expect(put).toBeGreaterThan(call);
      if (right.as === "raise") expect([2 * (put - call) >= least - call, right.to]).toEqual([true, Math.max(put, least)]);
      else expect(right.to).toBe(call);
      seen[right.as === "call" ? "call" : right.to === put ? "whole" : "filled"]++;
      const options = ruleOptions(s);
      expect(options).toHaveLength(3);
      expect(options.filter((o) => o.as === right.as && o.to === right.to)).toHaveLength(1);
      for (const o of options) {
        const r = perform(s, { type: "rule", seat: s.turn!, ...o });
        if (o.as === right.as && o.to === right.to) expect(r.state.front[s.turn!]).toBe(right.to);
        else expect(r).toEqual({ state: s, mistake: "wrongRule" });
      }
      expect(choices(s)).toEqual([]);
    }
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(3);
  });

  it("words out of turn: pointing at that player is wrong; they hold only when the bet has not changed (TDA 55)", () => {
    let [held, free] = [0, 0];
    for (const { start } of all) {
      const x = start.surprise;
      if (x.kind !== "early") continue;
      const seen = states(start);
      const first = seen.find((s) => s.step === "bet" && s.turns === x.turn)!;
      expect(spoken(first)).toEqual(x);
      expect(perform(first, { type: "point", seat: x.seat }).mistake).toMatch(/^wrong(Turn|First)$/);
      const asked = seen.find((s) => s.step === "early")!;
      const same = asked.table.round.currentBet === first.table.round.currentBet;
      if (same) held++;
      else free++;
      expect(expectedAction(asked)).toEqual({ type: "early", seat: x.seat, stands: same });
      expect(perform(asked, { type: "early", seat: x.seat, stands: !same })).toEqual({ state: asked, mistake: "wrongEarly" });
      const { state } = perform(asked, { type: "early", seat: x.seat, stands: same });
      if (same) expect(state.street.at(-1)?.kind ?? x.said).toBe(x.said);
      expect(spoken(state)).toBeNull();
    }
    expect(held).toBeGreaterThan(10);
    expect(free).toBeGreaterThan(10);
  });

  it("comes up in about one real hand in three, always the same for the same hand, and is kept with it", () => {
    const many = Array.from({ length: 120 }, (_, i) => dealHand(getVariant("nlhe"), 6, "showdown", `often:${i}`));
    const with1 = many.map((h) => asReal(h)).filter((h) => h.surprise);
    expect(with1.length / many.length).toBeGreaterThan(0.2);
    expect(with1.length / many.length).toBeLessThan(0.45);
    expect(many.map((h) => asReal(h))).toEqual(many.map((h) => asReal(h)));
    const s = with1[0];
    expect(unpack(pack({ game: "nlhe", kind: "any", state: s, notes: [], ms: 0 }))).toMatchObject({ state: { surprise: s.surprise } });
    expect(many.every((h) => h.surprise === null)).toBe(true);
  });
});

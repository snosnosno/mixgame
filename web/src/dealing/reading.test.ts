import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { live } from "./betting";
import { choices } from "./choices";
import { expectedAction, perform, undone, type DealState } from "./deal";
import { DEALT, type Dealt } from "./games";
import { inMiddle } from "./handSpots";
import { nameOf, readings, readOptions } from "./reading";
import { stageOf } from "./report";
import { pack, unpack } from "./saved";
import { dealHand, SCENARIOS } from "./scenario";
import { faceUp } from "./stud";
import { handTitle } from "@/poker/eval/describe";
import { wins } from "./winners";
import { tied } from "./cut";
import { lowPile, rulesOf, secondPile, sideOf } from "./showdown";

function states(start: DealState): DealState[] {
  const all = [start];
  for (let a = expectedAction(start); a; a = expectedAction(all.at(-1)!)) {
    const { state, mistake, skipped } = perform(all.at(-1)!, a);
    expect([mistake, skipped]).toEqual([null, undefined]);
    all.push(state);
  }
  return all;
}
const hands = (game: Dealt, n = 3) => SCENARIOS.flatMap((kind) => Array.from({ length: n }, (_, i) => ({ ...dealHand(getVariant(game), 5, kind, `read:${i}`), real: true })));
const all = DEALT.flatMap((game) => hands(game).map(states));
const at = (step: string) => all.flatMap((h) => h.filter((s) => s.step === step));

describe("the showdown at a real table", () => {
  it("has the best hands read and the losers mucked, whenever hands are shown down, and only then", () => {
    for (const h of all) {
      const end = h.at(-1)!;
      const down = live(end.table).length > 1;
      expect(h.filter((s) => s.step === "read")).toHaveLength(down ? readings(end).length : 0);
      const winners = new Set(end.won.map((w) => w.seat));
      expect([...end.killed].sort()).toEqual(down ? live(end.table).filter((i) => !winners.has(i)).sort() : []);
    }
    expect(at("kill").length).toBeGreaterThan(100);
  });

  it("calls the hand by which the pot is won", () => {
    for (const h of all) {
      const end = h.at(-1)!;
      if (live(end.table).length < 2) continue;
      const said = h.filter((s) => s.step === "read").map((s) => (expectedAction(s) as { name: string }).name);
      const rules = rulesOf(end.spec);
      for (const w of wins(end).filter((w) => w.pot === 0)) {
        if (w.hand) expect(said).toContain(handTitle((rules.high ?? rules.low)!, w.hand, "en"));
        if (w.low) expect(said).toContain(handTitle(rules.low!, w.low, "en"));
        if (w.noLow && rules.high && rules.low) expect(said).toContain("");
      }
    }
  });

  it("offers four names, the right one once and not always at the same place", () => {
    const places = [0, 0, 0, 0];
    for (const s of at("read")) {
      const names = readOptions(s).map(nameOf);
      expect(names, `${s.spec.id} ${JSON.stringify(readings(s)[s.reads])}`).toHaveLength(4);
      expect(new Set(names).size).toBe(4);
      expect(names).toEqual(readOptions(s).map(nameOf));
      const { name } = expectedAction(s) as { name: string };
      places[names.indexOf(name)]++;
      for (const n of names) if (n !== name) expect(perform(s, { type: "read", name: n })).toEqual({ state: s, mistake: "wrongRead" });
    }
    const sum = places.reduce((a, b) => a + b, 0);
    for (const n of places) expect(Math.abs(n / sum - 0.25)).toBeLessThan(0.08);
  });

  it("takes the losers in any order, and never a hand that gets chips", () => {
    for (const s of at("kill")) {
      expect(stageOf(s)).toBe("showdown");
      for (const seat of live(s.table).filter((i) => !s.killed.includes(i))) {
        const r = perform(s, { type: "muck", seat });
        if (!s.beaten.includes(seat)) expect(r).toEqual({ state: s, mistake: "killWinner" });
        else {
          expect(r.mistake).toBeNull();
          expect(inMiddle(r.state, seat)).toBe(false);
          expect(faceUp(r.state, seat, 0)).toBe(false);
        }
      }
      const right = choices(s).filter(({ action }) => JSON.stringify(action) === JSON.stringify(expectedAction(s)));
      expect(right).toHaveLength(1);
    }
  });

  it("can be put off: the pot goes ahead as a mistake, and the losers can be mucked after all", () => {
    let later = 0;
    for (const s of at("read").filter((s) => s.reads === 0 && s.beaten.length > 0)) {
      const unread = perform(s, { type: "pass" });
      expect([unread.state.step, unread.skipped]).toEqual(["kill", ["read"]]);
      const early = perform(s, { type: "muck", seat: s.beaten[0] });
      expect([early.mistake, early.skipped, early.state.killed]).toEqual([null, ["read"], [s.beaten[0]]]);
      const { state, skipped } = perform(unread.state, { type: "pass" });
      expect(skipped).toEqual(["kill"]);
      expect(undone(state).filter((u) => u.chore === "kill").map((u) => u.seat)).toEqual(s.beaten);
      const push = expectedAction(state)!;
      const pushed = perform(unread.state, push);
      expect([pushed.mistake, pushed.skipped]).toEqual([null, ["kill"]]);
      const mucked = perform(state, { type: "muck", seat: s.beaten[0] });
      expect([mucked.mistake, mucked.skipped, mucked.state.step]).toEqual([null, undefined, state.step]);
      expect(states(state).at(-1)!.stacks).toEqual(states(s).at(-1)!.stacks);
      later++;
    }
    expect(later).toBeGreaterThan(50);
  });

  it("does not give away how the pot will be cut", () => {
    for (const s of [...at("read"), ...at("kill")]) expect([lowPile(s), secondPile(s), sideOf(s, s.pots.length - 1, "pot"), tied(s)]).toEqual([0, 0, {}, null]);
  });

  it("is kept with the hand", () => {
    const s = all.flat().find((x) => x.spec.id === "nlhe" && x.step === "kill")!;
    expect(unpack(pack({ game: "nlhe", kind: "any", state: s, notes: [], ms: 0 }))).toMatchObject({ state: { step: "kill", beaten: s.beaten } });
  });
});

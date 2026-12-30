import { describe, expect, it } from "vitest";
import { expectedAction, mayShow, maySum, perform, rightPots, type DealState } from "./deal";
import { betChips, chipsIn, moveChips, potWork, wrongPots, type BetChip } from "./potWork";
import { dealHand } from "./scenario";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);
/** Every state where the pots can be worked out at once, over many hands. */
const all: DealState[] = [];
let sideHands = 0;
for (let players = 3; players <= 8; players++)
  for (let n = 0; n < 6; n++) {
    let s = dealHand(HOLDEM, players, "sidePot", `pots:${players}:${n}`);
    let seen = false;
    for (let a = expectedAction(s); a; a = expectedAction(s)) {
      if (maySum(s)) all.push(s);
      seen ||= s.step === "pots";
      s = perform(s, a).state;
    }
    sideHands += Number(seen);
  }
const right = rightPots;
/** Everything in the last pot and still in front of the players. */
const middle = (s: DealState) => s.pots.at(-1)! + sum(s.front);

describe("making the pots", () => {
  it("every side pot hand asks for it, and no other hand does", () => {
    expect(sideHands).toBe(36);
    for (const kind of ["showdown", "allFold", "allIn", "split"] as const)
      for (let n = 0; n < 4; n++) {
        let s = dealHand(HOLDEM, 6, kind, `none:${n}`);
        for (let a = expectedAction(s); a; a = expectedAction(s)) {
          if (kind !== "allFold") expect(s.step).not.toBe("pots");
          s = perform(s, a).state;
        }
      }
  });

  it("worked out at once: the right amounts put everything in; anything else changes nothing", () => {
    for (const s of all) {
      const amounts = right(s);
      expect(amounts.length).toBeGreaterThan(1);
      expect(sum(amounts)).toBe(middle(s));
      expect(perform(s, { type: "pots", amounts: [amounts[0] + 100, amounts[1] - 100, ...amounts.slice(2)] })).toEqual({ state: s, mistake: "wrongPots" });
      expect(perform(s, { type: "pots", amounts: [sum(amounts)] }).mistake).toBe("wrongPots");
      // The shortest all-in is for the dealer to find. Once the bets are cut to it, only pulling them in is left, which can be left out.
      if (!s.cut) for (const a of [{ type: "card", to: "burn" }, { type: "point", seat: 0 }] as const) expect(perform(s, a).mistake).toBe("potsFirst");
      const next = perform(s, { type: "pots", amounts }).state;
      expect(next.pots).toEqual([...s.pots.slice(0, -1), ...amounts]);
      expect(sum(next.front)).toBe(0);
      expect(next.step).not.toBe("pots");
    }
  });

  it("shows what each player bet on this round, folded chips too, and what was in the pot before", () => {
    expect(all.some((s) => potWork(s).bets.some((b) => b.folded))).toBe(true);
    expect(all.some((s) => potWork(s).base > 0)).toBe(true);
    for (const s of all) {
      const { base, bets } = potWork(s);
      expect(base).toBeGreaterThanOrEqual(0);
      expect(base + sum(bets.map((b) => b.amount))).toBe(middle(s));
    }
  });

  it("the chips of every bet can make every pot exactly", () => {
    for (const s of all) {
      const { base, bets, layers } = potWork(s);
      let chips = betChips(bets, layers);
      for (const b of bets) expect(sum(chips.filter((c) => c.seat === b.seat).map((c) => c.value))).toBe(b.amount);
      layers.forEach((parts, k) =>
        parts.forEach((amount, seat) => {
          let left = amount;
          for (const value of [500_000, 100_000, 25_000, 5000, 1000, 500, 100]) {
            const n = Math.min(Math.floor(left / value), chips.filter((c) => c.seat === seat && c.pot === null && c.value === value).length);
            chips = moveChips(chips, { seat }, value, n, k);
            left -= n * value;
          }
          expect(left).toBe(0);
        }),
      );
      expect(chips.every((c) => c.pot !== null)).toBe(true);
      expect(layers.map((_, k) => chipsIn(chips, k) + (k === 0 ? base : 0))).toEqual(right(s));
    }
  });
});

describe("making the pots on the table", () => {
  const steps = (start: DealState, stop: (s: DealState) => boolean) => {
    let s = start;
    while (!stop(s)) s = perform(s, expectedAction(s)!).state;
    return s;
  };

  it("cut to the shortest all-in, one pot after the other: the same as worked out", () => {
    let folded = 0;
    for (const s of all) {
      const made = steps(s, (h) => h.step !== "pots");
      expect(made).toEqual(perform(s, { type: "pots", amounts: right(s) }).state);
      folded += Number(s.table.seats.some((t, i) => t.folded && t.committed > 0 && s.front[i] === 0));
    }
    expect(folded).toBeGreaterThan(0);
  });

  it("only the shortest all-in is matched; every bet is cut to it, and nothing goes in uncut", () => {
    let cuts = 0;
    for (const s of all) {
      if (s.cut) continue;
      cuts++;
      const out = s.front.flatMap((f, i) => (f > 0 ? [i] : []));
      // A fold that ended the betting leaves its chips out: they are cut too, but it is an all-in the others are matched to.
      const least = Math.min(...out.filter((i) => !s.table.seats[i].folded).map((i) => s.front[i]));
      for (const seat of out) {
        const r = perform(s, { type: "match", seat });
        expect(r.mistake).toBe(s.front[seat] === least && !s.table.seats[seat].folded ? null : "notShortest");
        if (!r.mistake) expect(r.state.cut).toEqual(s.front.map((f) => Math.min(f, least)));
      }
      expect(perform(s, { type: "collect", seats: out })).toEqual({ state: s, mistake: "matchFirst" });
      for (const [seat, f] of s.front.entries()) if (f === 0) expect(perform(s, { type: "match", seat }).mistake).toBe("notShortest");
    }
    expect(cuts).toBeGreaterThan(10);
  });

  it("pulling the shortest all-in in first cuts the others by itself, and the bets go in one by one in any order", () => {
    for (const start of all.filter((h) => !h.cut)) {
      const seat = start.front.indexOf(Math.min(...start.front.filter((f) => f > 0)));
      let s = perform(start, { type: "collect", seats: [seat] }).state;
      expect(s.front[seat]).toBe(0);
      while (s.step === "pots") {
        const a = expectedAction(s)!;
        const before = middle(s) + sum(s.pots.slice(0, -1));
        s = perform(s, a.type === "collect" ? { ...a, seats: a.seats.slice(-1) } : a).state;
        expect(middle(s) + sum(s.pots.slice(0, -1))).toBe(before);
      }
      expect(s.pots).toEqual([...start.pots.slice(0, -1), ...right(start)]);
    }
  });

  it("the shortest all-in pulled in, then the hands shown with the rest still out: the hand can always go on", () => {
    let seen = 0;
    for (const game of ["nlhe", "badugi", "27sd"] as const)
      for (const players of [4, 5, 6])
        for (let i = 0; i < 25; i++) {
          let s = dealHand(getVariant(game), players, "sidePot", `rp${i}`);
          for (let a = expectedAction(s); a && !(a.type === "match" && mayShow(s)); a = expectedAction(s)) s = perform(s, a).state;
          const first = expectedAction(s);
          if (first?.type !== "match") continue;
          s = perform(s, { type: "collect", seats: [first.seat] }).state;
          while (mayShow(s)) {
            const seat = s.shown.findIndex((v, k) => !v && !perform(s, { type: "show", seat: k }).mistake);
            if (seat < 0) break;
            s = perform(s, { type: "show", seat }).state;
          }
          if (s.step === "pots") seen++;
          for (let a = expectedAction(s); a; a = expectedAction(s)) {
            const { state, mistake } = perform(s, a);
            expect(mistake, `${game} ${players} ${i} ${JSON.stringify(a)}`).toBeNull();
            s = state;
          }
          expect(s.step).toBe("done");
        }
    expect(seen).toBeGreaterThan(5);
  });

  it("folded chips pulled in alone do not cut the bets: the shortest all-in is still to be found", () => {
    let seen = 0;
    for (const first of all) {
      const folded = first.front.flatMap((f, i) => (f > 0 && first.table.seats[i].folded ? [i] : []));
      if (first.cut || folded.length === 0) continue;
      const { state, mistake } = perform(first, { type: "collect", seats: [folded[0]] });
      if (mistake) continue;
      seen++;
      expect(state.cut).toBeNull();
      expect(expectedAction(state)).toEqual(expectedAction(first));
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("once a pot is made the rest is not worked out any more", () => {
    const s = steps(all.find((h) => right(h).length > 1 && !h.cut)!, (h) => h.pots.length > 1);
    expect(maySum(s)).toBe(false);
    expect(perform(s, { type: "pots", amounts: right(s) }).mistake).not.toBeNull();
  });
});

describe("moving chips", () => {
  const chips: BetChip[] = [0, 0, 1].map((seat) => ({ seat, value: 100, pot: null }));

  it("go from a bet to a pot, and the last ones moved come back first", () => {
    const one = moveChips(moveChips(chips, { seat: 1 }, 100, 1, 0), { seat: 0 }, 100, 1, 0);
    expect(chipsIn(one, 0)).toBe(200);
    const back = moveChips(one, { pot: 0 }, 100, 1, null);
    expect(back.filter((c) => c.pot === 0).map((c) => c.seat)).toEqual([1]);
    expect(moveChips(chips, { seat: 0 }, 100, 9, 1).filter((c) => c.pot === 1)).toHaveLength(2);
    expect(chips.every((c) => c.pot === null)).toBe(true);
  });

  it("names the pots that are wrong", () => {
    expect(wrongPots([300, 200, 100], [300, 100, 200])).toEqual([1, 2]);
    expect(wrongPots([300], [300])).toEqual([]);
  });
});

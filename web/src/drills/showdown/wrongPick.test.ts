import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { showdown } from "@/poker/showdown";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { confirmPicks, generateShowdown, pickSeat, showdownDrill, startAttempt, type ShowdownQuestion } from "./showdown";
import { missedWinners, wrongPicks } from "./wrongPick";

const card = (c: string) => c.replace("T", "10").replace(/[shdc]$/, (x) => x.toUpperCase());
function question(variant: string, handCodes: string[][], boardCodes: string[]): ShowdownQuestion {
  const [hands, board] = [handCodes.map((h) => h.map(card)), boardCodes.map(card)];
  return { variant, hands, board, result: showdown(getVariant(variant), { hands, board }) };
}
const give = (q: ShowdownQuestion, ...halves: number[][]) => halves.reduce((a, seats) => confirmPicks(q, seats.reduce((x, s) => pickSeat(q, x, s), a)), startAttempt(q));

describe("why the picked hand does not win", () => {
  it("another kind of hand, and the rank that decides", () => {
    const q = question("nlhe", [["Ks", "Kd"], ["Qs", "Qd"], ["As", "7c"]], ["7h", "2c", "9d", "Jh", "3s"]);
    expect(wrongPicks(q, give(q, [1]), 0, "ko")).toMatchObject([{ seat: 1, why: { kind: "rank", winner: "K", loser: "Q" } }]);
    const two = question("nlhe", [["7s", "2d"], ["Qs", "Qd"]], ["7h", "2c", "9d", "Jh", "3s"]);
    expect(wrongPicks(two, give(two, [1]), 0, "ko")).toMatchObject([{ seat: 1, why: { kind: "category", winner: "투페어", loser: "원페어" } }]);
    expect(wrongPicks(two, give(two, [0]), 0, "ko")).toEqual([]);
    const straights = question("nlhe", [["Ts", "9d"], ["5s", "4d"]], ["8h", "7c", "6d", "Kh", "2s"]);
    expect(wrongPicks(straights, give(straights, [1]), 0, "ko")).toMatchObject([{ why: { kind: "rank", name: "스트레이트", winner: "10", loser: "8" } }]);
  });

  it("omaha: a flush with one hole card is no flush", () => {
    const q = question("plo", [["As", "Kd", "Qc", "2h"], ["9h", "9d", "3c", "4d"]], ["5s", "9s", "Js", "7s", "Kh"]);
    const [p] = wrongPicks(q, give(q, [0]), 0, "ko");
    expect(p.why).toMatchObject({ kind: "notTwoHole", hole: 1, board: 4 });
    expect((p.why as { hand: string }).hand).toContain("플러시");
    expect(p.hand).toContain("원페어");
  });

  it("omaha low: two low hole cards are needed, and no low at all", () => {
    const q = question("plo8", [["Ah", "Kd", "Kc", "Qh"], ["2h", "3d", "Jc", "Jd"]], ["4s", "5s", "6d", "8c", "Ts"]);
    expect(wrongPicks(q, give(q, [0], [0]), 1, "ko")[0]).toMatchObject({ hand: null, why: { kind: "notTwoHole", hole: 1, board: 4 } });
    const none = question("stud8", [["Kh", "Kd", "Kc", "Qh", "Qd", "2c", "3c"], ["Ah", "2h", "3d", "4c", "7d", "Jc", "Jd"]], []);
    expect(wrongPicks(none, give(none, [0], [0]), 1, "ko")[0].why).toEqual({ kind: "noLow" });
  });

  it("a split with one winner left out", () => {
    const q = question("nlhe", [["As", "2d"], ["Ad", "3c"], ["Qs", "Jd"]], ["Ah", "Kc", "Kd", "9h", "8s"]);
    expect(missedWinners(q, give(q, [0]), 0)).toEqual([1]);
    expect(missedWinners(q, give(q, [2]), 0)).toEqual([]);
    expect(missedWinners(q, give(q, [0, 1]), 0)).toEqual([]);
  });

  it("every wrong pick of every game has a reason that agrees with the ruling", () => {
    for (const spec of VARIANTS.filter((v) => showdownDrill.supports(v)))
      for (let n = 0; n < 12; n++) {
        const q = generateShowdown(spec, createRng(`${spec.id}:${n}`), { players: 4 });
        q.result.sides.forEach((side, half) => {
          for (let seat = 0; seat < 4; seat++) {
            const [p] = wrongPicks(q, give(q, ...q.result.sides.map(() => [seat])), half, "ko");
            expect(!p).toBe(side.winners.includes(seat));
            if (!p) continue;
            if (p.why.kind === "notTwoHole") expect(p.why.hole).not.toBe(2);
            if (p.why.kind === "notTwoHole") expect(spec.use).toBe("omaha");
            if (p.why.kind === "noLow") expect(p.hand).toBeNull();
            if (p.why.kind === "rank") expect("23456789TJQKA".indexOf(p.why.winner.replace("10", "T"))).toBeGreaterThan("23456789TJQKA".indexOf(p.why.loser.replace("10", "T")));
            if (p.why.kind === "category") expect(p.why.winner).not.toBe(p.why.loser);
            if (p.why.kind === "low") expect(p.why.why.kind).toMatch(/card|shape/);
            if (p.hand && side.best) expect(compareScore(side.best.score, side.perPlayer[seat]!.score)).toBeGreaterThan(0);
          }
        });
      }
  });
});

import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { buildPots } from "@/poker/betting/sidePots";
import { showdown } from "@/poker/showdown";
import { getVariant } from "@/poker/variants/registry";
import { worth } from "../payout/payout";
import { confirmPicks, declareNoWinner, isDone as winnersDone, pickSeat, type ShowdownQuestion } from "../showdown/showdown";
import type { SidePotQuestion, SPRole } from "../sidePot/sidePot";
import { advance, allInHandMarks, allInHandPoints, buildAllInHand, canChoosePot, choosePot, generateAllInHand, isSplit, potAt, startAllInHand, stepAnswered, type AllInHandAnswer, type AllInHandQuestion } from "./allInHand";

const GAMES = ["nlhe", "plo", "plo8"];
const deal = (game: string, players: number, n: number) => generateAllInHand(getVariant(game), createRng(`ah-${game}-${players}:${n}`), { players });
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);

const betsOf = (seats: [number, SPRole][]): SidePotQuestion => ({
  variant: "nlhe",
  players: seats.length,
  seats: seats.map(([amount, role]) => ({ amount, role })),
  result: buildPots(seats.map(([amount, role]) => ({ amount, folded: role === "fold" }))),
});

/** The design's example (§3): seats 1 and 3 hold A-K, seat 2 queens; seat 4 folded. */
function example(): AllInHandQuestion {
  const hands = [["AH", "KD"], ["QH", "QD"], ["AC", "KC"], ["7H", "6D"]];
  const board = ["KS", "9D", "4C", "9S", "2H"];
  const cards: ShowdownQuestion = { variant: "nlhe", hands, board, result: showdown(getVariant("nlhe"), { hands, board }) };
  return buildAllInHand(betsOf([[3000, "allIn"], [10000, "bet"], [7000, "allIn"], [1000, "fold"]]), 3, cards);
}

interface Slips {
  amount?: boolean;
  eligible?: boolean;
  swap?: boolean;
  winner?: boolean;
  chips?: boolean;
}

/** Plays a hand to the end, right but for the slips asked for. */
function play(q: AllInHandQuestion, slip: Slips = {}, order: number[] = []): AllInHandAnswer {
  const pots = q.bets.result.pots;
  const rows = pots.map((p, k) => ({
    amount: String(p.amount + (slip.amount && k === 0 ? 100 : 0)),
    eligible: slip.swap ? pots[pots.length - 1 - k].eligible : slip.eligible && k === 0 ? p.eligible.slice(1) : p.eligible,
  }));
  let a: AllInHandAnswer = { ...startAllInHand(q), pots: { rows, submitted: true } };
  a = advance(q, a);
  let slipped = false;
  const left = [...order];
  while (a.stage === "award") {
    if (left.length && canChoosePot(q, a)) a = choosePot(q, a, left.shift()!);
    const k = potAt(a);
    const s = q.showdowns[k];
    let { winners, payout } = a.awards[k];
    if (payout) {
      const values = q.payouts[k].winners.map((w, i) => String(q.payouts[k].split.amounts[w] + (slip.chips && i === 0 ? 100 : 0)));
      payout = { values, submitted: true };
    }
    while (!winnersDone(s, winners)) {
      const right = s.result.sides[winners.stage].winners;
      const wrong = slip.winner && !slipped;
      slipped = true;
      if (wrong) winners = confirmPicks(s, pickSeat(s, winners, s.hands.findIndex((_, seat) => !right.includes(seat))));
      else winners = right.length ? confirmPicks(s, right.reduce((x, seat) => pickSeat(s, x, seat), winners)) : declareNoWinner(s, winners);
    }
    a = { ...a, awards: a.awards.map((w, i) => (i === k ? { ...w, winners, payout } : w)) };
    expect(stepAnswered(q, a)).toBe(true);
    a = advance(q, a);
  }
  expect(a.stage).toBe("settle");
  return advance(q, a);
}

describe("all-in hand: dealing", () => {
  for (const game of GAMES)
    it(`${game}: chips add up, only eligible seats are paid, and each pot is judged among its own players`, () => {
      const spec = getVariant(game);
      let different = 0;
      let split = 0;
      for (let players = 3; players <= 6; players++)
        for (let n = 0; n < 60; n++) {
          const q = deal(game, players, n);
          const { pots } = q.bets.result;
          expect(pots.length).toBeGreaterThanOrEqual(2);
          expect(pots.length).toBeLessThanOrEqual(3);
          expect(sum(q.finals)).toBe(sum(q.bets.seats.map((s) => s.amount)));
          pots.forEach((p, k) => {
            const pay = q.payouts[k];
            expect(sum(pay.split.amounts)).toBe(p.amount);
            pay.winners.forEach((w) => expect(p.eligible).toContain(w));
            // The chips on the felt are the pot, four colours at most, with the odd chip among them.
            expect(worth(pay.stacks)).toBe(p.amount);
            expect(pay.stacks.length).toBeLessThanOrEqual(4);
            expect(pay.stacks.at(-1)!.denomination).toBe(100);
            // The same as a showdown with only these players in it.
            const alone = showdown(spec, { hands: p.eligible.map((s) => q.showdowns[k].hands[s]), board: q.showdowns[k].board });
            expect(q.showdowns[k].result.sides.map((s) => s.winners)).toEqual(alone.sides.map((s) => s.winners.map((w) => p.eligible[w])));
          });
          if (new Set(q.payouts.map((p) => p.winners.join())).size > 1) different++;
          if (pots.some((_, k) => isSplit(q, k))) split++;
        }
      expect(different / 240).toBeGreaterThan(0.6);
      expect(split / 240).toBeGreaterThan(0.35);
    });
});

describe("all-in hand: the design's example", () => {
  const q = example();

  it("main 10,000 split 1·3, side 8,000 to 3, 3,000 back to 2", () => {
    expect(q.bets.result.pots.map((p) => [p.amount, p.eligible])).toEqual([
      [10000, [0, 1, 2]],
      [8000, [1, 2]],
    ]);
    expect(q.bets.result.returned).toEqual({ seat: 1, amount: 3000 });
    expect(q.payouts.map((p) => p.winners)).toEqual([[0, 2], [2]]);
    expect(q.finals).toEqual([5000, 3000, 13000, 0]);
  });

  it("offers the last side pot first, then the main pot, cutting chips only where the pot is split", () => {
    let a = startAllInHand(q);
    expect(advance(q, a)).toBe(a); // not answered yet
    a = advance(q, { ...a, pots: { ...a.pots, submitted: true } });
    expect(potAt(a)).toBe(1);
    const win = (x: AllInHandAnswer, k: number, seats: number[]) => ({ ...x, awards: x.awards.map((w, i) => (i === k ? { ...w, winners: confirmPicks(q.showdowns[k], seats.reduce((y, s) => pickSeat(q.showdowns[k], y, s), w.winners)) } : w)) });
    a = advance(q, win(a, 1, [2]));
    expect(potAt(a)).toBe(0); // one winner: no chips to cut
    // A missed split still goes on to the cutting, from the right winners.
    a = advance(q, win(a, 0, [0]));
    expect(a.stage).toBe("award");
    expect(a.awards[0].payout).toEqual({ values: ["", ""], submitted: false });
    expect(stepAnswered(q, a)).toBe(false);
  });
});

describe("all-in hand: pots in any order", () => {
  const q = example();
  const awarding = advance(q, { ...startAllInHand(q), pots: { rows: [], submitted: true } });

  it("scores the same whichever pot goes first", () => {
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const game of GAMES)
      for (let n = 0; n < 20; n++) {
        const hand = deal(game, 5, n);
        const count = hand.payouts.length;
        for (const order of orders) expect(allInHandPoints(hand, play(hand, {}, order.filter((k) => k < count)))).toBe(4);
      }
  });

  it("the main pot can go first; the side pot is still to come, with its picks kept", () => {
    const picked = { ...awarding, awards: awarding.awards.map((w, k) => (k === 1 ? { ...w, winners: pickSeat(q.showdowns[1], w.winners, 2) } : w)) };
    const main = choosePot(q, picked, 0);
    expect(potAt(main)).toBe(0);
    expect(main.awards[1]).toEqual(picked.awards[1]);
    const done = { ...main, awards: main.awards.map((w, k) => (k === 0 ? { ...w, seen: true } : w)) };
    expect(potAt(done)).toBe(1);
    expect(choosePot(q, done, 0)).toBe(done); // already awarded
  });

  it("no other pot while a result shows or a pot is being cut", () => {
    const main = choosePot(q, awarding, 0);
    const won = { ...main, awards: main.awards.map((w, k) => (k === 0 ? { ...w, winners: confirmPicks(q.showdowns[0], [0, 2].reduce((x, s) => pickSeat(q.showdowns[0], x, s), w.winners)) } : w)) };
    expect(choosePot(q, won, 1)).toBe(won);
    const cutting = advance(q, won);
    expect(cutting.awards[0].payout).not.toBeNull();
    expect(choosePot(q, cutting, 1)).toBe(cutting);
  });
});

describe("all-in hand: scoring", () => {
  const q = example();
  it("all right is 4 points", () => {
    expect(play(q).stage).toBe("done");
    expect(allInHandPoints(q, play(q))).toBe(4);
    for (const game of GAMES) for (let n = 0; n < 20; n++) expect(allInHandPoints(deal(game, 5, n), play(deal(game, 5, n)))).toBe(4);
  });

  it("each slip costs its own point; a wrong winner costs the final chips too", () => {
    const all = { amounts: true, eligible: true, winners: true, chips: true };
    expect(allInHandMarks(q, play(q, { amount: true }))).toEqual({ ...all, amounts: false });
    expect(allInHandMarks(q, play(q, { eligible: true }))).toEqual({ ...all, eligible: false });
    expect(allInHandMarks(q, play(q, { chips: true }))).toEqual({ ...all, chips: false });
    expect(allInHandMarks(q, play(q, { winner: true }))).toEqual({ ...all, winners: false, chips: false });
  });

  it("right amounts and right groups in each other's pots: no point for the players", () => {
    expect(allInHandMarks(q, play(q, { swap: true }))).toEqual({ amounts: true, eligible: false, winners: true, chips: true });
  });

  it("a wrong amount in one pot does not hide players swapped into another", () => {
    const [main, side] = play(q).pots.rows;
    const rows = [
      { amount: main.amount, eligible: side.eligible },
      { amount: String(Number(side.amount) + 100), eligible: main.eligible },
    ];
    expect(allInHandMarks(q, { ...play(q), pots: { rows, submitted: true } })).toMatchObject({ amounts: false, eligible: false });
  });

  it("the order of the pots and blank rows do not matter; an extra or missing pot does", () => {
    const right = play(q);
    const rows = right.pots.rows;
    const withRows = (r: typeof rows) => allInHandMarks(q, { ...right, pots: { rows: r, submitted: true } });
    expect(withRows([...rows].reverse())).toMatchObject({ amounts: true, eligible: true });
    expect(withRows([...rows, { amount: "", eligible: [] }])).toMatchObject({ amounts: true, eligible: true });
    expect(withRows([...rows, { amount: "3000", eligible: [1] }])).toMatchObject({ amounts: false, eligible: false });
    expect(withRows(rows.slice(1))).toMatchObject({ amounts: false, eligible: false });
  });

  it("two pots of the same amount: each needs its own players", () => {
    // 4 × 1,500 = 6,000 and 3 × 2,000 = 6,000.
    const hands = [["AH", "KD"], ["QH", "QD"], ["AC", "KC"], ["7H", "6D"]];
    const board = ["KS", "9D", "4C", "9S", "2H"];
    const cards: ShowdownQuestion = { variant: "nlhe", hands, board, result: showdown(getVariant("nlhe"), { hands, board }) };
    const same = buildAllInHand(betsOf([[1500, "allIn"], [3500, "bet"], [3500, "call"], [3500, "call"]]), 0, cards);
    expect(same.bets.result.pots.map((p) => p.amount)).toEqual([6000, 6000]);
    expect(allInHandPoints(same, play(same))).toBe(4);
    expect(allInHandPoints(same, play(same, { swap: true }))).toBe(4); // entered the other way round
  });
});

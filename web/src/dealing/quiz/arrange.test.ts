import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { VARIANTS } from "@/poker/variants/registry";
import { bringInDrill } from "@/drills/bringIn/bringIn";
import { drawShortageDrill, shortagePool } from "@/drills/drawShortage/drawShortage";
import type { DrillDefinition } from "@/drills/types";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { showdownOrderDrill } from "@/drills/showdownOrder/showdownOrder";
import { fixedLimitDrill } from "@/drills/fixedLimit/fixedLimit";
import { noLimitDrill } from "@/drills/noLimit/noLimit";
import { payoutDrill } from "@/drills/payout/payout";
import { potLimitDrill } from "@/drills/potLimit/potLimit";
import { sidePotDrill } from "@/drills/sidePot/sidePot";
import { CARD, CHIP, outness } from "../layout";
import { distance } from "../pitch";
import { arrange } from "./arrange";
import { betCards, bringInCards, chipCards, drawShortageCards, fixedLimitCards, payoutCards, showdownOrderCards, sidePotCards } from "./drillCards";
import { DOWN, type QuizCards } from "./spread";

/** Phone upright, desktop, phone on its side. */
const SHAPES = [0.7, 1.9, 3.4];
const SEEDS = 12;

function questions<Q>(drill: DrillDefinition<Q>) {
  return VARIANTS.filter(drill.supports).flatMap((spec) => {
    const [least, most] = drill.playerRange(spec);
    return Array.from({ length: most - least + 1 }, (_, i) => least + i).flatMap((players) => Array.from({ length: SEEDS }, (_, s) => ({ spec, players, q: drill.generate(spec, createRng(`${spec.id}:${players}:${s}`), { players, rules: APT_HOUSE_RULES }) })));
  });
}
const count = (c: QuizCards) => c.hands.reduce((n, h) => n + (h?.length ?? 0), 0) + (c.round ? c.round.stub + c.round.burns + c.round.muck : 0);

describe("the cards of a question", () => {
  it("first action: the open cards of every player still in, between those face down", () => {
    for (const { q } of questions(bringInDrill)) {
      const { hands } = bringInCards(q);
      expect(hands.map((h) => h?.filter((c) => c !== DOWN) ?? null)).toEqual(q.up);
      for (const h of hands) if (h) expect(h.length).toBe(q.street);
    }
  });

  it("showdown order: at the end only those who can show have cards, and each bet is the last one of its seat", () => {
    for (const { q, spec } of questions(showdownOrderDrill)) {
      const out = q.foldedBefore.map((f, seat) => f || q.actions.some((s) => s.seat === seat && s.kind === "fold"));
      const end = showdownOrderCards(q, q.actions.length);
      expect(end.hands.map((h) => h === null)).toEqual(out);
      expect(showdownOrderCards(q, 0).hands.map((h) => h === null)).toEqual(q.foldedBefore);
      if (q.family === "stud") {
        expect(end.hands.map((h) => h?.filter((c) => c !== DOWN) ?? null)).toEqual(q.up!.map((up, seat) => (out[seat] ? null : up)));
        continue;
      }
      // Nobody's cards are given away, and a hand thrown in is in the muck.
      expect(end.hands.flatMap((h) => h ?? []).every((c) => c === DOWN)).toBe(true);
      expect(end.round!.button).toBe(q.button);
      expect(end.round!.muck).toBe(out.filter(Boolean).length * spec.holeCards);
      const bets = q.actions.reduce<number[]>((all, s) => all.map((b, seat) => (seat === s.seat ? (s.to ?? b) : b)), q.foldedBefore.map(() => 0));
      expect(end.round!.bets).toEqual(bets);
    }
  });

  it("card shortage: no card is lost, the ones just thrown away stay out, and everybody has a full hand after the draw", () => {
    for (const { q } of questions(drawShortageDrill)) {
      const [before, after] = [drawShortageCards(q, false), drawShortageCards(q, true)];
      expect([before.round!.stub, before.round!.burns, before.round!.muck]).toEqual([q.stub, q.burns, q.muck]);
      expect(count(before)).toBe(52 - q.need);
      expect(count(after)).toBe(52 - q.need);
      expect(after.hands.every((h) => h === null || h.length === q.hold)).toBe(true);
      expect(after.round!.stub).toBe(shortagePool(q) - 1 - q.need);
    }
  });
});

describe("arrange", () => {
  const all = [...questions(showdownOrderDrill).map(({ q }) => showdownOrderCards(q, q.actions.length)), ...questions(drawShortageDrill).flatMap(({ q }) => [drawShortageCards(q, false), drawShortageCards(q, true)])].filter((c) => c.round);

  it("puts every card on the cloth, one place for each", () => {
    for (const cards of all)
      for (const aspect of SHAPES) {
        const at = arrange(cards, aspect);
        expect(at.hands.map((h) => h.length)).toEqual(cards.hands.map((h) => h?.length ?? 0));
        expect([at.stub.length, at.burns.length, at.muck.length]).toEqual([cards.round!.stub, cards.round!.burns, cards.round!.muck]);
        for (const p of [...at.hands, ...at.boards, at.stub, at.burns, at.muck].flat()) expect(outness(at.table, p)).toBeLessThan(1);
      }
  });

  it("keeps the stub off the hands, so that it can be counted", () => {
    for (const cards of all)
      for (const aspect of SHAPES) {
        const at = arrange(cards, aspect);
        for (const s of at.stub) for (const p of at.hands.flat()) expect(distance(s, p)).toBeGreaterThan(CARD.w);
      }
  });

  it("leaves a folded seat its room, also between hands that lie in rows", () => {
    const at = arrange({ hands: [["1", "2", "3"], null, ["4", "5", "6"]], boards: [], stud: true }, 1);
    expect(at.hands.map((h) => h.length)).toEqual([3, 0, 3]);
    expect(at.seats.map((h) => h.length)).toEqual([3, 3, 3]);
  });
});

describe("chips", () => {
  const sum = (lot: { chips: { value: number }[] } | undefined) => lot?.chips.reduce((n, c) => n + c.value, 0) ?? 0;
  const lot = (at: ReturnType<typeof arrange>, place: string) => at.chips.find((l) => l.place === place);
  const bets = [
    ...questions(noLimitDrill).map(({ q, spec }) => betCards(q, spec, q.actions.length)),
    ...questions(potLimitDrill).map(({ q, spec }) => betCards(q, spec, q.actions.length)),
    ...questions(fixedLimitDrill).map(({ q }) => fixedLimitCards(q, q.actions.length)),
    ...questions(sidePotDrill).map(({ q }) => sidePotCards(q)),
  ];

  it("lie in front of the seat that bet them, exactly the amount, on the cloth and off the cards", () => {
    for (const cards of bets)
      for (const aspect of SHAPES) {
        const at = arrange(cards, aspect);
        cards.round!.bets.forEach((bet, seat) => expect(sum(lot(at, `bet:${seat}`))).toBe(bet));
        expect(sum(lot(at, "pot"))).toBe(cards.round!.pot ?? 0);
        for (const c of at.chips.flatMap((l) => l.chips)) {
          expect(outness(at.table, c)).toBeLessThan(1);
          for (const p of at.boards.flat()) expect(distance(c, p)).toBeGreaterThan(CHIP.r);
        }
      }
  });

  it("a pot being cut: all of it on the table, a finger wide for each colour and stack, no two in one place", () => {
    for (const { q } of questions(payoutDrill)) {
      const half = q.stacks.map((s) => ({ ...s, count: Math.floor(s.count / 2) })).filter((s) => s.count > 0);
      const cards = payoutCards(q, [half, q.stacks, ...q.winners.slice(1).map(() => [])], [half, [], half, []]);
      for (const aspect of SHAPES) {
        const at = arrange(cards, aspect);
        expect(at.seats).toHaveLength(q.players);
        const own = [...q.stacks.map((s) => at.areas[`pot:${s.denomination}`]), ...[0, 1, 2, 3].map((i) => at.areas[`s${i}`])];
        own.forEach((a, i) => {
          expect(outness(at.table, a)).toBeLessThan(1);
          for (const b of own.slice(i + 1)) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 0.01 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2 - 0.01).toBe(true);
        });
        // At most twenty of a colour are drawn on each other.
        if (q.stacks.every((s) => s.count <= 20)) expect(sum(lot(at, `paid:${q.winners[0]}`))).toBe(q.pot);
      }
    }
  });

  it("put out without a word: every chip is there to be read, and those taken back stand back", () => {
    for (const { q } of questions(noLimitDrill)) {
      if (!q.chips) continue;
      for (const aspect of SHAPES) {
        const at = arrange(chipCards(q.chips), aspect);
        expect(sum(lot(at, "added"))).toBe(q.chips.added.reduce((a, b) => a + b, 0));
        expect(sum(lot(at, "prior")) + sum(lot(at, "pulled"))).toBe(q.chips.prior.reduce((a, b) => a + b, 0));
        expect(lot(at, "pulled")!.dim).toBe(true);
        const flat = at.chips.flatMap((l) => l.chips);
        flat.forEach((c, i) => flat.slice(i + 1).forEach((d) => expect(distance(c, d)).toBeGreaterThanOrEqual(CHIP.r * 2)));
      }
    }
  });
});

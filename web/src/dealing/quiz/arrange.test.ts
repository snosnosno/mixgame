import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { VARIANTS } from "@/poker/variants/registry";
import { bringInDrill } from "@/drills/bringIn/bringIn";
import { drawShortageDrill, shortagePool } from "@/drills/drawShortage/drawShortage";
import type { DrillDefinition } from "@/drills/types";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { showdownOrderDrill } from "@/drills/showdownOrder/showdownOrder";
import { CARD, outness } from "../layout";
import { distance } from "../pitch";
import { arrange } from "./arrange";
import { bringInCards, drawShortageCards, showdownOrderCards } from "./drillCards";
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

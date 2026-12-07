import { describe, expect, it } from "vitest";
import { evaluateBadugi } from "./badugi";
import { describeBadugi, describeHigh, describeLow27, describeLowA5, describeShowing, highName } from "./describe";
import { showing } from "../stud";
import { categoryStrength, compareHigh, evaluateHigh, HandCategory } from "./high";
import { evaluateLow27 } from "./low27";
import { compareLow, evaluateLowA5 } from "./lowA5";
import { compareScore } from "./score";

const h = (s: string) => s.split(" ");
const APT_SHORT = { flushBeatsFullHouse: true, tripsBeatStraight: true };
const SHORT = { shortDeck: APT_SHORT };

describe("high", () => {
  it("wheel A-2-3-4-5 is a 5-high straight; wheel straight flush is not royal", () => {
    expect(evaluateHigh(h("AS 2D 3C 4H 5S"))).toMatchObject({ category: HandCategory.Straight, straightHigh: 3 });
    expect(evaluateHigh(h("AH 2H 3H 4H 5H")).category).toBe(HandCategory.StraightFlush);
    expect(evaluateHigh(h("AH KH QH JH 10H")).category).toBe(HandCategory.RoyalFlush);
  });
  it("A-6-7-8-9 is not a straight with 52 cards; K-A-2-3-4 never wraps", () => {
    expect(evaluateHigh(h("AS 6D 7C 8H 9S")).category).toBe(HandCategory.HighCard);
    expect(evaluateHigh(h("KS AD 2C 3H 4S")).category).toBe(HandCategory.HighCard);
  });
  it("kickers decide one pair and two pair", () => {
    const a = evaluateHigh(h("KS KD 9C 7H 3S"));
    const b = evaluateHigh(h("KH KC 9D 7S 2S"));
    expect(compareHigh(a, b)).toBeGreaterThan(0);
    const c = evaluateHigh(h("QS QD 5C 5H AS"));
    const d = evaluateHigh(h("QH QC 5D 5S KS"));
    expect(compareHigh(c, d)).toBeGreaterThan(0);
  });
  it("full house compares trips first", () => {
    expect(compareHigh(evaluateHigh(h("3S 3D 3C 2H 2S")), evaluateHigh(h("2D 2C 2S AH AS")))).toBeGreaterThan(0);
  });
  it("same ranks in different suits tie", () => {
    expect(compareHigh(evaluateHigh(h("AS KD 9C 7H 3S")), evaluateHigh(h("AH KC 9D 7S 3D")))).toBe(0);
  });
});

describe("short deck high (APT)", () => {
  it("A-6-7-8-9 is the lowest straight (9-high)", () => {
    const wheel = evaluateHigh(h("AS 6D 7C 8H 9S"), SHORT);
    expect(wheel).toMatchObject({ category: HandCategory.Straight, straightHigh: 7 });
    expect(compareHigh(evaluateHigh(h("6S 7D 8C 9H 10S"), SHORT), wheel)).toBeGreaterThan(0);
  });
  it("A-6-7-8-9 suited is the lowest straight flush and still beats quads", () => {
    const sf = evaluateHigh(h("AH 6H 7H 8H 9H"), SHORT);
    expect(sf.category).toBe(HandCategory.StraightFlush);
    expect(compareHigh(sf, evaluateHigh(h("AS AD AC AH KS"), SHORT))).toBeGreaterThan(0);
    expect(compareHigh(evaluateHigh(h("6H 7H 8H 9H 10H"), SHORT), sf)).toBeGreaterThan(0);
  });
  it("flush beats full house and trips beat a straight", () => {
    const flush = evaluateHigh(h("6H 8H 10H QH KH"), SHORT);
    const boat = evaluateHigh(h("AS AD AC KH KS"), SHORT);
    expect(compareHigh(flush, boat)).toBeGreaterThan(0);
    const trips = evaluateHigh(h("6S 6D 6C 8H 9S"), SHORT);
    const straight = evaluateHigh(h("10S JD QC KH AS"), SHORT);
    expect(compareHigh(trips, straight)).toBeGreaterThan(0);
  });
  it("house-rule switches restore the normal order", () => {
    const off = { shortDeck: { flushBeatsFullHouse: false, tripsBeatStraight: false } };
    expect(compareHigh(evaluateHigh(h("6H 8H 10H QH KH"), off), evaluateHigh(h("AS AD AC KH KS"), off))).toBeLessThan(0);
    expect(compareHigh(evaluateHigh(h("6S 6D 6C 8H 9S"), off), evaluateHigh(h("10S JD QC KH AS"), off))).toBeLessThan(0);
    expect(categoryStrength(HandCategory.Flush, APT_SHORT)).toBe(HandCategory.FullHouse);
  });
});

describe("A-5 low", () => {
  const q8 = { qualifier: 8 as const };
  const razz = { qualifier: null };
  it("8-or-better: 8-7-6-5-4 qualifies, any 9 or pair does not", () => {
    expect(evaluateLowA5(h("8S 7D 6C 5H 4S"), q8)).not.toBeNull();
    expect(evaluateLowA5(h("9S 4D 3C 2H AS"), q8)).toBeNull();
    expect(evaluateLowA5(h("8S 8D 3C 2H AS"), q8)).toBeNull();
  });
  it("straights and flushes are ignored: 5-4-3-2-A suited is the best low", () => {
    const wheel = evaluateLowA5(h("5H 4H 3H 2H AH"), q8)!;
    expect(compareLow(wheel, evaluateLowA5(h("6S 4D 3C 2H AS"), q8))).toBeLessThan(0);
  });
  it("compares from the top card down: 8-6-4-2-A beats 8-7-3-2-A, 7-6-5-4-3 beats 8-4-3-2-A", () => {
    expect(compareLow(evaluateLowA5(h("8S 6D 4C 2H AS"), q8), evaluateLowA5(h("8D 7S 3C 2D AD"), q8))).toBeLessThan(0);
    expect(compareLow(evaluateLowA5(h("7S 6D 5C 4H 3S"), q8), evaluateLowA5(h("8D 4S 3D 2D AD"), q8))).toBeLessThan(0);
  });
  it("razz: any unpaired hand beats a pair; lower pair beats higher pair", () => {
    const kHigh = evaluateLowA5(h("KS QD JC 10H 9S"), razz)!;
    const aces = evaluateLowA5(h("AS AD 2C 3H 4S"), razz)!;
    expect(compareScore(kHigh.score, aces.score)).toBeGreaterThan(0);
    const deuces = evaluateLowA5(h("2S 2D 7C 6H 5S"), razz)!;
    const threes = evaluateLowA5(h("3S 3D 4C AH 2C"), razz)!;
    expect(compareScore(deuces.score, threes.score)).toBeGreaterThan(0);
    expect(compareScore(aces.score, deuces.score)).toBeGreaterThan(0); // aces are the lowest pair
    const twoPair = evaluateLowA5(h("2S 2D AC AH 3S"), razz)!;
    expect(compareScore(deuces.score, twoPair.score)).toBeGreaterThan(0);
  });
});

describe("2-7 low", () => {
  it("A-5-4-3-2 is ace-high, not a straight (APT: aces are always high)", () => {
    const hand = evaluateLow27(h("AS 5D 4C 3H 2S"));
    expect(hand.high.category).toBe(HandCategory.HighCard);
    expect(compareScore(evaluateLow27(h("KS QD JC 10H 8S")).score, hand.score)).toBeGreaterThan(0);
  });
  it("7-5-4-3-2 is the best; it beats 7-6-4-3-2 and 8-5-4-3-2", () => {
    const best = evaluateLow27(h("7S 5D 4C 3H 2S"));
    expect(compareScore(best.score, evaluateLow27(h("7D 6S 4D 3C 2C")).score)).toBeGreaterThan(0);
    expect(compareScore(best.score, evaluateLow27(h("8D 5S 4D 3C 2C")).score)).toBeGreaterThan(0);
  });
  it("straights, flushes and pairs count against you", () => {
    const kHigh = evaluateLow27(h("KS QD JC 9H 8S"));
    expect(compareScore(kHigh.score, evaluateLow27(h("6S 5D 4C 3H 2S")).score)).toBeGreaterThan(0); // straight
    expect(compareScore(evaluateLow27(h("8S 6D 4C 3H 2S")).score, evaluateLow27(h("8H 6H 4H 3H 2H")).score)).toBeGreaterThan(0); // flush
    expect(compareScore(kHigh.score, evaluateLow27(h("2S 2D 3C 4H 5S")).score)).toBeGreaterThan(0); // pair
  });
});

describe("badugi", () => {
  it("A-2-3-4 rainbow is the best hand", () => {
    const best = evaluateBadugi(h("AS 2D 3C 4H"));
    expect(best.cards).toHaveLength(4);
    expect(compareScore(best.score, evaluateBadugi(h("AS 2D 3C 5H")).score)).toBeGreaterThan(0);
  });
  it("any 4-card badugi beats any 3-card hand", () => {
    expect(compareScore(evaluateBadugi(h("KS QD JC 10H")).score, evaluateBadugi(h("AS 2D 3C 3H")).score)).toBeGreaterThan(0);
  });
  it("compares the highest card first: 8-7-3-2 beats 9-8-4-3, 5-4-3-2 beats 6-4-2-A", () => {
    expect(compareScore(evaluateBadugi(h("8S 7D 3C 2H")).score, evaluateBadugi(h("9S 8D 4C 3H")).score)).toBeGreaterThan(0);
    expect(compareScore(evaluateBadugi(h("5S 4D 3C 2H")).score, evaluateBadugi(h("6S 4D 2C AH")).score)).toBeGreaterThan(0);
  });
  it("repeated ranks and suits do not play", () => {
    expect(evaluateBadugi(h("KS KH 2S 3D")).cards).toEqual(h("KH 3D 2S"));
    expect(evaluateBadugi(h("QS JD JH JC")).cards).toHaveLength(2);
    expect(evaluateBadugi(h("2S 5S 9S KS")).cards).toEqual(["2S"]);
  });
  it("badeucey plays aces high: 5-4-3-2 is best and beats A-2-3-4", () => {
    const aceHigh = { aceHigh: true };
    expect(compareScore(evaluateBadugi(h("5S 4D 3C 2H"), aceHigh).score, evaluateBadugi(h("AS 2D 3C 4H"), aceHigh).score)).toBeGreaterThan(0);
  });
  it("super badugi (5 cards) picks the best four", () => {
    expect(evaluateBadugi(h("KS AD 2C 3H 4S")).values).toEqual([4, 3, 2, 1]);
  });
});

describe("describe (ko / en)", () => {
  it("names straights by their top card", () => {
    expect(highName(evaluateHigh(h("AS 2D 3C 4H 5S")), "ko")).toBe("5 하이 스트레이트");
    expect(highName(evaluateHigh(h("AS 6D 7C 8H 9S"), SHORT), "en")).toBe("9-high Straight");
    expect(describeHigh(evaluateHigh(h("KS KH KD 7C 7D")), "en")).toBe("Full House · K♠ K♥ K♦ 7♣ 7♦");
  });
  it("names lows by their top two cards", () => {
    expect(describeLowA5(evaluateLowA5(h("7S 5D 4C 3H AS"), { qualifier: 8 })!, "ko")).toBe("7-5 로우 · 7-5-4-3-A");
    expect(describeLowA5(evaluateLowA5(h("9S 9D 4C 3H AS"), { qualifier: null })!, "en")).toBe("One Pair · 9-9-4-3-A");
    expect(describeLow27(evaluateLow27(h("7S 5D 4C 3H 2S")), "en")).toBe("7-5 low · 7-5-4-3-2");
    expect(describeLow27(evaluateLow27(h("6S 5D 4C 3H 2S")), "ko")).toBe("6 하이 스트레이트 · 6-5-4-3-2");
    expect(describeLow27(evaluateLow27(h("QS JD 4C 3H 2S")), "ko")).toBe("Q-J 로우 · Q-J-4-3-2");
  });
  it("names badugi hands by card count", () => {
    expect(describeBadugi(evaluateBadugi(h("KS KH 2S 3D")), "ko")).toBe("3장 배두기 · K-3-2");
    expect(describeBadugi(evaluateBadugi(h("AS 2D 3C 4H")), "en")).toBe("4-card badugi · 4-3-2-A");
  });
});

describe("describeShowing (stud face-up hands)", () => {
  it("names pairs, two pair, trips and high cards in both languages", () => {
    expect(describeShowing(showing(["9C", "9D", "4S"]), false, "ko")).toBe("9 원페어");
    expect(describeShowing(showing(["9C", "9D", "4S"]), false, "en")).toBe("Pair of Nines");
    expect(describeShowing(showing(["KC", "9D", "KS", "9H"]), false, "ko")).toBe("K·9 투페어");
    expect(describeShowing(showing(["7C", "7D", "7S"]), false, "en")).toBe("Three Sevens");
    expect(describeShowing(showing(["KC", "7D"]), false, "ko")).toBe("K-7 하이");
    expect(describeShowing(showing(["7C", "AD", "4H"], true), true, "en")).toBe("7-4-A low");
  });
});

describe("2-7 ace-high naming", () => {
  it("calls an unpaired hand with an ace 'A high', not a low", async () => {
    const { describeLow27, titleParts, formatTitle } = await import("./describe");
    const { evaluateLow27 } = await import("./low27");
    const hand = evaluateLow27(["AS", "7D", "5C", "4H", "3S"]);
    expect(describeLow27(hand, "ko")).toBe("A 하이 · A-7-5-4-3");
    expect(formatTitle(titleParts("27", hand), "en")).toBe("Ace high");
    expect(describeLow27(evaluateLow27(["7S", "5D", "4C", "3H", "2S"]), "ko")).toMatch(/^7-5 로우/);
  });
});

describe("reading order", () => {
  it("puts the made part first, a wheel ace last, a low from the top", async () => {
    const { readingOrder, cardsInOrder } = await import("./describe");
    const { evaluateHigh } = await import("./high");
    const pair = readingOrder(evaluateHigh(["QS", "9H", "8S", "3C", "3S"])).map((c) => c[0]);
    expect(pair).toEqual(["3", "3", "Q", "9", "8"]);
    expect(readingOrder(evaluateHigh(["AS", "2H", "3S", "4C", "5D"])).map((c) => c[0])).toEqual(["5", "4", "3", "2", "A"]);
    expect(readingOrder(evaluateHigh(["AS", "6H", "7S", "8C", "9D"], { wheel: "short" })).map((c) => c[0])).toEqual(["9", "8", "7", "6", "A"]);
    expect(readingOrder(evaluateHigh(["AS", "KH", "QS", "JC", "10D"])).map((c) => c.slice(0, -1))).toEqual(["A", "K", "Q", "J", "10"]);
    expect(readingOrder(evaluateHigh(["7S", "7H", "KS", "KC", "KD"])).map((c) => c[0])).toEqual(["K", "K", "K", "7", "7"]);
    const { evaluateLowA5 } = await import("./lowA5");
    const low = evaluateLowA5(["AS", "7H", "3S", "5C", "2D"], { qualifier: 8 })!;
    expect(cardsInOrder("a5-8", low).map((c) => c[0])).toEqual(["7", "5", "3", "2", "A"]);
  });
});

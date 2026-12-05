import { describe, it, expect } from "vitest";
import {
  badugiKey,
  bestLowA5,
  bestShortDeck,
  compareKeys,
  low27Key,
  lowA5Key,
  shortDeckKey,
} from "./oracles";

const h = (s: string) => s.trim().split(/\s+/);

const PLAIN = { flushBeatsFullHouse: false, tripsBeatStraight: false };
const FLUSH_UP = { flushBeatsFullHouse: true, tripsBeatStraight: false };
const BOTH = { flushBeatsFullHouse: true, tripsBeatStraight: true };

describe("compareKeys", () => {
  it("is lexicographic", () => {
    expect(compareKeys([1, 2, 3], [1, 2, 3])).toBe(0);
    expect(compareKeys([1, 3], [1, 2, 9])).toBeGreaterThan(0);
    expect(compareKeys([0, 9], [1, 0])).toBeLessThan(0);
  });
});

describe("short deck oracle", () => {
  const sd = (a: string, b: string, opts = PLAIN) =>
    compareKeys(shortDeckKey(h(a), opts), shortDeckKey(h(b), opts));
  const flush = "AH JH 9H 8H 6H";
  const boat = "KS KD KC 7S 7D";
  const trips = "9S 9D 9C KH 6D";
  const straight = "6S 7D 8C 9H 10S";

  it("flush vs full house depends on flag", () => {
    expect(sd(flush, boat, FLUSH_UP)).toBeGreaterThan(0);
    expect(sd(flush, boat, PLAIN)).toBeLessThan(0);
  });

  it("trips vs straight depends on flag", () => {
    expect(sd(trips, straight, BOTH)).toBeGreaterThan(0);
    expect(sd(trips, straight, PLAIN)).toBeLessThan(0);
  });

  it("A-6-7-8-9 is the lowest straight", () => {
    const wheel = "AS 6D 7C 8H 9S";
    expect(sd(wheel, straight)).toBeLessThan(0);
    // still a straight: beats trips (plain order)
    expect(sd(wheel, trips)).toBeGreaterThan(0);
    // and beats ace-high no pair
    expect(sd(wheel, "AS KD 7C 8H 9S")).toBeGreaterThan(0);
  });

  it("A-6-7-8-9 suited is the lowest straight flush, royal is the best", () => {
    const lowSf = "AS 6S 7S 8S 9S";
    const royal = "AH KH QH JH 10H";
    const quads = "AS AH AD AC KS";
    expect(sd(lowSf, quads)).toBeGreaterThan(0);
    expect(sd(lowSf, "6H 7H 8H 9H 10H")).toBeLessThan(0);
    expect(sd(royal, "KH QH JH 10H 9H")).toBeGreaterThan(0);
  });

  it("ties and kickers", () => {
    expect(sd("AS KD QC JH 9S", "AH KS QD JC 9H")).toBe(0);
    expect(sd("10S 10D 8C 7H 6S", "10H 10C 9D 7S 6D")).toBeLessThan(0);
    expect(sd("KS KD 6C 6H AS", "KH KC 7D 7S 6D")).toBeLessThan(0);
  });

  it("best of 7 picks the right 5", () => {
    const res = bestShortDeck(h("AS 6D 7C 8H 9S KD KC"), PLAIN);
    expect(res.key).toEqual(shortDeckKey(h("AS 6D 7C 8H 9S"), PLAIN));
    // with trips flag, a set of kings does NOT exist here (only a pair), straight remains
    const res2 = bestShortDeck(h("KS KD KC 6H 7S 8D 9C"), BOTH);
    expect(res2.key).toEqual(shortDeckKey(h("KS KD KC 9C 8D"), BOTH));
  });

  it("rejects cards below 6", () => {
    expect(() => shortDeckKey(h("2S 6D 7C 8H 9S"), PLAIN)).toThrow();
  });
});

describe("2-7 lowball oracle", () => {
  const lo = (a: string, b: string) => compareKeys(low27Key(h(a)), low27Key(h(b)));

  it("7-5-4-3-2 is the nuts", () => {
    expect(lo("7S 5H 4D 3C 2S", "7S 6H 4D 3C 2S")).toBeGreaterThan(0);
    expect(lo("7S 5H 4D 3C 2S", "8S 5H 4D 3C 2S")).toBeGreaterThan(0);
  });

  it("aces are high", () => {
    expect(lo("KS QH JD 10C 8S", "AS 5H 4D 3C 2S")).toBeGreaterThan(0);
  });

  it("straights are bad", () => {
    expect(lo("6S 5H 4D 3C 2S", "KS QH JD 10C 8S")).toBeLessThan(0);
    expect(lo("6S 5H 4D 3C 2S", "AS AH KD QC JS")).toBeLessThan(0);
    expect(lo("8S 7H 6D 5C 4S", "8S 7H 6D 5C 3S")).toBeLessThan(0);
    // A-K-Q-J-10 straight vs A-2-3-4-5 (not a straight)
    expect(lo("AS KH QD JC 10S", "AS 5H 4D 3C 2S")).toBeLessThan(0);
  });

  it("pairs are bad", () => {
    expect(lo("2S 2H 3D 4C 5S", "AS KH QD JC 9S")).toBeLessThan(0);
    expect(lo("3S 3H 4D 5C 7S", "2S 2H KD QC JS")).toBeLessThan(0);
  });

  it("flushes are bad", () => {
    expect(lo("8S 6S 4S 3S 2S", "8H 6S 4S 3S 2S")).toBeLessThan(0);
    expect(lo("8S 6S 4S 3S 2S", "KS KH KD 3C 2S")).toBeLessThan(0);
  });

  it("ties across suits", () => {
    expect(lo("7S 5H 4D 3C 2S", "7H 5D 4C 3S 2H")).toBe(0);
  });
});

describe("badugi oracle", () => {
  const bk = (s: string, aceHigh = false) => badugiKey(h(s), aceHigh);
  const bd = (a: string, b: string, aceHigh = false) =>
    compareKeys(bk(a, aceHigh).key, bk(b, aceHigh).key);

  it("A-2-3-4 rainbow is best (ace low)", () => {
    expect(bk("AS 2H 3D 4C").key[0]).toBe(4);
    expect(bd("AS 2H 3D 4C", "5S 2H 3D 4C")).toBeGreaterThan(0);
  });

  it("orders 4-card badugis by highest card first", () => {
    expect(bd("8S 7H 3D 2C", "9S 8H 4D 3C")).toBeGreaterThan(0);
    expect(bd("5S 4H 3D 2C", "6S 4H 2D AC")).toBeGreaterThan(0);
    expect(bd("6S 4H 3D 2C", "6S 5H 2D AC")).toBeGreaterThan(0);
  });

  it("any 4-card badugi beats any 3-card hand", () => {
    expect(bd("KS QH JD 10C", "AS 2H 3D 3C")).toBeGreaterThan(0);
  });

  it("KS KH 2S 3D plays K-3-2 three-card", () => {
    const r = bk("KS KH 2S 3D");
    expect(r.key[0]).toBe(3);
    expect([...r.used].sort()).toEqual(["2S", "3D", "KH"]);
    expect(r.key).toEqual([3, -13, -3, -2, 0]);
  });

  it("duplicates of rank and suit are discarded", () => {
    const r = bk("QS JH JD JC");
    expect(r.key[0]).toBe(2);
    expect(r.key).toEqual([2, -12, -11, 0, 0]);
    expect(bk("AS 2S 3S 4S").key).toEqual([1, -1, 0, 0, 0]);
  });

  it("badeucey: ace high, 5-4-3-2 best", () => {
    expect(bd("5S 4H 3D 2C", "AS 2H 3D 4C", true)).toBeGreaterThan(0);
    expect(bk("AS 2H 3D 4C", true).key).toEqual([4, -14, -4, -3, -2]);
  });

  it("5-card super badugi picks the best 4", () => {
    const r = bk("KS 2H 3D 4C AS");
    expect(r.key).toEqual([4, -4, -3, -2, -1]);
    expect([...r.used].sort()).toEqual(["2H", "3D", "4C", "AS"]);
  });
});

describe("A-5 low oracle", () => {
  const lo = (a: string, b: string, q: boolean) =>
    compareKeys(lowA5Key(h(a), q)!, lowA5Key(h(b), q)!);

  it("5-4-3-2-A is best, straights/flushes ignored", () => {
    expect(lo("5S 4S 3S 2S AS", "6H 4D 3C 2S AH", true)).toBeGreaterThan(0);
    expect(lo("5S 4H 3D 2C AS", "5H 4D 3C 2S AH", false)).toBe(0);
  });

  it("8 qualifier", () => {
    expect(lowA5Key(h("8S 7H 6D 5C 4S"), true)).not.toBeNull();
    expect(lowA5Key(h("9S 4H 3D 2C AS"), true)).toBeNull();
    expect(lowA5Key(h("2S 2H 3D 4C 5S"), true)).toBeNull();
    expect(lowA5Key(h("9S 4H 3D 2C AS"), false)).not.toBeNull();
  });

  it("compares from the top card down", () => {
    expect(lo("8S 5H 4D 3C 2S", "8S 6H 3D 2C AS", true)).toBeGreaterThan(0);
    expect(lo("7S 6H 5D 4C 3S", "8S 4H 3D 2C AS", true)).toBeGreaterThan(0);
  });

  it("razz pair ordering", () => {
    expect(lo("KS QH JD 10C 9S", "AS AH 2D 3C 4S", false)).toBeGreaterThan(0);
    // pair < two pair < trips < full house < quads (in badness)
    const ladder = [
      "KS QH JD 10C 9S",
      "2S 2H KD QC JS",
      "2S 2H 3D 3C 4S",
      "2S 2H 2D 3C 4S",
      "2S 2H 2D 3C 3S",
      "2S 2H 2D 2C 3S",
    ];
    for (let i = 0; i + 1 < ladder.length; i++) {
      expect(lo(ladder[i], ladder[i + 1], false)).toBeGreaterThan(0);
    }
    // lower pair better; then kickers
    expect(lo("2S 2H KD QC JS", "3S 3H 4D 5C 6S", false)).toBeGreaterThan(0);
    expect(lo("2S 2H 7D 5C 4S", "2D 2C 8D 4C 3S", false)).toBeGreaterThan(0);
  });

  it("best of 7", () => {
    expect(bestLowA5(h("KS KH QD QC JS 10H 9D"), true)).toBeNull();
    expect(bestLowA5(h("AS 2H 3D 4C 5S KH KD"), true)).toEqual(
      lowA5Key(h("AS 2H 3D 4C 5S"), true),
    );
    expect(bestLowA5(h("AS AH 2D 2C 3S 3H 4D"), false)).toEqual(
      lowA5Key(h("AS AH 2D 3S 4D"), false), // pair of aces is the lowest pair
    );
  });
});

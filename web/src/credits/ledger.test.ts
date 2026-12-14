import { describe, expect, it } from "vitest";
import { GROUPS } from "@/lib/groups";
import { VARIANTS } from "@/poker/variants/registry";
import { BADGES, RANKS } from "@/stores/progress";
import { AD_CAP, AD_GAP_MS, allPacksCost, BADGE_IDS, COSTS, DRILL_CAP, EARN, MILESTONE_CAP, PACK_IDS, PACKS, packFor, PRODUCTS, RANK_COUNT } from "./catalog";
import { accessFor, earn, mergeEntries, purchaseEntry, refundEntry, refundFor, replay, sanitizeEntries, spend, type Entry } from "./ledger";

const AT = "2026-12-12T03:00:00.000Z";
const T = "2026-12-12";

/** Applies a result that must succeed. */
function ok(entries: Entry[], r: ReturnType<typeof earn>): Entry[] {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return [...entries, ...r.entries];
}
const errorOf = (r: ReturnType<typeof earn>) => (r.ok ? "ok" : r.error);

describe("catalogue", () => {
  it("packs are the game groups, and cover every game once", () => {
    expect(PACK_IDS).toEqual(GROUPS.map((g) => g.id)); // same order as home
    for (const id of PACK_IDS) expect([...PACKS[id]]).toEqual([...GROUPS.find((g) => g.id === id)!.variants]);
    for (const v of VARIANTS) expect(packFor(v.id)).not.toBeNull();
  });
  it("badges and ranks match the progress module", () => {
    expect([...BADGE_IDS]).toEqual(BADGES.map((b) => b.id));
    expect(RANK_COUNT).toBe(RANKS.length);
  });
  it("one-time rewards open at most two packs, so they can never open everything", () => {
    const once = EARN.welcome + EARN.legacy + BADGE_IDS.length * EARN.badge + (RANK_COUNT - 1) * EARN.rank;
    expect(once).toBe(240);
    expect(once).toBeLessThan(3 * COSTS.unlock);
  });
  it("100 credits cost 3,900 won and bigger packs never cost more per credit", () => {
    expect(PRODUCTS[0]).toMatchObject({ credits: 100, price: 3900 });
    for (let i = 1; i < PRODUCTS.length; i++) expect(PRODUCTS[i].price / PRODUCTS[i].credits).toBeLessThan(PRODUCTS[i - 1].price / PRODUCTS[i - 1].credits);
  });
});

describe("earning", () => {
  it("welcome and legacy once each", () => {
    let e = ok([], earn([], "welcome", "", T, AT));
    expect(errorOf(earn(e, "welcome", "", T, AT))).toBe("already");
    e = ok(e, earn(e, "legacy", "", T, AT));
    expect(replay(e).free).toBe(EARN.welcome + EARN.legacy);
  });
  it("finished practices pay up to the daily cap, again the next day", () => {
    let e: Entry[] = [];
    for (let i = 0; i < DRILL_CAP; i++) e = ok(e, earn(e, "drill", "", T, AT));
    expect(errorOf(earn(e, "drill", "", T, AT))).toBe("cap");
    e = ok(e, earn(e, "drill", "", "2026-12-13", AT));
    expect(replay(e).free).toBe((DRILL_CAP + 1) * EARN.drill);
  });
  it("rewarded ads: fixed amount, daily cap, a gap between two, again the next day", () => {
    const time = (ms: number) => new Date(Date.parse(AT) + ms).toISOString();
    let e: Entry[] = [];
    for (let i = 0; i < AD_CAP; i++) e = ok(e, earn(e, "ad", "", T, time(i * AD_GAP_MS)));
    expect(replay(e).free).toBe(AD_CAP * EARN.ad);
    expect(earn(e, "ad", "", T, time(AD_CAP * AD_GAP_MS))).toEqual({ ok: false, error: "cap" });
    // Next day: the cap resets, but not within the gap of the last one.
    const lastAt = time((AD_CAP - 1) * AD_GAP_MS);
    expect(earn(e, "ad", "", "2026-12-13", new Date(Date.parse(lastAt) + AD_GAP_MS - 1).toISOString())).toEqual({ ok: false, error: "tooSoon" });
    expect(earn(e, "ad", "", "2026-12-13", "2026-12-13T03:00:00.000Z").ok).toBe(true);
  });

  it("today's mix: once per date, a day off allowed, not further", () => {
    let e = ok([], earn([], "daily", T, T, AT));
    expect(errorOf(earn(e, "daily", T, T, AT))).toBe("already");
    e = ok(e, earn(e, "daily", "2026-12-11", T, AT));
    expect(errorOf(earn(e, "daily", "2026-12-09", T, AT))).toBe("badKey");
    expect(errorOf(earn(e, "daily", "12/12", T, AT))).toBe("badKey");
  });
  it("the 7-day bonus needs 7 daily mixes since the last bonus", () => {
    const days = Array.from({ length: 14 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
    let e: Entry[] = [];
    for (const d of days.slice(0, 6)) e = ok(e, earn(e, "daily", d, d, AT));
    expect(errorOf(earn(e, "daily7", days[5], days[5], AT))).toBe("tooSoon");
    e = ok(e, earn(e, "daily", days[6], days[6], AT));
    e = ok(e, earn(e, "daily7", days[6], days[6], AT));
    expect(errorOf(earn(e, "daily7", days[7], days[7], AT))).toBe("tooSoon");
    for (const d of days.slice(7, 13)) e = ok(e, earn(e, "daily", d, d, AT));
    expect(errorOf(earn(e, "daily7", days[12], days[12], AT))).toBe("tooSoon");
    e = ok(e, earn(e, "daily", days[13], days[13], AT));
    e = ok(e, earn(e, "daily7", days[13], days[13], AT));
    expect(replay(e).free).toBe(14 * EARN.daily + 2 * EARN.daily7);
  });
  it("badges and ranks once each, unknown ones refused", () => {
    let e = ok([], earn([], "badge", "perfect", T, AT));
    expect(errorOf(earn(e, "badge", "perfect", T, AT))).toBe("already");
    expect(errorOf(earn(e, "badge", "made-up", T, AT))).toBe("badKey");
    e = ok(e, earn(e, "rank", "3", T, AT));
    expect(replay(e).free).toBe(EARN.badge + EARN.rank);
    for (const bad of ["0", "8", "1.5", "01", "x"]) expect(errorOf(earn(e, "rank", bad, T, AT))).toBe("badKey");
    expect(errorOf(earn(e, "purchase", "o1", T, AT))).toBe("unknownSource");
  });
});

describe("badge and rank rewards are paced", () => {
  it("five in 24 hours, the rest after that", () => {
    let e: Entry[] = [];
    for (const id of BADGE_IDS.slice(0, MILESTONE_CAP - 1)) e = ok(e, earn(e, "badge", id, T, AT));
    e = ok(e, earn(e, "rank", "1", T, AT));
    expect(errorOf(earn(e, "badge", BADGE_IDS[6], T, AT))).toBe("cap");
    expect(errorOf(earn(e, "rank", "2", T, AT))).toBe("cap");
    expect(errorOf(earn(e, "badge", BADGE_IDS[0], T, AT))).toBe("already");
    expect(earn(e, "badge", BADGE_IDS[6], "2026-12-13", "2026-12-13T03:00:00.000Z").ok).toBe(true);
  });
});

describe("spending", () => {
  const rich: Entry[] = [
    { reason: "welcome", ref: "1", kind: "free", delta: 30, at: AT },
    purchaseEntry("o1", 270, AT),
  ];
  it("unlocks a pack with earned credits first, then bought ones", () => {
    const r = spend(rich, "unlock", "stud", T, AT);
    expect(r).toEqual({ ok: true, entries: [
      { reason: "unlock", ref: "stud", kind: "free", delta: -30, at: AT },
      { reason: "unlock", ref: "stud", kind: "paid", delta: -70, at: AT },
    ] });
    const e = ok(rich, r);
    expect(replay(e)).toMatchObject({ free: 0, paid: 200, total: 200, unlocked: ["stud"] });
    expect(errorOf(spend(e, "unlock", "stud", T, AT))).toBe("already");
    expect(errorOf(spend(e, "day", "stud", T, AT))).toBe("already");
  });
  it("a day pass works for its date only, once a day", () => {
    const e = ok(rich, spend(rich, "day", "badugi", T, AT));
    const s = replay(e);
    expect(accessFor(s, "badugi", T)).toBe("dayPass");
    expect(accessFor(s, "badugi", "2026-12-13")).toBe("locked");
    expect(errorOf(spend(e, "day", "badugi", T, AT))).toBe("already");
    expect(s.total).toBe(300 - COSTS.day);
  });
  it("not enough credits, unknown packs and sinks are refused", () => {
    expect(errorOf(spend([], "unlock", "stud", T, AT))).toBe("insufficient");
    expect(errorOf(spend(rich, "unlock", "plo", T, AT))).toBe("badTarget");
    expect(errorOf(spend(rich, "gift", "x", T, AT))).toBe("unknownSink");
  });
  it("every closed pack at once costs one pack less, from three packs up", () => {
    expect([6, 5, 3, 2, 0].map(allPacksCost)).toEqual([500, 400, 200, null, null]);
    const buyer = [purchaseEntry("o1", 600, AT)];
    const all = ok(buyer, spend(buyer, "all", "", T, AT));
    expect(replay(all)).toMatchObject({ total: 100, unlocked: PACK_IDS });
    expect(errorOf(spend(all, "all", "", T, AT))).toBe("already");
    const one = ok(buyer, spend(buyer, "unlock", "stud", T, AT));
    const rest = ok(one, spend(one, "all", "", T, AT));
    expect(replay(rest)).toMatchObject({ total: 100, unlocked: PACK_IDS });
    expect(sanitizeEntries(rest)).toEqual(rest);
    expect(errorOf(spend(rich.slice(0, 1), "all", "", T, AT))).toBe("insufficient");
  });
  it("no ads once", () => {
    const e = ok(rich, spend(rich, "noAds", "", T, AT));
    expect(replay(e).noAds).toBe(true);
    expect(errorOf(spend(e, "noAds", "", T, AT))).toBe("already");
  });
  it("access: every game is locked until opened", () => {
    expect(accessFor(replay([]), packFor("nlhe"), T)).toBe("locked");
    expect(accessFor(replay([]), packFor("plo"), T)).toBe("locked");
  });
});

describe("refunds", () => {
  it("unspent bought credits come back pro rata, once", () => {
    const order = { orderId: "o1", credits: 270, amount: 9900 };
    let e: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 30, at: AT }, purchaseEntry("o1", 270, AT)];
    expect(refundFor(e, order)).toEqual({ credits: 270, amount: 9900 });
    e = ok(e, spend(e, "unlock", "stud", T, AT)); // 30 free + 70 paid
    expect(refundFor(e, order)).toEqual({ credits: 200, amount: Math.floor((9900 * 200) / 270) });
    e = [...e, refundEntry("o1:0", 200, AT)];
    expect(replay(e).paid).toBe(0);
    expect(refundFor(e, order)).toEqual({ credits: 0, amount: 0 });
    expect(replay(e).unlocked).toEqual(["stud"]);
    // Credits bought later do not bring the refunded part of the order back.
    e = [...e, purchaseEntry("o2", 100, AT)];
    expect(refundFor(e, order).credits).toBe(70);
  });
});

describe("stored entries", () => {
  it("bad entries are dropped and duplicates merged", () => {
    const good = { reason: "welcome", ref: "1", kind: "free", delta: 30, at: AT };
    const out = sanitizeEntries([good, good, { ...good, kind: "gold" }, { ...good, delta: 1.5 }, null, "x", { ...good, reason: "a b" }]);
    expect(out).toEqual([good]);
    expect(sanitizeEntries({})).toEqual([]);
    expect(mergeEntries([good as Entry], [good as Entry])).toHaveLength(1);
  });
});

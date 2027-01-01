import { describe, expect, it } from "vitest";
import * as catalog from "./catalog";
import { AD_CAP, AD_GAP_MS, COSTS, CREDIT_WON, EARN, FREE_PLAYS, PRODUCTS, productById, passesFor, SKIN_DAYS, SKIN_PRODUCTS, SKIN_SERIES, SKINS, type SkinId } from "./catalog";
import { accessFor, boughtTheme, earn, freePlaysLeft, mergeEntries, ownsTheme, paidEntry, passWindows, purchaseEntry, refundEntry, refundFor, replay, sanitizeEntries, skinUntil, spend, type Entry } from "./ledger";

const AT = "2026-12-12T03:00:00.000Z";
const T = "2026-12-12";

/** Applies a result that must succeed. */
function ok(entries: Entry[], r: ReturnType<typeof earn>): Entry[] {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return [...entries, ...r.entries];
}
const errorOf = (r: ReturnType<typeof earn>) => (r.ok ? "ok" : r.error);

describe("catalogue", () => {
  it("the packs, the pass and the skins with the agreed prices", () => {
    const passes = (item: string, ...rows: [price: number, credits: number][]) => rows.map(([price, credits], i) => [`${item}-${[1, 7, 30][i]}`, "skin", credits, price]);
    const series = (name: string, avatar: string) => [
      ...passes(`${name}-card`, [1900, 20], [4900, 55], [9900, 120]),
      ...passes(`${name}-table`, [2900, 30], [6900, 75], [13900, 170]),
      ...passes(`${name}-chip`, [1500, 15], [3900, 40], [7900, 90]),
      ...passes(`${name}-${avatar}`, [1500, 15], [3900, 40], [7900, 90]),
      ...passes(`${name}-set`, [5900, 80], [13900, 210], [29900, 470]),
    ];
    expect(PRODUCTS.map((p) => [p.id, p.kind, p.credits, p.price])).toEqual([
      ["c100", "credits", 100, 3900],
      ["c270", "credits", 270, 9900],
      ["pass30", "pass", 0, 6900],
      ...series("midnight", "owl"),
      ...series("royal", "fox"),
      ...series("dancheong", "tiger"),
      ...series("neon", "cat"),
      ...series("blossom", "rabbit"),
      ...series("ocean", "penguin"),
    ]);
    expect(COSTS).toEqual({ play: 1, untimed: 2, theme: 50 });
    expect(EARN).toEqual({ welcome: 30, daily: 3, ad: 3 });
    expect(catalog.REPORT_REWARD).toBe(20);
    expect(FREE_PLAYS).toBe(3);
  });
  it("bigger credit packs never cost more per credit", () => {
    const packs = PRODUCTS.filter((p) => p.kind === "credits");
    for (let i = 1; i < packs.length; i++) expect(packs[i].price / packs[i].credits).toBeLessThan(packs[i - 1].price / packs[i - 1].credits);
  });
  it("EARN has no drill or legacy, and the pack catalogue is gone", () => {
    expect(EARN).not.toHaveProperty("drill");
    expect(EARN).not.toHaveProperty("legacy");
    expect(catalog).not.toHaveProperty("PACKS");
  });
});

describe("earning", () => {
  it("welcome once; legacy is no longer a source", () => {
    const e = ok([], earn([], "welcome", "", T, AT));
    expect(errorOf(earn(e, "welcome", "", T, AT))).toBe("already");
    expect(errorOf(earn(e, "legacy", "", T, AT))).toBe("unknownSource");
    expect(errorOf(earn(e, "drill", "", T, AT))).toBe("unknownSource");
    expect(replay(e).free).toBe(EARN.welcome);
  });
  it("rewarded ads: fixed amount, daily cap, a gap between two, again the next day", () => {
    const time = (ms: number) => new Date(Date.parse(AT) + ms).toISOString();
    let e: Entry[] = [];
    for (let i = 0; i < AD_CAP; i++) e = ok(e, earn(e, "ad", "", T, time(i * AD_GAP_MS)));
    expect(EARN.ad / COSTS.play).toBe(3); // one ad = three rounds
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
  it("retired sources (7-day bonus, badges, ranks) and non-sources are refused", () => {
    for (const [source, key] of [["daily7", T], ["badge", "perfect"], ["rank", "3"], ["purchase", "o1"]]) expect(errorOf(earn([], source, key, T, AT))).toBe("unknownSource");
  });
});

describe("playing", () => {
  const PID = "p1234567";
  it("three free plays a day, then a credit, then locked", () => {
    let e: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 1, at: AT }];
    for (let i = 0; i < 3; i++) {
      expect(accessFor(e, T, AT)).toBe("freePlay");
      e = ok(e, spend(e, "play", `p000000${i}`, T, AT));
    }
    expect(freePlaysLeft(e, T)).toBe(0);
    expect(accessFor(e, T, AT)).toBe("credit");
    e = ok(e, spend(e, "play", PID, T, AT));
    expect(replay(e).total).toBe(0);
    expect(accessFor(e, T, AT)).toBe("locked");
    expect(errorOf(spend(e, "play", "p7654321", T, AT))).toBe("insufficient");
    expect(freePlaysLeft(e, "2026-12-13")).toBe(3);
    const next = spend(e, "play", "p7654321", "2026-12-13", AT);
    expect(next).toMatchObject({ ok: true });
    expect(ok(e, next).at(-1)).toMatchObject({ reason: "freePlay", ref: "2026-12-13#p7654321" });
  });
  it("a malformed date is refused", () => {
    expect(errorOf(spend([], "play", PID, "12/12", AT))).toBe("badKey");
  });
  it("a free play writes a zero entry; a paid play spends earned credits first", () => {
    const free = spend([], "play", PID, T, AT);
    expect(free).toEqual({ ok: true, entries: [{ reason: "freePlay", ref: `${T}#${PID}`, kind: "free", delta: 0, at: AT }] });
    let e: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 1, at: AT }, purchaseEntry("o1", 10, AT)];
    for (const id of ["pa000001", "pa000002", "pa000003"]) e = ok(e, spend(e, "play", id, T, AT));
    e = ok(e, spend(e, "play", PID, T, AT));
    expect(e.slice(-1)).toEqual([{ reason: "play", ref: `${T}#${PID}`, kind: "free", delta: -1, at: AT }]);
    e = ok(e, spend(e, "play", "pa000004", T, AT));
    expect(replay(e)).toMatchObject({ free: 0, paid: 9, total: 9 });
  });
  it("the same play sent again is charged once, even after the free plays ran out", () => {
    let e: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 5, at: AT }];
    e = ok(e, spend(e, "play", PID, T, AT));
    for (const id of ["pa000001", "pa000002"]) e = ok(e, spend(e, "play", id, T, AT));
    expect(spend(e, "play", PID, T, AT)).toEqual({ ok: true, entries: [] });
    expect(spend(e, "play", PID, "2026-12-13", AT)).toEqual({ ok: true, entries: [] });
    // A paid play resent is also free of a second charge.
    e = ok(e, spend(e, "play", "pa000003", T, AT));
    expect(spend(e, "play", "pa000003", T, AT)).toEqual({ ok: true, entries: [] });
  });
  it("a round without the clock costs two credits; a free round covers it like any other", () => {
    expect(spend([], "untimed", PID, T, AT)).toEqual({ ok: true, entries: [{ reason: "freePlay", ref: `${T}#${PID}`, kind: "free", delta: 0, at: AT }] });
    let e: Entry[] = [{ reason: "ad", ref: `${T}#1`, kind: "free", delta: 1, at: AT }];
    for (const id of ["pa000001", "pa000002", "pa000003"]) e = ok(e, spend(e, "play", id, T, AT));
    expect([accessFor(e, T, AT), accessFor(e, T, AT, "untimed")]).toEqual(["credit", "locked"]);
    expect(errorOf(spend(e, "untimed", PID, T, AT))).toBe("insufficient");
    // Earned credits first, then bought ones.
    e = [...e, purchaseEntry("o1", 1, AT)];
    expect(accessFor(e, T, AT, "untimed")).toBe("credit");
    e = ok(e, spend(e, "untimed", PID, T, AT));
    expect(e.slice(-2).map((x) => [x.reason, x.kind, x.delta])).toEqual([["play", "free", -1], ["play", "paid", -1]]);
    expect(replay(e).total).toBe(0);
    expect(spend(e, "untimed", PID, T, AT)).toEqual({ ok: true, entries: [] });
  });
  it("bad play ids and unknown sinks are refused", () => {
    expect(errorOf(spend([], "play", "x", T, AT))).toBe("badTarget");
    expect(errorOf(spend([], "play", "has space!", T, AT))).toBe("badTarget");
    expect(errorOf(spend([], "unlock", "stud", T, AT))).toBe("unknownSink");
  });
  it("no pass entries: access never reads \"pass\"", () => {
    expect(replay([])).toMatchObject({ passUntil: null });
    expect(accessFor([], T, AT)).toBe("freePlay");
  });
});

describe("passes", () => {
  const P1 = paidEntry({ orderId: "o1", productId: "pass30", credits: 0 }, "2026-12-01T00:00:00.000Z");
  const P2 = paidEntry({ orderId: "o2", productId: "pass30", credits: 0 }, "2026-12-10T00:00:00.000Z");
  it("passes chain, end is exclusive, and pass plays leave the free plays alone", () => {
    expect(passWindows([P1, P2]).map((w) => w.end)).toEqual(["2026-12-31T00:00:00.000Z", "2027-01-30T00:00:00.000Z"]);
    expect(replay([P1, P2]).passUntil).toBe("2027-01-30T00:00:00.000Z");
    expect(accessFor([P1], T, "2026-12-30T23:59:59.000Z")).toBe("pass");
    expect(accessFor([P1], "2026-12-31", "2026-12-31T00:00:00.000Z")).toBe("freePlay");
    expect(spend([P1], "untimed", "p1234567", T, AT)).toMatchObject({ ok: true, entries: [{ reason: "passPlay", delta: 0 }] });
    const e = ok([P1], spend([P1], "play", "p1234567", T, AT));
    expect(e.at(-1)).toMatchObject({ reason: "passPlay", ref: `${T}#p1234567@o1`, delta: 0 });
    expect(freePlaysLeft(e, T)).toBe(3);
  });
  it("refunding the first pass ends it at the refund; the next one starts there, not at its own payment", () => {
    const e = [P1, P2, refundEntry("o1:0", 0, AT)];
    expect(passWindows(e)).toEqual([{ orderId: "o2", start: AT, end: "2027-01-11T03:00:00.000Z" }]);
    expect(replay([P1, refundEntry("o1:0", 0, AT)]).passUntil).toBeNull();
  });
  describe("a refunded pass keeps the days it ran for the passes chained after it", () => {
    const day = (n: number) => new Date(Date.parse("2026-12-01T00:00:00.000Z") + n * 86_400_000).toISOString();
    const pass = (id: string, n: number) => paidEntry({ orderId: id, productId: "pass30", credits: 0 }, day(n));
    const A = pass("a", 0);
    const B = pass("b", 10);
    it("A bought day 0, B day 10 (runs 30-60), A refunded day 20: B runs 20-50", () => {
      expect(passWindows([A, B])).toEqual([
        { orderId: "a", start: day(0), end: day(30) },
        { orderId: "b", start: day(30), end: day(60) },
      ]);
      expect(passWindows([A, B, refundEntry("a:0", 0, day(20))])).toEqual([{ orderId: "b", start: day(20), end: day(50) }]);
      // B's unused days are counted on its new window: 30 of them on day 20.
      expect(refundFor([A, B, refundEntry("a:0", 0, day(20))], { orderId: "b", productId: "pass30", credits: 0, amount: 6900 }, 0, day(20)).amount).toBe(6900);
      expect(refundFor([A, B, refundEntry("a:0", 0, day(20))], { orderId: "b", productId: "pass30", credits: 0, amount: 6900 }, 0, day(35)).amount).toBe(3450);
    });
    it("refunding the last pass leaves the earlier ones where they were", () => {
      expect(passWindows([A, B, refundEntry("b:0", 0, day(40))])).toEqual([{ orderId: "a", start: day(0), end: day(30) }]);
    });
    it("refunding a chained pass before it starts (full refund) moves no one: earlier passes stay, a later one takes its place", () => {
      const C = pass("c", 15);
      expect(passWindows([A, B, refundEntry("b:0", 0, day(20))])).toEqual([{ orderId: "a", start: day(0), end: day(30) }]);
      expect(passWindows([A, B, C, refundEntry("b:0", 0, day(20))])).toEqual([
        { orderId: "a", start: day(0), end: day(30) },
        { orderId: "c", start: day(30), end: day(60) },
      ]);
    });
  });
  it("pass refunds: full within 7 days if unused, else the unused days", () => {
    const o = { orderId: "o1", productId: "pass30", credits: 0, amount: 6900 };
    expect(refundFor([P1], o, 0, "2026-12-05T00:00:00.000Z")).toEqual({ credits: 0, amount: 6900 });
    const used = ok([P1], spend([P1], "play", "p1234567", "2026-12-02", "2026-12-02T00:00:00.000Z"));
    expect(refundFor(used, o, 0, "2026-12-05T00:00:00.000Z")).toEqual({ credits: 0, amount: 5980 }); // 26 days
    expect(refundFor([P1], o, 0, "2026-12-21T00:00:00.000Z")).toEqual({ credits: 0, amount: 2300 }); // 10 days
    expect(refundFor([P1, refundEntry("o1:0", 0, AT)], o, 0, "2026-12-05T00:00:00.000Z")).toEqual({ credits: 0, amount: 0 });
  });
  it("paidEntry: credit packs become purchases", () => {
    expect(paidEntry({ orderId: "o9", productId: "c100", credits: 100 }, AT)).toEqual(purchaseEntry("o9", 100, AT));
    expect(productById("noads")).toBeNull();
    expect(productById("c600")).toBeNull();
  });
});

describe("refunds", () => {
  it("unspent bought credits come back pro rata, once", () => {
    const order = { orderId: "o1", productId: "c270", credits: 270, amount: 9900 };
    let e: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 30, at: AT }, purchaseEntry("o1", 270, AT)];
    expect(refundFor(e, order, 0, AT)).toEqual({ credits: 270, amount: 9900 });
    e = [...e, { reason: "play", ref: `${T}#pa000001`, kind: "paid", delta: -70, at: AT }];
    expect(refundFor(e, order, 0, AT)).toEqual({ credits: 200, amount: Math.floor((9900 * 200) / 270) });
    e = [...e, refundEntry("o1:0", 200, AT)];
    expect(replay(e).paid).toBe(0);
    expect(refundFor(e, order, 0, AT)).toEqual({ credits: 0, amount: 0 });
    // Credits bought later do not bring the refunded part of the order back.
    e = [...e, purchaseEntry("o2", 100, AT)];
    expect(refundFor(e, order, 0, AT).credits).toBe(70);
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

describe("themes", () => {
  const rich: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 30, at: AT }, purchaseEntry("dm_a", 100, AT)];
  it("a theme costs 50 once, earned credits first; buying it again adds nothing", () => {
    const e = ok(rich, spend(rich, "theme", "night-felt", T, AT));
    expect(replay(e)).toMatchObject({ free: 0, paid: 80 });
    expect(boughtTheme(e, "night-felt")).toBe(true);
    expect(spend(e, "theme", "night-felt", T, AT)).toEqual({ ok: true, entries: [] });
    expect(errorOf(spend(e, "theme", "gold", T, AT))).toBe("ok");
    expect(errorOf(spend([], "theme", "gold", T, AT))).toBe("insufficient");
    expect(errorOf(spend(rich, "theme", "Bad Id!", T, AT))).toBe("badTarget");
  });
  it("purchases survive the saved-data check", () => {
    const e = ok(rich, spend(rich, "theme", "night-felt", T, AT));
    expect(sanitizeEntries(e)).toEqual(e);
    expect(errorOf(spend(rich, "streakGuard", "2026-12-11", T, AT))).toBe("unknownSink");
  });
});

describe("skin passes", () => {
  const DAY = 86_400_000;
  const later = (days: number) => new Date(Date.parse(AT) + days * DAY).toISOString();
  const order = (orderId: string, productId: string) => {
    const p = productById(productId)!;
    return { orderId, productId, credits: p.credits, amount: p.price };
  };
  const buy = (orderId: string, productId: string, at = AT) => paidEntry(order(orderId, productId), at);
  /** The won a refund gives: `credits` left at 39 won, and `share` of the rest of the price. */
  const back = (o: { amount: number; credits: number }, credits: number, share: number) => ({ credits, amount: credits * 39 + Math.floor((o.amount - o.credits * 39) * share) });
  const card = order("dm_c", "midnight-card-7");
  const bought = [buy("dm_c", "midnight-card-7")];
  const used = (n: number): Entry => ({ reason: "play", ref: `${T}#used0001`, kind: "paid", delta: -n, at: AT });
  const worn = (entries: readonly Entry[], at: string) => SKINS.map((s) => s.id).filter((id: SkinId) => skinUntil(entries, id, at));

  it("every skin is sold for 1, 7 and 30 days, alone and in its set, and every series fills the same places", () => {
    for (const s of SKINS) {
      expect(passesFor(s.id).map((p) => p.days)).toEqual([...SKIN_DAYS]);
      expect(SKIN_PRODUCTS.filter((p) => p.skins.includes(s.id)).map((p) => p.item)).toEqual([s.id, s.id, s.id, `${s.series}-set`, `${s.series}-set`, `${s.series}-set`]);
    }
    for (const series of SKIN_SERIES) expect(SKINS.filter((s) => s.series === series).map((s) => s.slot).sort()).toEqual(["avatar", "card", "chip", "table"]);
    expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(PRODUCTS.length);
  });
  it("a set costs less than its parts; a longer pass costs more, but less a day", () => {
    for (const set of SKIN_PRODUCTS.filter((p) => p.skins.length > 1)) {
      const parts = set.skins.map((id) => passesFor(id).find((p) => p.days === set.days)!);
      expect(set.price).toBeLessThan(parts.reduce((n, p) => n + p.price, 0));
      expect(set.credits).toBe(parts.reduce((n, p) => n + p.credits, 0));
    }
    for (const p of SKIN_PRODUCTS) {
      const next = passesFor(p.item).find((x) => x.days > p.days);
      if (!next) continue;
      expect(next.price).toBeGreaterThan(p.price);
      expect(next.price / next.days).toBeLessThan(p.price / p.days);
    }
  });
  it("no pass is a cheap way to credits, and short ones over and over least of all", () => {
    const pack = productById("c100")!;
    expect(CREDIT_WON).toBe(pack.price / pack.credits);
    for (const p of SKIN_PRODUCTS) {
      expect(p.credits * CREDIT_WON).toBeLessThanOrEqual(p.price * 0.65);
      const next = passesFor(p.item).find((x) => x.days > p.days);
      if (next) expect(p.price / p.credits).toBeGreaterThanOrEqual(next.price / next.credits);
    }
  });
  it("the skin runs for its days from the payment, then comes off; its credits stay", () => {
    expect(replay(bought)).toMatchObject({ free: 0, paid: card.credits });
    expect(skinUntil(bought, "midnight-card", AT)).toBe(later(7));
    expect(skinUntil(bought, "midnight-card", later(6.99))).toBe(later(7));
    expect(skinUntil(bought, "midnight-card", later(7))).toBeNull();
    expect(skinUntil(bought, "midnight-card", later(-0.01))).toBeNull();
    expect(skinUntil(bought, "royal-card", AT)).toBeNull();
    expect(sanitizeEntries(bought)).toEqual(bought);
    expect(worn([{ ...bought[0], ref: "dm_c@gone" }], AT)).toEqual([]);
  });
  it("bought again while it runs it is added on, alone or in a set; after a gap it starts anew", () => {
    const twice = [...bought, buy("dm_2", "midnight-card-1", later(3))];
    expect(skinUntil(twice, "midnight-card", later(3))).toBe(later(8));
    const set = [...bought, buy("dm_s", "midnight-set-7", later(3))];
    expect(skinUntil(set, "midnight-card", later(3))).toBe(later(14));
    expect(skinUntil(set, "midnight-owl", later(3))).toBe(later(10));
    expect(worn(set, later(11))).toEqual(["midnight-card"]);
    const gap = [...bought, buy("dm_3", "midnight-card-1", later(20))];
    expect(skinUntil(gap, "midnight-card", later(10))).toBeNull();
    expect(skinUntil(gap, "midnight-card", later(20))).toBe(later(21));
  });
  it("a table skin is to be had for money only, and only while its pass runs", () => {
    const rich = [purchaseEntry("dm_a", 100, AT)];
    expect(ownsTheme(ok(rich, spend(rich, "theme", "midnight-table", T, AT)), "midnight-table", AT)).toBe(false);
    expect(ownsTheme([buy("dm_t", "midnight-table-1")], "midnight-table", AT)).toBe(true);
    expect(ownsTheme([buy("dm_t", "midnight-table-1")], "midnight-table", later(1))).toBe(false);
    expect(ownsTheme(ok(rich, spend(rich, "theme", "navy", T, AT)), "navy", later(900))).toBe(true);
  });
  it("refund: the credits left at 39 won, the looks by the days not begun", () => {
    expect(refundFor(bought, card, 0, AT)).toEqual({ credits: card.credits, amount: card.amount });
    expect(refundFor(bought, card, 0, later(0.1))).toEqual(back(card, card.credits, 6 / 7));
    expect(refundFor([...bought, used(5)], card, 0, later(3.5))).toEqual(back(card, card.credits - 5, 3 / 7));
    expect(refundFor([...bought, used(card.credits)], card, 0, later(6.5))).toEqual({ credits: 0, amount: 0 });
  });
  it("refund after the end: only the credits left, within 7 days of the payment", () => {
    const day = order("dm_d", "royal-fox-1");
    const e = [buy("dm_d", "royal-fox-1")];
    expect(refundFor(e, day, 0, later(0.5))).toEqual(back(day, day.credits, 0));
    expect(refundFor(e, day, 0, later(7))).toEqual(back(day, day.credits, 0));
    expect(refundFor(e, day, 0, later(7.01))).toEqual({ credits: 0, amount: 0 });
    const month = order("dm_m", "royal-fox-30");
    expect(refundFor([buy("dm_m", "royal-fox-30")], month, 0, later(15))).toEqual(back(month, month.credits, 0.5));
  });
  it("refund of one added on: what has not started is paid back whole; a set goes by each of its skins", () => {
    const e = [...bought, buy("dm_2", "midnight-card-7", later(1))];
    expect(refundFor(e, { ...card, orderId: "dm_2" }, 0, later(2)).amount).toBe(card.amount);
    // The card waits with 7 days left, the other three have 6.
    const set = [...bought, buy("dm_s", "midnight-set-7", later(1))];
    const o = order("dm_s", "midnight-set-7");
    expect(refundFor(set, o, 0, later(1.5))).toEqual(back(o, o.credits, 25 / 28));
  });
  it("a refund takes the skin off, once; what was added on moves up to it", () => {
    const undone = [...bought, refundEntry("dm_c:0", 20, later(2))];
    expect(worn(undone, later(2))).toEqual([]);
    expect(refundFor(undone, card, 1700, later(2))).toEqual({ credits: 0, amount: 0 });
    const next = [...bought, buy("dm_2", "midnight-card-7", later(1)), refundEntry("dm_c:0", 20, later(2))];
    expect(skinUntil(next, "midnight-card", later(2))).toBe(later(9));
  });
});

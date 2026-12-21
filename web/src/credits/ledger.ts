/**
 * The credit ledger: an append-only list of entries; balances, the no-ads flag and passes are always
 * replayed from it. The app (local mode) and the credits server run these same functions, so a rule
 * is written and tested once. Entries are never edited; a refund is a new negative entry.
 */
import { AD_CAP, AD_GAP_MS, BADGE_IDS, COSTS, EARN, FREE_PLAYS, MILESTONE_CAP, PASS_DAYS, RANK_COUNT, REFUND_DAYS, productById, type EarnSource } from "./catalog";

/** Bought credits ("paid", refundable) are kept apart from earned ones ("free"). */
export type CreditKind = "free" | "paid";

export interface Entry {
  /** What happened: an earn source, a sink, "purchase", "refund" or "admin". */
  reason: string;
  /** Makes the entry unique with reason and kind: a date, a badge id, an order id … */
  ref: string;
  kind: CreditKind;
  /** Credits added (positive) or spent (negative). */
  delta: number;
  /** ISO time. */
  at: string;
}

export interface CreditState {
  free: number;
  paid: number;
  total: number;
  noAds: boolean;
  /** ISO end of the latest pass, or null. */
  passUntil: string | null;
}

export const entryKey = (e: Pick<Entry, "reason" | "ref" | "kind">) => `${e.reason}|${e.ref}|${e.kind}`;

export function replay(entries: readonly Entry[]): CreditState {
  let free = 0;
  let paid = 0;
  for (const e of entries) {
    if (e.kind === "free") free += e.delta;
    else paid += e.delta;
  }
  const noAds = entries.some((e) => e.reason === "noAds" && !refunded(entries, e.ref));
  const windows = passWindows(entries);
  return { free, paid, total: free + paid, noAds, passUntil: windows.at(-1)?.end ?? null };
}

const DAY_MS = 86_400_000;
/** Whether any refund entry ("{orderId}:{n}") exists for the order. */
const refunded = (entries: readonly Entry[], orderId: string) => entries.some((e) => e.reason === "refund" && e.ref.startsWith(`${orderId}:`));

export interface PassWindow {
  orderId: string;
  start: string;
  end: string;
}

/**
 * Unrefunded passes in payment order, each starting when the one before it ends. A refunded pass is
 * not returned but still ran until its refund (none of it if refunded before it started), so the
 * passes after it start no earlier than that.
 */
export function passWindows(entries: readonly Entry[]): PassWindow[] {
  const passes = entries.filter((e) => e.reason === "pass").sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const out: PassWindow[] = [];
  let prevEnd = -Infinity;
  for (const p of passes) {
    const start = Math.max(prevEnd, Date.parse(p.at));
    const end = start + PASS_DAYS * DAY_MS;
    const refundAt = Math.min(...entries.filter((e) => e.reason === "refund" && e.ref.startsWith(`${p.ref}:`)).map((e) => Date.parse(e.at) || -Infinity));
    if (refundAt === Infinity) {
      out.push({ orderId: p.ref, start: new Date(start).toISOString(), end: new Date(end).toISOString() });
      prevEnd = end;
    } else prevEnd = Math.min(end, Math.max(start, refundAt));
  }
  return out;
}

/** The pass running at `at`: start included, end excluded. */
const activePass = (entries: readonly Entry[], at: string) => passWindows(entries).find((w) => Date.parse(w.start) <= Date.parse(at) && Date.parse(at) < Date.parse(w.end));

/** How the next round can be played right now. */
export type Access = "pass" | "freePlay" | "credit" | "locked";

export type LedgerError = "unknownSource" | "badKey" | "already" | "cap" | "tooSoon" | "insufficient" | "unknownSink" | "badTarget";

export type LedgerResult = { ok: true; entries: Entry[] } | { ok: false; error: LedgerError };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Today in Korea (the service's business day): the server's day key, and the app's in remote mode. */
export const koreaToday = (now: Date) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const has = (entries: readonly Entry[], reason: string, ref: string) => entries.some((e) => e.reason === reason && e.ref === ref);
const fail = (error: LedgerError): LedgerResult => ({ ok: false, error });
/** Badge and rank rewards in the 24 hours before `at`. */
const milestones = (entries: readonly Entry[], at: string) => entries.filter((e) => (e.reason === "badge" || e.reason === "rank") && Date.parse(at) - Date.parse(e.at) < 86_400_000).length;
const earned = (reason: string, ref: string, delta: number, at: string): LedgerResult => ({ ok: true, entries: [{ reason, ref, kind: "free", delta, at }] });

/**
 * Free credits for `source`. `key` identifies the event (a date, a badge id, a rank index); `today`
 * is the date on the deciding side (the player's device in local mode, Korea time on the server),
 * `at` the ISO time stamped on the entry.
 */
export function earn(entries: readonly Entry[], source: string, key: string, today: string, at: string): LedgerResult {
  switch (source as EarnSource) {
    case "welcome":
      return has(entries, "welcome", "1") ? fail("already") : earned("welcome", "1", EARN.welcome, at);
    case "ad": {
      const ads = entries.filter((e) => e.reason === "ad");
      const used = ads.filter((e) => e.ref.startsWith(`${today}#`)).length;
      if (used >= AD_CAP) return fail("cap");
      const last = Math.max(-Infinity, ...ads.map((e) => Date.parse(e.at)).filter(Number.isFinite));
      if (Date.parse(at) - last < AD_GAP_MS) return fail("tooSoon");
      return earned("ad", `${today}#${used + 1}`, EARN.ad, at);
    }
    case "daily": {
      // The device's date may be a day off Korea time (time zones, midnight).
      if (!DATE.test(key) || Math.abs(dayNumber(key) - dayNumber(today)) > 1) return fail("badKey");
      return has(entries, "daily", key) ? fail("already") : earned("daily", key, EARN.daily, at);
    }
    case "daily7": {
      if (!DATE.test(key) || Math.abs(dayNumber(key) - dayNumber(today)) > 1) return fail("badKey");
      if (has(entries, "daily7", key)) return fail("already");
      // At most one streak bonus per 7 days, and it needs 7 daily mixes since the last one.
      const last = entries.filter((e) => e.reason === "daily7").map((e) => dayNumber(e.ref));
      const since = last.length ? Math.max(...last) : -Infinity;
      if (dayNumber(key) - since < 7) return fail("tooSoon");
      const days = entries.filter((e) => e.reason === "daily" && dayNumber(e.ref) > since && dayNumber(e.ref) <= dayNumber(key)).length;
      if (days < 7) return fail("tooSoon");
      return earned("daily7", key, EARN.daily7, at);
    }
    case "badge":
      if (!(BADGE_IDS as readonly string[]).includes(key)) return fail("badKey");
      if (has(entries, "badge", key)) return fail("already");
      return milestones(entries, at) >= MILESTONE_CAP ? fail("cap") : earned("badge", key, EARN.badge, at);
    case "rank": {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 1 || index >= RANK_COUNT || String(index) !== key) return fail("badKey");
      if (has(entries, "rank", key)) return fail("already");
      return milestones(entries, at) >= MILESTONE_CAP ? fail("cap") : earned("rank", key, EARN.rank, at);
    }
    default:
      return fail("unknownSource");
  }
}

/** Spends `cost`: earned credits first, then bought ones (bought credits stay refundable longer). */
function charge(state: CreditState, reason: string, ref: string, cost: number, at: string): LedgerResult {
  if (state.total < cost) return fail("insufficient");
  const fromFree = Math.min(Math.max(0, state.free), cost);
  const out: Entry[] = [];
  if (fromFree > 0) out.push({ reason, ref, kind: "free", delta: -fromFree, at });
  if (cost - fromFree > 0) out.push({ reason, ref, kind: "paid", delta: -(cost - fromFree), at });
  return { ok: true, entries: out };
}

const PLAY_REASONS = ["freePlay", "passPlay", "play"];
const PLAY_ID = /^[A-Za-z0-9_-]{8,32}$/;
export const isPlayId = (v: unknown): v is string => typeof v === "string" && PLAY_ID.test(v);

/** The play id inside a play entry's ref: "{today}#{playId}" or "{today}#{playId}@{orderId}". */
const playIdOf = (ref: string) => ref.slice(ref.indexOf("#") + 1).split("@")[0];
const played = (entries: readonly Entry[], playId: string) => entries.some((e) => PLAY_REASONS.includes(e.reason) && playIdOf(e.ref) === playId);

export function freePlaysLeft(entries: readonly Entry[], today: string): number {
  const used = entries.filter((e) => e.reason === "freePlay" && e.ref.startsWith(`${today}#`)).length;
  return Math.max(0, FREE_PLAYS - used);
}

/** How the next round would be paid: pass, then today's free rounds, then a credit. */
export function accessFor(entries: readonly Entry[], today: string, at: string): Access {
  if (activePass(entries, at)) return "pass";
  if (freePlaysLeft(entries, today) > 0) return "freePlay";
  return replay(entries).total >= COSTS.play ? "credit" : "locked";
}

const THEME_ID = /^[a-z0-9-]{1,24}$/;

/** Whether `ref` (a theme id, a guarded date) was bought: the app reads its themes and guards here. */
export const bought = (entries: readonly Entry[], sink: "theme" | "streakGuard", ref: string) => has(entries, sink, ref);

/**
 * Buys a theme (target: its id, once) or a streak guard (target: the missed day it covers, which may
 * be a day or two before `today` once the device's day is allowed for). Buying again adds nothing.
 */
function buy(entries: readonly Entry[], sink: "theme" | "streakGuard", target: string, today: string, at: string): LedgerResult {
  if (!DATE.test(today)) return fail("badKey");
  if (sink === "theme" ? !THEME_ID.test(target) : !DATE.test(target) || Math.abs(dayNumber(target) - dayNumber(today)) > 2) return fail("badTarget");
  if (has(entries, sink, target)) return { ok: true, entries: [] };
  return charge(replay(entries), sink, target, COSTS[sink], at);
}

/** Starts a round. The same `playId` sent again is already paid for and adds nothing. */
export function spend(entries: readonly Entry[], sink: string, playId: string, today: string, at: string): LedgerResult {
  if (sink === "theme" || sink === "streakGuard") return buy(entries, sink, playId, today, at);
  if (sink !== "play") return fail("unknownSink");
  if (!isPlayId(playId)) return fail("badTarget");
  if (!DATE.test(today)) return fail("badKey");
  if (played(entries, playId)) return { ok: true, entries: [] };
  const ref = `${today}#${playId}`;
  const pass = activePass(entries, at);
  // The order of accessFor, with the pass looked up once.
  if (pass) return { ok: true, entries: [{ reason: "passPlay", ref: `${ref}@${pass.orderId}`, kind: "free", delta: 0, at }] };
  if (freePlaysLeft(entries, today) > 0) return { ok: true, entries: [{ reason: "freePlay", ref, kind: "free", delta: 0, at }] };
  return charge(replay(entries), "play", ref, COSTS.play, at);
}

/** Bought credits for a confirmed order (server only). */
export const purchaseEntry = (orderId: string, credits: number, at: string): Entry => ({ reason: "purchase", ref: orderId, kind: "paid", delta: credits, at });

/** An entry for a confirmed order (server only): bought credits, or a delta-0 record of no-ads / a pass. */
export function paidEntry(order: { orderId: string; productId: string; credits: number }, at: string): Entry {
  const kind = productById(order.productId)?.kind;
  if (kind === "noAds" || kind === "pass") return { reason: kind, ref: order.orderId, kind: "paid", delta: 0, at };
  return purchaseEntry(order.orderId, order.credits, at);
}

/** Credits already taken back for an order (one refund entry per refund: "dm_x:0", "dm_x:1" …). */
const takenBack = (entries: readonly Entry[], orderId: string) => entries.filter((e) => e.reason === "refund" && e.ref.startsWith(`${orderId}:`)).reduce((s, e) => s - e.delta, 0);

/**
 * Refund of an order (plan/08-business.md §4.2). Credits: the bought credits still unspent are taken
 * back and paid back pro rata. No-ads: in full within REFUND_DAYS. Pass: in full within REFUND_DAYS
 * if never used, else the unused whole days. `refunded`: won already given back, which Toss will
 * not pay again.
 */
export function refundFor(
  entries: readonly Entry[],
  order: { orderId: string; productId: string; credits: number; amount: number },
  refundedAmount: number,
  at: string,
): { credits: number; amount: number } {
  const kind = productById(order.productId)?.kind;
  const bought = entries.find((e) => e.reason === kind && e.ref === order.orderId);
  const withinWeek = !!bought && Date.parse(at) - Date.parse(bought.at) <= REFUND_DAYS * DAY_MS;
  if (kind === "noAds") return { credits: 0, amount: withinWeek && !refunded(entries, order.orderId) ? order.amount : 0 };
  if (kind === "pass") {
    const w = passWindows(entries).find((x) => x.orderId === order.orderId);
    if (!w) return { credits: 0, amount: 0 };
    if (withinWeek && !entries.some((e) => e.reason === "passPlay" && e.ref.endsWith(`@${order.orderId}`))) return { credits: 0, amount: order.amount };
    const unusedMs = Math.max(0, Date.parse(w.end) - Math.max(Date.parse(at), Date.parse(w.start)));
    return { credits: 0, amount: Math.floor((order.amount * Math.floor(unusedMs / DAY_MS)) / PASS_DAYS) };
  }
  if (kind !== "credits") return { credits: 0, amount: 0 };
  const left = order.amount - refundedAmount;
  const credits = Math.max(0, Math.min(order.credits - takenBack(entries, order.orderId), replay(entries).paid, Math.ceil((order.credits * left) / order.amount)));
  return { credits, amount: Math.min(left, Math.floor((order.amount * credits) / order.credits)) };
}

/** `ref` is the refund's own id: the order id, ":" and its number. */
export const refundEntry = (ref: string, credits: number, at: string): Entry => ({ reason: "refund", ref, kind: "paid", delta: -credits, at });

/** Drops entries already in the list (same reason, ref, kind); keeps the first. */
export function mergeEntries(base: readonly Entry[], add: readonly Entry[]): Entry[] {
  const seen = new Set(base.map(entryKey));
  const out = [...base];
  for (const e of add) {
    if (seen.has(entryKey(e))) continue;
    seen.add(entryKey(e));
    out.push(e);
  }
  return out;
}

/** Keeps only well-formed entries (saved data and server answers are untrusted). */
export function sanitizeEntries(raw: unknown): Entry[] {
  if (!Array.isArray(raw)) return [];
  const out: Entry[] = [];
  for (const e of raw) {
    if (typeof e !== "object" || e === null) continue;
    const { reason, ref, kind, delta, at } = e as Record<string, unknown>;
    if (typeof reason !== "string" || !/^[a-z0-9]{1,16}$/i.test(reason)) continue;
    if (typeof ref !== "string" || ref.length > 80) continue;
    if (kind !== "free" && kind !== "paid") continue;
    if (typeof delta !== "number" || !Number.isInteger(delta) || Math.abs(delta) > 1_000_000) continue;
    if (typeof at !== "string" || at.length > 40) continue;
    out.push({ reason, ref, kind, delta, at });
  }
  return mergeEntries([], out);
}

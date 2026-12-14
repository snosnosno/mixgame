/**
 * The credit ledger: an append-only list of entries; balances, unlocks and passes are always
 * replayed from it. The app (local mode) and the credits server run these same functions, so a rule
 * is written and tested once. Entries are never edited; a refund is a new negative entry.
 */
import { AD_CAP, AD_GAP_MS, allPacksCost, BADGE_IDS, COSTS, DRILL_CAP, EARN, isPackId, MILESTONE_CAP, PACK_IDS, RANK_COUNT, type EarnSource, type PackId, type SinkId } from "./catalog";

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
  unlocked: PackId[];
  /** Packs with a day pass, by date ("2026-12-12"). */
  dayPasses: { pack: PackId; date: string }[];
  noAds: boolean;
}

export const entryKey = (e: Pick<Entry, "reason" | "ref" | "kind">) => `${e.reason}|${e.ref}|${e.kind}`;

export function replay(entries: readonly Entry[]): CreditState {
  let free = 0;
  let paid = 0;
  const unlocked = new Set<PackId>();
  const dayPasses: { pack: PackId; date: string }[] = [];
  let noAds = false;
  const seenPass = new Set<string>();
  for (const e of entries) {
    if (e.kind === "free") free += e.delta;
    else paid += e.delta;
    // One pack, or the packs of a bundle ("stud+27").
    if (e.reason === "unlock") for (const p of e.ref.split("+")) if (isPackId(p)) unlocked.add(p);
    if (e.reason === "day" && !seenPass.has(e.ref)) {
      const [pack, date] = e.ref.split(":");
      if (isPackId(pack) && date) {
        dayPasses.push({ pack, date });
        seenPass.add(e.ref);
      }
    }
    if (e.reason === "noAds") noAds = true;
  }
  return { free, paid, total: free + paid, unlocked: PACK_IDS.filter((p) => unlocked.has(p)), dayPasses, noAds };
}

export type LedgerError = "unknownSource" | "badKey" | "already" | "cap" | "tooSoon" | "insufficient" | "unknownSink" | "badTarget";

export type LedgerResult = { ok: true; entries: Entry[] } | { ok: false; error: LedgerError };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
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
    case "legacy":
      return has(entries, source, "1") ? fail("already") : earned(source, "1", EARN[source as "welcome"], at);
    case "drill": {
      const used = entries.filter((e) => e.reason === "drill" && e.ref.startsWith(`${today}#`)).length;
      if (used >= DRILL_CAP) return fail("cap");
      return earned("drill", `${today}#${used + 1}`, EARN.drill, at);
    }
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

export function spend(entries: readonly Entry[], sink: string, target: string, today: string, at: string): LedgerResult {
  const state = replay(entries);
  switch (sink as SinkId) {
    case "unlock":
      if (!isPackId(target)) return fail("badTarget");
      if (state.unlocked.includes(target)) return fail("already");
      return charge(state, "unlock", target, COSTS.unlock, at);
    case "all": {
      const closed = PACK_IDS.filter((p) => !state.unlocked.includes(p));
      const cost = allPacksCost(closed.length);
      return cost === null ? fail("already") : charge(state, "unlock", closed.join("+"), cost, at);
    }
    case "day": {
      if (!isPackId(target)) return fail("badTarget");
      if (state.unlocked.includes(target)) return fail("already");
      const ref = `${target}:${today}`;
      if (has(entries, "day", ref)) return fail("already");
      return charge(state, "day", ref, COSTS.day, at);
    }
    case "noAds":
      return state.noAds ? fail("already") : charge(state, "noAds", "1", COSTS.noAds, at);
    default:
      return fail("unknownSink");
  }
}

/** Bought credits for a confirmed order (server only). */
export const purchaseEntry = (orderId: string, credits: number, at: string): Entry => ({ reason: "purchase", ref: orderId, kind: "paid", delta: credits, at });

/** Credits already taken back for an order (one refund entry per refund: "dm_x:0", "dm_x:1" …). */
const takenBack = (entries: readonly Entry[], orderId: string) => entries.filter((e) => e.reason === "refund" && e.ref.startsWith(`${orderId}:`)).reduce((s, e) => s - e.delta, 0);

/**
 * Refund of an order (plan/08-business.md §4.2): the bought credits still unspent, up to what is
 * left of the order's credits, are taken back and paid back pro rata. `refunded`: won already given
 * back, which Toss will not pay again.
 */
export function refundFor(entries: readonly Entry[], order: { orderId: string; credits: number; amount: number }, refunded = 0): { credits: number; amount: number } {
  const left = order.amount - refunded;
  const credits = Math.max(0, Math.min(order.credits - takenBack(entries, order.orderId), replay(entries).paid, Math.ceil((order.credits * left) / order.amount)));
  return { credits, amount: Math.min(left, Math.floor((order.amount * credits) / order.credits)) };
}

/** `ref` is the refund's own id: the order id, ":" and its number. */
export const refundEntry = (ref: string, credits: number, at: string): Entry => ({ reason: "refund", ref, kind: "paid", delta: -credits, at });

/** How a game can be played right now. */
export type Access = "free" | "unlocked" | "dayPass" | "locked";

export function accessFor(state: CreditState, pack: PackId | null, today: string | null): Access {
  if (!pack) return "free";
  if (state.unlocked.includes(pack)) return "unlocked";
  if (today && state.dayPasses.some((d) => d.pack === pack && d.date === today)) return "dayPass";
  return "locked";
}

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

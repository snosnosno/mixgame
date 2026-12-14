"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { localDateString } from "@/drills/daily/daily";
import { isPackId, packFor, PRODUCTS, type PackId } from "@/credits/catalog";
import { accessFor, earn as earnLocal, replay, sanitizeEntries, spend as spendLocal, type Access, type CreditState, type Entry, type LedgerError } from "@/credits/ledger";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { api, ApiError, openPayment, remoteMode } from "@/credits/client";

export const CREDITS_KEY = "mixgame-credits";

export type CreditResult = { ok: true } | { ok: false; error: LedgerError | string };

interface CreditsStore {
  /** The ledger: on this device in local mode, a copy of the server's in remote mode. */
  entries: Entry[];
  /** Remote mode: the anonymous account. */
  accountId: string | null;
  token: string | null;
  /** Free showdown tries used, by date: one per locked pack a day. */
  trials: Record<string, PackId[]>;
  /** False when the server could not be reached (the cached ledger is shown). */
  online: boolean;
  ready: boolean;
  init: (hasRecords: boolean) => Promise<void>;
  refresh: () => Promise<void>;
  earn: (source: string, key?: string) => Promise<CreditResult>;
  spend: (sink: string, target?: string) => Promise<CreditResult>;
  takeTrial: (pack: PackId) => void;
  buy: (productId: string, orderName: string) => Promise<CreditResult>;
  confirm: (p: { paymentKey: string; orderId: string; amount: number }) => Promise<CreditResult & { credits?: number }>;
  /** Moves this device to another account with its recovery code (remote mode). */
  restore: (token: string) => Promise<CreditResult>;
}

const today = () => localDateString(new Date());
const fail = (e: unknown): CreditResult => ({ ok: false, error: e instanceof ApiError ? e.code : "error" });

export const useCredits = create<CreditsStore>()(
  persist(
    (set, get) => {
      /** Remote call with the account; keeps the server's ledger when it answers with an error too. */
      async function remote(fn: (token: string) => Promise<Entry[]>): Promise<CreditResult> {
        const token = get().token;
        if (!token) return { ok: false, error: "noAccount" };
        try {
          set({ entries: await fn(token), online: true });
          return { ok: true };
        } catch (e) {
          if (e instanceof ApiError && e.entries) set({ entries: e.entries, online: true });
          if (e instanceof ApiError && e.code === "offline") set({ online: false });
          return fail(e);
        }
      }

      return {
        entries: [],
        accountId: null,
        token: null,
        trials: {},
        online: true,
        ready: false,

        init: async (hasRecords) => {
          if (!CREDITS_ENABLED) {
            set({ ready: true });
            return;
          }
          if (remoteMode() && !get().token) {
            try {
              const a = await api.createAccount();
              set({ accountId: a.accountId, token: a.token, entries: [] });
            } catch {
              set({ online: false, ready: true });
              return;
            }
          }
          if (remoteMode()) await get().refresh();
          // Records on the very first visit with credits are from before credits; later ones are not.
          if (!get().entries.some((e) => e.reason === "welcome")) {
            if (hasRecords) await get().earn("legacy");
            await get().earn("welcome");
          }
          // Keep only this week's trial dates.
          const keep = Object.keys(get().trials).sort().slice(-7);
          set({ ready: true, trials: Object.fromEntries(keep.map((d) => [d, get().trials[d]])) });
        },

        refresh: async () => {
          if (!remoteMode()) return;
          await remote(async (token) => {
            const r = await api.state(token);
            if (r.accountId) set({ accountId: r.accountId });
            return r.entries;
          });
        },

        earn: async (source, key = "") => {
          if (remoteMode()) return remote((token) => api.earn(token, source, key));
          const r = earnLocal(get().entries, source, key, today(), new Date().toISOString());
          if (!r.ok) return r;
          set({ entries: [...get().entries, ...r.entries] });
          return { ok: true };
        },

        spend: async (sink, target = "") => {
          if (remoteMode()) return remote((token) => api.spend(token, sink, target));
          const r = spendLocal(get().entries, sink, target, today(), new Date().toISOString());
          if (!r.ok) return r;
          set({ entries: [...get().entries, ...r.entries] });
          return { ok: true };
        },

        takeTrial: (pack) => {
          const d = today();
          const used = get().trials[d] ?? [];
          if (!used.includes(pack)) set({ trials: { ...get().trials, [d]: [...used, pack] } });
        },

        buy: async (productId, orderName) => {
          const token = get().token;
          if (!remoteMode() || !token) return { ok: false, error: "noAccount" };
          if (!PRODUCTS.some((p) => p.id === productId)) return { ok: false, error: "badProduct" };
          try {
            const order = await api.order(token, productId);
            await openPayment({ orderId: order.orderId, amount: order.amount, orderName });
            return { ok: true };
          } catch (e) {
            return fail(e);
          }
        },

        confirm: async (p) => {
          const token = get().token;
          if (!token) return { ok: false, error: "noAccount" };
          try {
            const r = await api.confirm(token, p);
            set({ entries: r.entries, online: true });
            return { ok: true, credits: r.credits };
          } catch (e) {
            return fail(e);
          }
        },

        restore: async (token) => {
          try {
            const r = await api.state(token.trim());
            set({ token: token.trim(), accountId: r.accountId, entries: r.entries, online: true });
            return { ok: true };
          } catch (e) {
            return fail(e);
          }
        },
      };
    },
    {
      name: CREDITS_KEY,
      version: 1,
      skipHydration: true,
      partialize: ({ entries, accountId, token, trials }) => ({ entries, accountId, token, trials }),
      // Saved data is untrusted: keep well-formed parts only.
      merge: (persisted, current) => {
        const p = (typeof persisted === "object" && persisted !== null ? persisted : {}) as Record<string, unknown>;
        const trials: Record<string, PackId[]> = {};
        if (typeof p.trials === "object" && p.trials !== null)
          for (const [d, v] of Object.entries(p.trials as Record<string, unknown>))
            if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Array.isArray(v)) trials[d] = v.filter(isPackId);
        const str = (v: unknown) => (typeof v === "string" && v.length <= 200 ? v : null);
        return { ...current, entries: sanitizeEntries(p.entries), accountId: str(p.accountId), token: str(p.token), trials };
      },
    },
  ),
);

/** Balances, unlocks and passes, replayed from the ledger. */
export const useCreditState = (): CreditState => {
  const entries = useCredits((s) => s.entries);
  return replay(entries);
};

/** How a game can be played today: free (credits off), unlocked, day pass or locked. */
export function useAccess(variant: string, date: string | null): Access {
  const entries = useCredits((s) => s.entries);
  return CREDITS_ENABLED ? accessFor(replay(entries), packFor(variant), date) : "free";
}

/** Whether today's free showdown try for this game's pack is still unused. */
export function useTrialLeft(variant: string, date: string | null): boolean {
  const used = useCredits((s) => (date ? s.trials[date] : undefined));
  const pack = packFor(variant);
  return !!pack && !!date && !(used ?? []).includes(pack);
}

/**
 * Claims every badge and rank reward the progress has earned and the ledger does not have yet (so
 * players who earned them before credits came get them at their next finished game). Returns the
 * credits added.
 */
export async function claimProgress(earnedBadges: readonly string[], rankIndex: number): Promise<number> {
  if (!CREDITS_ENABLED) return 0;
  const s = useCredits.getState();
  const before = replay(s.entries).total;
  const has = (reason: string, ref: string) => useCredits.getState().entries.some((e) => e.reason === reason && e.ref === ref);
  const due = [...earnedBadges.map((id) => ["badge", id]), ...Array.from({ length: rankIndex }, (_, i) => ["rank", String(i + 1)])];
  for (const [reason, ref] of due) {
    if (has(reason, ref)) continue;
    const r = await s.earn(reason, ref);
    if (!r.ok && r.error !== "already") break; // today's cap or offline: the next game claims the rest
  }
  return replay(useCredits.getState().entries).total - before;
}

/** Earns one source and returns the credits it added (0 when capped, already earned or offline). */
export async function earnCredits(source: string, key = ""): Promise<number> {
  if (!CREDITS_ENABLED) return 0;
  const before = replay(useCredits.getState().entries).total;
  await useCredits.getState().earn(source, key);
  return replay(useCredits.getState().entries).total - before;
}

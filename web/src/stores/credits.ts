"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { localDateString } from "@/drills/daily/daily";
import { isAvatarId, isCardSkinId, isChipSkinId, isTableSkinId, PRODUCTS, SKINS, type AvatarId, type CardSkinId, type ChipSkinId, type RoundSink, type SkinId, type ThemeId } from "@/credits/catalog";
import { accessFor, earn as earnLocal, freePlaysLeft, koreaToday, ownsTheme, replay, sanitizeEntries, skinUntil, spend as spendLocal, type Access, type CreditState, type Entry, type LedgerError } from "@/credits/ledger";
import { CREDITS_ENABLED } from "@/credits/enabled";
import type { WindowMethod } from "@/credits/payMethods";
import { api, ApiError, isCancelMessage, openPayment, PaymentStopped, remoteMode, type Buyer, type Transfer } from "@/credits/client";
import { accessToken, auth, authEnabled } from "@/auth/supabase";
import { useToday } from "@/lib/useToday";
import { useSettings } from "./settings";

export const CREDITS_KEY = "mixgame-credits";

export type CreditResult = { ok: true } | { ok: false; error: LedgerError | string };

interface CreditsStore {
  /** The ledger: on this device in local mode, a copy of the server's in remote mode. */
  entries: Entry[];
  /** Remote mode: the account, anonymous or a member's. */
  accountId: string | null;
  /** The anonymous account's token; null once logged in (the member's Supabase token is used then). */
  token: string | null;
  /** Logged in (ADR-0008): buying needs it. */
  member: { email: string } | null;
  /** False when the server could not be reached (the cached ledger is shown). */
  online: boolean;
  ready: boolean;
  init: () => Promise<void>;
  refresh: () => Promise<void>;
  earn: (source: string, key?: string) => Promise<CreditResult>;
  spend: (sink: string, target?: string) => Promise<CreditResult>;
  /** Starts a round: pass, today's free round or credits. The same playId again is free. */
  play: (playId: string, sink?: RoundSink) => Promise<CreditResult>;
  /** `detail`: the payment window's own words when it stopped. */
  buy: (productId: string, orderName: string, buyer: Buyer, method: WindowMethod, onOpen: () => void) => Promise<CreditResult & { detail?: string }>;
  /** Orders by bank transfer. The operator gives the product once the money is in. */
  transfer: (productId: string, payer: string) => Promise<{ ok: true; transfer: Transfer } | { ok: false; error: string }>;
  /** Asks the server whether an order was paid. "waiting": no clear answer yet, asking again is safe. */
  confirm: (orderId: string) => Promise<CreditResult & { credits?: number; productId?: string }>;
  /** Moves this device to another account with its recovery code (remote mode). */
  restore: (token: string) => Promise<CreditResult>;
  /** After a Supabase login or sign-up: this device's account becomes the member's (or the member's own is used). */
  link: () => Promise<CreditResult & { linked?: "new" | "existing" }>;
  /** Logs out and starts a fresh anonymous account on this device. */
  signOut: () => Promise<void>;
  /** Deletes the member's account on the server, then goes on like signOut. `giveUp`: with what was bought and is left. */
  withdraw: (giveUp: boolean) => Promise<CreditResult>;
  /** The token calls go with: the member's access token, or the anonymous one. */
  currentToken: () => Promise<string | null>;
}

/** The result page asks again when PortOne has no answer yet. */
const CONFIRM_EVERY_MS = 2000;
const CONFIRM_TRIES = 4;

/** The day the credit ledger counts free rounds and ads on: the server's (Korea) in remote mode, the device's in local mode. */
export const creditToday = (now: Date) => (remoteMode() ? koreaToday(now) : localDateString(now));
/** creditToday, read after hydration like useToday. null until then. */
export const useCreditToday = () => useToday(creditToday);
const today = () => creditToday(new Date());
const fail = (e: unknown): CreditResult => ({ ok: false, error: e instanceof ApiError ? e.code : "error" });

export const useCredits = create<CreditsStore>()(
  persist(
    (set, get) => {
      /** Remote call with the account; keeps the server's ledger when it answers with an error too. */
      async function remote(fn: (token: string) => Promise<Entry[]>): Promise<CreditResult> {
        const token = await get().currentToken();
        // No account yet because the server was out of reach at start: that is still "offline".
        if (!token) return { ok: false, error: get().online ? "noAccount" : "offline" };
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
        member: null,
        online: true,
        ready: false,

        currentToken: async () => {
          if (!get().member) return get().token;
          const jwt = await accessToken().catch(() => null);
          if (jwt) return jwt;
          // Logged out elsewhere or the session ended: back to a fresh anonymous account.
          set({ member: null, token: null, accountId: null, entries: [] });
          await get().init();
          return get().token;
        },

        init: async () => {
          if (!CREDITS_ENABLED) {
            set({ ready: true });
            return;
          }
          let fresh = false; // the new account came with its ledger
          if (remoteMode() && !get().token && !get().member) {
            try {
              const a = await api.createAccount();
              fresh = true;
              set({ accountId: a.accountId, token: a.token, entries: a.entries, online: true });
            } catch {
              set({ online: false, ready: true });
              return;
            }
          }
          if (remoteMode() && !fresh) await get().refresh();
          // With a server they come with the sign-up (ADR-0010).
          if (!remoteMode() && !get().entries.some((e) => e.reason === "welcome")) await get().earn("welcome");
          set({ ready: true });
        },

        refresh: async () => {
          if (!remoteMode()) return;
          await remote(async (token) => {
            const r = await api.state(token);
            if (r.accountId) set({ accountId: r.accountId });
            if (get().member && r.member) set({ member: r.member });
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

        play: async (playId, sink = "play") => {
          // The first visit was offline, so there is no account yet: try once more before giving up.
          if (remoteMode() && !get().token && !get().member) {
            await get().init();
            if (!get().token) return { ok: false, error: "offline" };
          }
          return get().spend(sink, playId);
        },

        buy: async (productId, orderName, buyer, method, onOpen) => {
          const { member } = get();
          if (!member) return { ok: false, error: "loginRequired" };
          const token = await get().currentToken();
          if (!remoteMode() || !token) return { ok: false, error: "noAccount" };
          if (!PRODUCTS.some((p) => p.id === productId)) return { ok: false, error: "badProduct" };
          try {
            const order = await api.order(token, productId);
            await openPayment({ orderId: order.orderId, amount: order.amount, orderName }, { ...buyer, email: member.email }, method, onOpen);
            return { ok: true };
          } catch (e) {
            if (e instanceof PaymentStopped) return isCancelMessage(e.message) ? { ok: false, error: "canceled" } : { ok: false, error: "stopped", detail: e.message };
            return fail(e);
          }
        },

        transfer: async (productId, payer) => {
          if (!get().member) return { ok: false, error: "loginRequired" };
          const token = await get().currentToken();
          if (!remoteMode() || !token) return { ok: false, error: "noAccount" };
          try {
            return { ok: true, transfer: await api.transfer(token, productId, payer) };
          } catch (e) {
            return { ok: false, error: e instanceof ApiError ? e.code : "error" };
          }
        },

        confirm: async (orderId) => {
          let last: CreditResult = { ok: false, error: "waiting" };
          for (let i = 0; i < CONFIRM_TRIES; i++) {
            if (i > 0) await new Promise((r) => setTimeout(r, CONFIRM_EVERY_MS));
            const token = await get().currentToken();
            if (!token) return { ok: false, error: get().online ? "noAccount" : "offline" };
            try {
              const r = await api.confirm(token, orderId);
              if (r.elsewhere) return { ok: false, error: "elsewhere" };
              set({ entries: r.entries, online: true });
              return { ok: true, credits: r.credits, productId: r.productId };
            } catch (e) {
              last = fail(e);
              // A clear answer. Without one the same request is sent again: the server counts it once.
              if (e instanceof ApiError && !["offline", "waiting", "tooSoon", "server"].includes(e.code)) return last;
            }
          }
          return last;
        },

        link: async () => {
          const jwt = await accessToken().catch(() => null);
          if (!jwt) return { ok: false, error: "badLogin" };
          try {
            let anonymous = get().token;
            if (!anonymous) {
              await get().init();
              anonymous = get().token;
            }
            let r;
            try {
              r = await api.link(anonymous ?? "", jwt);
            } catch (e) {
              // This device's anonymous account is gone (an old recovery code): link from a new one.
              if (!(e instanceof ApiError && e.code === "unauthorized")) throw e;
              const a = await api.createAccount();
              r = await api.link(a.token, jwt);
            }
            set({ accountId: r.accountId, token: null, member: { email: "" }, online: true });
            await get().refresh();
            return { ok: true, linked: r.linked };
          } catch (e) {
            return fail(e);
          }
        },

        signOut: async () => {
          await (await auth()).signOut().catch(() => undefined);
          set({ member: null, token: null, accountId: null, entries: [] });
          await get().init();
        },

        withdraw: async (giveUp) => {
          const jwt = await accessToken().catch(() => null);
          if (!jwt) return { ok: false, error: "badLogin" };
          try {
            await api.deleteAccount(jwt, giveUp);
          } catch (e) {
            return fail(e);
          }
          await get().signOut();
          return { ok: true };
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
      version: 2,
      // Version 1 also saved pack trials; merge keeps only what version 2 knows.
      // Unchecked here on purpose: merge below sanitizes whatever was saved.
      migrate: (persisted) => persisted as Pick<CreditsStore, "entries" | "accountId" | "token" | "member">,
      skipHydration: true,
      partialize: ({ entries, accountId, token, member }) => ({ entries, accountId, token, member }),
      // Saved data is untrusted: keep well-formed parts only.
      merge: (persisted, current) => {
        const p = (typeof persisted === "object" && persisted !== null ? persisted : {}) as Record<string, unknown>;
        const str = (v: unknown) => (typeof v === "string" && v.length <= 200 ? v : null);
        const m = p.member as { email?: unknown } | null | undefined;
        const member = m && typeof m.email === "string" && m.email.length <= 254 ? { email: m.email } : null;
        return { ...current, entries: sanitizeEntries(p.entries), accountId: str(p.accountId), token: str(p.token), member };
      },
    },
  ),
);

/** Whether signing up would bring the welcome credits: an anonymous account that never got them. */
export function useSignupBonus(): boolean {
  const open = useCredits((s) => s.ready && !s.member && !s.entries.some((e) => e.reason === "welcome"));
  return CREDITS_ENABLED && remoteMode() && authEnabled() && open;
}

/** Balances and the pass end, replayed from the ledger. */
export const useCreditState = (): CreditState => {
  const entries = useCredits((s) => s.entries);
  return replay(entries);
};

/** A new round's id: the server charges each id once, so a resent start costs nothing more. */
// getRandomValues, not randomUUID: that one needs a secure context (plain-http LAN dev would throw).
const PLAY_ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
export const newPlayId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => PLAY_ID_CHARS[b & 63]).join("");

/** How the next round would be paid; "free" with credits off, null while the date is unknown (not locked). */
// shortcut: decided at render time, so the screen doesn't flip at the exact moment a pass ends (play re-checks the time, so nothing is charged wrongly); add a timer at passUntil if players notice.
export function useAccess(today: string | null, sink: RoundSink = "play"): Access | "free" | null {
  const entries = useCredits((s) => s.entries);
  if (!CREDITS_ENABLED) return "free";
  if (!today) return null;
  return accessFor(entries, today, new Date().toISOString(), sink);
}

/** Today's free rounds left. */
export function useFreePlaysLeft(today: string | null): number {
  const entries = useCredits((s) => s.entries);
  return today ? freePlaysLeft(entries, today) : 0;
}

/** A pass running now: no banner. */
// shortcut: decided at render time, so ads don't come back at the exact moment a pass ends; add a timer at passUntil if that matters.
export function useAdFree(): boolean {
  const entries = useCredits((s) => s.entries);
  if (!CREDITS_ENABLED) return false;
  const { passUntil } = replay(entries);
  return passUntil !== null && Date.parse(passUntil) > new Date().getTime();
}

/**
 * The theme on screen: the picked one, while this account may use it (another account on this device may not, and a skin
 * pass ends). The pick itself stays, so a new pass puts the skin back on.
 */
// shortcut: like useAdFree, decided at render time: a skin comes off at the next screen after its pass ends, not at the very moment.
export function useActiveTheme(): ThemeId | null {
  const picked = useSettings((s) => s.theme);
  const entries = useCredits((s) => s.entries);
  return CREDITS_ENABLED && picked !== null && ownsTheme(entries, picked, new Date().toISOString()) ? picked : null;
}

/** A picked skin, while a pass for it runs. */
function useWorn<T extends SkinId>(picked: T | null): T | null {
  const entries = useCredits((s) => s.entries);
  return CREDITS_ENABLED && picked !== null && skinUntil(entries, picked, new Date().toISOString()) !== null ? picked : null;
}
/** The card back, the chips and the avatar in use; null is the default. */
export const useActiveCard = (): CardSkinId | null => useWorn(useSettings((s) => s.cardSkin));
export const useActiveChips = (): ChipSkinId | null => useWorn(useSettings((s) => s.chipSkin));
export const useActiveAvatar = (): AvatarId | null => useWorn(useSettings((s) => s.avatar));

/** Paints the page in a theme; null is the default felt. */
export function paintTheme(id: ThemeId | null) {
  if (id) document.documentElement.dataset.theme = id;
  else delete document.documentElement.dataset.theme;
}

/** Tells the 3D tables which card back to draw (dealing/textures.ts cardSkin); null is the default one. */
export function paintCards(id: CardSkinId | null) {
  if (id) document.documentElement.dataset.cards = id;
  else delete document.documentElement.dataset.cards;
}

/** Tells the 3D tables which chips to use (dealing/textures.ts chipSkin); null is the default ones. */
export function paintChips(id: ChipSkinId | null) {
  if (id) document.documentElement.dataset.chips = id;
  else delete document.documentElement.dataset.chips;
}

/** Puts skins on. */
export function wear(ids: readonly SkinId[]) {
  const { setTheme, setCardSkin, setChipSkin, setAvatar } = useSettings.getState();
  for (const id of ids) {
    if (isTableSkinId(id)) setTheme(id);
    else if (isCardSkinId(id)) setCardSkin(id);
    else if (isChipSkinId(id)) setChipSkin(id);
    else if (isAvatarId(id)) setAvatar(id);
  }
}

/** Takes a skin off: back to the default of its place. */
export function takeOff(id: SkinId) {
  const { setTheme, setCardSkin, setChipSkin, setAvatar } = useSettings.getState();
  ({ table: () => setTheme(null), card: () => setCardSkin(null), chip: () => setChipSkin(null), avatar: () => setAvatar(null) })[SKINS.find((s) => s.id === id)!.slot]();
}

/** Earns one source and returns the credits it added (0 when capped, already earned or offline). */
export async function earnCredits(source: string, key = ""): Promise<number> {
  if (!CREDITS_ENABLED) return 0;
  const before = replay(useCredits.getState().entries).total;
  await useCredits.getState().earn(source, key);
  return replay(useCredits.getState().entries).total - before;
}

import { SKINS } from "../../src/credits/catalog";
import { replay, skinUntil } from "../../src/credits/ledger";
import type { Store } from "./store";

/** What deleting an account would take away: a refund on its way, bought credits, or a running pass (rounds or skins). */
export async function heldBy(store: Store, accountId: string, at: string): Promise<"refundPending" | "hasPaidCredits" | "hasPurchase" | null> {
  const [refunds, entries] = await Promise.all([store.refundsOf(accountId), store.entries(accountId)]);
  // A pending refund holds credits that may still come back.
  if (refunds.some((r) => r.status === "pending")) return "refundPending";
  const { paid, passUntil } = replay(entries);
  if (paid > 0) return "hasPaidCredits";
  if ((passUntil && Date.parse(passUntil) > Date.parse(at)) || SKINS.some((s) => skinUntil(entries, s.id, at) !== null)) return "hasPurchase";
  return null;
}

/** Deletes the member's Supabase login with their own token (supabase/0001_delete_own_account.sql). Doing it again changes nothing. Throws when it did not happen. */
export async function deleteLogin(supabaseUrl: string, publishableKey: string, jwt: string, fetcher: typeof fetch): Promise<void> {
  const res = await fetcher(`${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/delete_own_account`, {
    method: "POST",
    headers: { apikey: publishableKey, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`delete login: ${res.status}`);
}

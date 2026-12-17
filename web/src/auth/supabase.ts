/**
 * Member login with Supabase Auth (plan/adr/0008-member-login.md): email and password, needed only to
 * buy. Loaded on demand, so players who never log in don't download it. Only the publishable key is here.
 */
import type { GoTrueClient } from "@supabase/auth-js";

type AuthClient = GoTrueClient;

export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const authEnabled = () => SUPABASE_URL !== "" && KEY !== "";

let client: Promise<AuthClient> | null = null;

/**
 * The one auth client. It also picks up a session from a confirmation or reset link in the address.
 * PKCE: a link only signs in the browser that asked for it, so nobody can plant their session with a link.
 */
export function auth(): Promise<AuthClient> {
  client ??= import("@supabase/auth-js").then(
    ({ AuthClient }) => new AuthClient({ url: `${SUPABASE_URL}/auth/v1`, headers: { apikey: KEY }, storageKey: "mixgame-auth", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }),
  );
  return client;
}

/** The logged-in member's access token (refreshed when needed), or null. */
export async function accessToken(): Promise<string | null> {
  if (!authEnabled()) return null;
  const { data } = await (await auth()).getSession();
  return data.session?.access_token ?? null;
}

/** Where confirmation and reset links send the player back to. */
export const returnUrl = (path: string) => `${window.location.origin}${path}`;

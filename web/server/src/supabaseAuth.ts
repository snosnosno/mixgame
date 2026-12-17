/**
 * Checks a Supabase Auth access token (JWT) against the project's public keys (JWKS), with Web Crypto.
 * Only asymmetric keys (ES256, RS256): a shared secret would have to live in this Worker.
 */

/** What the server uses from a verified token. */
export interface Claims {
  sub: string;
  email: string;
  /** Set by the app at sign-up: when the player agreed to the terms and privacy policy (and is 14 or older). */
  agreedAt: string | null;
}

export type KeySource = (refresh: boolean) => Promise<JsonWebKey[]>;

const ALGS: Record<string, { key: EcKeyImportParams | RsaHashedImportParams; verify: EcdsaParams | AlgorithmIdentifier }> = {
  ES256: { key: { name: "ECDSA", namedCurve: "P-256" }, verify: { name: "ECDSA", hash: "SHA-256" } },
  RS256: { key: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, verify: { name: "RSASSA-PKCS1-v1_5" } },
};

const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
function part(s: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(new TextDecoder().decode(fromB64url(s)));
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Three base64url parts: a JWT, not an anonymous token (those have no dots). */
export const isJwt = (token: string) => /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) && token.length <= 4096;

/** The token's claims when its signature, issuer, audience and expiry hold; null otherwise. */
export async function verifyJwt(token: string, issuer: string, keys: KeySource, nowSec: number): Promise<Claims | null> {
  if (!issuer || !isJwt(token)) return null;
  const [h, p, s] = token.split(".");
  const header = part(h);
  const payload = part(p);
  const alg = ALGS[String(header?.alg)];
  if (!header || !payload || !alg) return null;
  const find = async (refresh: boolean) => (await keys(refresh)).find((k) => (k as { kid?: string }).kid === header.kid && k.kty === (header.alg === "ES256" ? "EC" : "RSA"));
  let jwk: JsonWebKey | undefined;
  try {
    // A key rotated in since the last fetch: ask once more.
    jwk = (await find(false)) ?? (await find(true));
  } catch {
    return null;
  }
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, alg.key, false, ["verify"]);
    if (!(await crypto.subtle.verify(alg.verify, key, fromB64url(s), new TextEncoder().encode(`${h}.${p}`)))) return null;
  } catch {
    return null;
  }
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== issuer || !aud.includes("authenticated") || payload.role !== "authenticated") return null;
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
  if (typeof payload.sub !== "string" || !payload.sub || typeof payload.email !== "string" || !payload.email) return null;
  const meta = payload.user_metadata as Record<string, unknown> | undefined;
  const agreedAt = typeof meta?.agreed_at === "string" && meta.agreed_at.length <= 40 ? meta.agreed_at : null;
  return { sub: payload.sub, email: payload.email.toLowerCase(), agreedAt };
}

let cache: { url: string; at: number; keys: JsonWebKey[] } | null = null;
let failedAt = 0;

/** The project's JWKS, kept for 10 minutes (or fetched again when asked to refresh). */
export function jwksFrom(supabaseUrl: string, fetcher: typeof fetch = fetch): KeySource {
  return async (refresh) => {
    const now = Date.now();
    const fresh = cache && cache.url === supabaseUrl ? now - cache.at : Infinity;
    // Unknown key ids can't make the Worker fetch more than once a minute.
    if (cache && fresh < (refresh ? 60_000 : 600_000)) return cache.keys;
    // A Supabase outage can't make every request wait on it: one try a minute, three seconds each.
    if (now - failedAt < 60_000) {
      if (cache && cache.url === supabaseUrl) return cache.keys;
      throw new Error("jwks unavailable");
    }
    const res = await fetcher(`${supabaseUrl}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
    if (!res || !res.ok) {
      failedAt = now;
      if (cache && cache.url === supabaseUrl) return cache.keys;
      throw new Error(`jwks ${res?.status ?? "unreachable"}`);
    }
    const { keys } = (await res.json()) as { keys?: JsonWebKey[] };
    cache = { url: supabaseUrl, at: now, keys: Array.isArray(keys) ? keys : [] };
    return cache.keys;
  };
}

/**
 * Adds origins to one directive of every Content-Security-Policy line in a _headers file. Used after
 * the build to allow the credits API, whose address is only known from NEXT_PUBLIC_CREDITS_API.
 */
export function addCspSource(headers: string, directive: string, origins: readonly string[]): string {
  const add = origins.filter((o) => /^https?:\/\/(\*\.)?[\w.-]+(:\d+)?$/.test(o));
  if (add.length === 0) return headers;
  return headers.replace(/^(\s*Content-Security-Policy:\s*)(.*)$/gm, (_, head: string, policy: string) => {
    const parts = policy.split(";").map((p) => p.trim());
    const i = parts.findIndex((p) => p.split(/\s+/)[0] === directive);
    if (i >= 0) {
      const have = new Set(parts[i].split(/\s+/));
      parts[i] = [parts[i], ...add.filter((o) => !have.has(o))].join(" ");
    } else parts.splice(1, 0, `${directive} 'self' ${add.join(" ")}`);
    return head + parts.filter(Boolean).join("; ");
  });
}

/** The origin of an API address ("https://api.example/v1/" → "https://api.example"), or null. */
export function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.hostname === "localhost" || u.hostname === "127.0.0.1" ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * Google Publisher Tag hosts for rewarded ads, added only when NEXT_PUBLIC_REWARDED_AD_UNIT is set.
 * Google supports only nonce-based CSP for GPT, which a static site cannot issue; this allowlist is
 * the workable fallback (creatives render in SafeFrame on Google's own domain, src/ads/rewarded.ts).
 * If GPT moves hosts, the ad fails to load and the button says so; nothing else breaks.
 */
export const GPT_CSP: Record<string, readonly string[]> = {
  "script-src": ["https://securepubads.g.doubleclick.net", "https://*.googlesyndication.com", "https://*.doubleclick.net"],
  "connect-src": ["https://*.doubleclick.net", "https://*.googlesyndication.com", "https://*.google.com"],
  "img-src": ["https://*.doubleclick.net", "https://*.googlesyndication.com", "https://*.google.com", "https://*.gstatic.com"],
  "frame-src": ["https://*.doubleclick.net", "https://*.googlesyndication.com", "https://*.google.com"],
};

/** PortOne's SDK and the payment windows it opens: KICC (EasyPay), KG Inicis, Kakao Pay (kakao.com: its test window) and Toss Pay. Added only when NEXT_PUBLIC_PAYMENT_PROVIDER is "portone" (src/credits/client.ts). */
const PORTONE_HOSTS = ["https://*.portone.io", "https://*.iamport.co", "https://*.easypay.co.kr", "https://*.inicis.com", "https://*.kakaopay.com", "https://*.kakao.com", "https://*.toss.im"];
export const PORTONE_CSP: Record<string, readonly string[]> = {
  "script-src": ["https://cdn.portone.io"],
  "connect-src": PORTONE_HOSTS,
  "frame-src": PORTONE_HOSTS,
  "form-action": PORTONE_HOSTS,
};

/** Every directive of `sources` added to the _headers text. */
export const addCspSources = (headers: string, sources: Record<string, readonly string[]>) =>
  Object.entries(sources).reduce((h, [directive, origins]) => addCspSource(h, directive, origins), headers);

/**
 * Adds origins to one directive of every Content-Security-Policy line in a _headers file. Used after
 * the build to allow the credits API, whose address is only known from NEXT_PUBLIC_CREDITS_API.
 */
export function addCspSource(headers: string, directive: string, origins: readonly string[]): string {
  const add = origins.filter((o) => /^https?:\/\/[\w.-]+(:\d+)?$/.test(o));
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

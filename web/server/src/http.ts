export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });
export const error = (code: string, status = 400) => json({ error: code }, status);

/** The request's JSON object; {} when it is missing, broken or longer than `max` characters. */
export async function body(req: Request, max = 4096): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("Content-Length") ?? 0) > max) return {};
  const text = await req.text();
  if (text.length > max) return {};
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Compares without stopping at the first difference. */
export function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export const str = (v: unknown, max = 200) => (typeof v === "string" && v.length <= max ? v : "");
export const bearer = (req: Request) => (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");

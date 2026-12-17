import { describe, expect, it, vi } from "vitest";

describe("jwksFrom", () => {
  it("an unreachable Supabase is tried at most once a minute, and old keys keep working", async () => {
    vi.resetModules();
    const { jwksFrom } = await import("./supabaseAuth");
    const key = { kty: "EC", kid: "k1" } as JsonWebKey;
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ keys: [key] }))).mockResolvedValue(new Response("", { status: 503 }));
    const keys = jwksFrom("https://x.supabase.co", fetcher as unknown as typeof fetch);
    expect(await keys(false)).toEqual([key]);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 700_000);
    expect(await keys(false)).toEqual([key]); // failed refetch falls back to the cached keys
    expect(await keys(true)).toEqual([key]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it("with no keys yet, a failure throws and isn't retried for a minute", async () => {
    vi.resetModules();
    const { jwksFrom } = await import("./supabaseAuth");
    const fetcher = vi.fn().mockRejectedValue(new Error("down"));
    const keys = jwksFrom("https://y.supabase.co", fetcher as unknown as typeof fetch);
    await expect(keys(false)).rejects.toThrow();
    await expect(keys(true)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

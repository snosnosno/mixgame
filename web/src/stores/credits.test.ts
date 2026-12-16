import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();

/** Fresh store and client with the given server URL ("" = local mode); credits on. */
async function load(api = "") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_CREDITS_ENABLED", "1");
  vi.stubEnv("NEXT_PUBLIC_CREDITS_API", api);
  const client = await import("@/credits/client");
  const credits = await import("./credits");
  return { client, credits };
}

describe("credits store", () => {
  beforeEach(() => {
    store.clear();
    const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    // zustand's persist reads window.localStorage.
    vi.stubGlobal("localStorage", localStorage);
    vi.stubGlobal("window", { localStorage });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("play charges through the ledger and repeats are free", async () => {
    const { credits } = await load();
    const s = credits.useCredits.getState();
    await s.init();
    expect(await s.play("p1234567")).toEqual({ ok: true });
    expect(await s.play("p1234567")).toEqual({ ok: true });
    expect(credits.useCredits.getState().entries.filter((e) => e.reason === "freePlay")).toHaveLength(1);
  });

  it("offline: play fails and leaves the ledger alone", async () => {
    const { client, credits } = await load("https://credits.test");
    credits.useCredits.setState({ token: "t", entries: [{ reason: "welcome", ref: "", kind: "free", delta: 30, at: "2026-12-16T00:00:00.000Z" }] });
    vi.spyOn(client.api, "spend").mockRejectedValue(new client.ApiError("offline", 0));
    const before = credits.useCredits.getState().entries.length;
    expect(await credits.useCredits.getState().play("p1234567")).toEqual({ ok: false, error: "offline" });
    expect(credits.useCredits.getState().entries).toHaveLength(before);
    expect(credits.useCredits.getState().online).toBe(false);
  });

  it("offline before an account exists: play says offline", async () => {
    const { credits } = await load("https://credits.test");
    credits.useCredits.setState({ token: null, online: false });
    expect(await credits.useCredits.getState().play("p1234567")).toEqual({ ok: false, error: "offline" });
  });

  it("keeps a version-1 save's account and ledger and drops its trials", async () => {
    const welcome = { reason: "welcome", ref: "", kind: "free", delta: 30, at: "2026-12-16T00:00:00.000Z" };
    store.set("mixgame-credits", JSON.stringify({ version: 1, state: { entries: [welcome], accountId: "a1", token: "tok", trials: { "2026-12-16": ["stud"] } } }));
    const { credits } = await load();
    await credits.useCredits.persist.rehydrate();
    const s = credits.useCredits.getState() as unknown as Record<string, unknown>;
    expect(s.token).toBe("tok");
    expect(s.entries).toEqual([welcome]);
    expect(s.trials).toBeUndefined();
  });

  it("newPlayId is a 20-character play id", async () => {
    const { credits } = await load();
    const { isPlayId } = await import("@/credits/ledger");
    const id = credits.newPlayId();
    expect(id).toHaveLength(20);
    expect(isPlayId(id)).toBe(true);
  });
});

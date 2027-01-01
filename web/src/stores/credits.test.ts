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

  it("login links this device's account, then calls go with the member's token and buying is allowed", async () => {
    const { client, credits } = await load("https://credits.test");
    const supa = await import("@/auth/supabase");
    vi.spyOn(supa, "accessToken").mockResolvedValue("jwt.member.token");
    credits.useCredits.setState({ token: "anon", accountId: "a1", member: null });
    expect(await credits.useCredits.getState().buy("c100", "x", { name: "", phone: "" }, "card", () => {})).toEqual({ ok: false, error: "loginRequired" });
    const link = vi.spyOn(client.api, "link").mockResolvedValue({ accountId: "a1", linked: "new" });
    const state = vi.spyOn(client.api, "state").mockResolvedValue({ accountId: "a1", member: { email: "me@example.com" }, entries: [] });
    expect(await credits.useCredits.getState().link()).toEqual({ ok: true, linked: "new" });
    expect(link).toHaveBeenCalledWith("anon", "jwt.member.token");
    expect(state).toHaveBeenCalledWith("jwt.member.token");
    expect(credits.useCredits.getState()).toMatchObject({ token: null, member: { email: "me@example.com" } });
  });

  it("withdrawing starts over anonymously; refused, the member stays", async () => {
    const { client, credits } = await load("https://credits.test");
    const supa = await import("@/auth/supabase");
    vi.spyOn(supa, "accessToken").mockResolvedValue("jwt.member.token");
    const signOut = vi.fn().mockResolvedValue({ error: null });
    vi.spyOn(supa, "auth").mockResolvedValue({ signOut } as never);
    vi.spyOn(client.api, "createAccount").mockResolvedValue({ accountId: "a2", token: "fresh", entries: [] });
    const member = { email: "me@example.com" };
    credits.useCredits.setState({ token: null, accountId: "a1", member });
    const del = vi.spyOn(client.api, "deleteAccount").mockRejectedValueOnce(new client.ApiError("hasPaidCredits", 409)).mockResolvedValueOnce();
    expect(await credits.useCredits.getState().withdraw(false)).toEqual({ ok: false, error: "hasPaidCredits" });
    expect(credits.useCredits.getState().member).toEqual(member);
    expect(await credits.useCredits.getState().withdraw(true)).toEqual({ ok: true });
    expect(del).toHaveBeenLastCalledWith("jwt.member.token", true);
    expect(signOut).toHaveBeenCalledOnce();
    expect(credits.useCredits.getState()).toMatchObject({ member: null, token: "fresh", accountId: "a2", entries: [] });
  });

  it("a confirm without a clear answer is sent again; a refusal is not", async () => {
    vi.useFakeTimers();
    try {
      const { client, credits } = await load("https://credits.test");
      credits.useCredits.setState({ token: "anon", accountId: "a1", member: null });
      const confirm = vi.spyOn(client.api, "confirm");
      const run = async () => {
        confirm.mockClear();
        const r = credits.useCredits.getState().confirm("dm_1");
        await vi.runAllTimersAsync();
        return { r: await r, calls: confirm.mock.calls.length };
      };
      confirm.mockRejectedValueOnce(new client.ApiError("offline", 0)).mockRejectedValueOnce(new client.ApiError("waiting", 502)).mockResolvedValueOnce({ credits: 100, productId: "c100", elsewhere: false, entries: [] });
      expect(await run()).toEqual({ r: { ok: true, credits: 100, productId: "c100" }, calls: 3 });
      confirm.mockRejectedValueOnce(new client.ApiError("paymentFailed", 402));
      expect(await run()).toEqual({ r: { ok: false, error: "paymentFailed" }, calls: 1 });
      confirm.mockResolvedValueOnce({ credits: 0, productId: "c100", elsewhere: true, entries: [] });
      expect((await run()).r).toEqual({ ok: false, error: "elsewhere" });
      confirm.mockRejectedValue(new client.ApiError("waiting", 502));
      expect(await run()).toEqual({ r: { ok: false, error: "waiting" }, calls: 4 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("a member whose session ended goes back to a fresh anonymous account", async () => {
    const { client, credits } = await load("https://credits.test");
    const supa = await import("@/auth/supabase");
    vi.spyOn(supa, "accessToken").mockResolvedValue(null);
    vi.spyOn(client.api, "createAccount").mockResolvedValue({ accountId: "a2", token: "fresh", entries: [] });
    vi.spyOn(client.api, "state").mockResolvedValue({ accountId: "a2", member: null, entries: [] });
    vi.spyOn(client.api, "earn").mockResolvedValue([]);
    credits.useCredits.setState({ token: null, accountId: "a1", member: { email: "me@example.com" } });
    expect(await credits.useCredits.getState().currentToken()).toBe("fresh");
    expect(credits.useCredits.getState()).toMatchObject({ member: null, accountId: "a2" });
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

  it("offline before an account exists: play tries once more, then says offline", async () => {
    const { client, credits } = await load("https://credits.test");
    credits.useCredits.setState({ token: null, online: false });
    const create = vi.spyOn(client.api, "createAccount").mockRejectedValue(new client.ApiError("offline", 0));
    expect(await credits.useCredits.getState().play("p1234567")).toEqual({ ok: false, error: "offline" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("no account from an offline first visit: play makes one and starts", async () => {
    const { client, credits } = await load("https://credits.test");
    credits.useCredits.setState({ token: null, online: false });
    const welcome = { reason: "welcome", ref: "", kind: "free" as const, delta: 30, at: "2026-12-16T00:00:00.000Z" };
    const free = { reason: "freePlay", ref: "2026-12-16#p1234567", kind: "free" as const, delta: 0, at: "2026-12-16T00:00:01.000Z" };
    vi.spyOn(client.api, "createAccount").mockResolvedValue({ accountId: "a1", token: "tok", entries: [] });
    vi.spyOn(client.api, "state").mockResolvedValue({ accountId: "a1", member: null, entries: [] });
    vi.spyOn(client.api, "earn").mockResolvedValue([welcome]);
    const spend = vi.spyOn(client.api, "spend").mockResolvedValue([welcome, free]);
    expect(await credits.useCredits.getState().play("p1234567")).toEqual({ ok: true });
    expect(spend).toHaveBeenCalledWith("tok", "play", "p1234567");
    expect(credits.useCredits.getState().entries).toEqual([welcome, free]);
  });

  it("first visit: an account that comes with its ledger needs no second call", async () => {
    const { credits } = await load("https://credits.test");
    const welcome = { reason: "welcome", ref: "1", kind: "free" as const, delta: 30, at: "2026-12-16T00:00:00.000Z" };
    const fetched = vi.fn(async () => Response.json({ accountId: "a1", token: "tok", entries: [welcome] }, { status: 201 }));
    vi.stubGlobal("fetch", fetched);
    credits.useCredits.setState({ online: false });
    await credits.useCredits.getState().init();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(credits.useCredits.getState()).toMatchObject({ accountId: "a1", token: "tok", entries: [welcome], online: true, ready: true });
  });

  it("first visit with a server: an empty ledger is final, the welcome credits wait for the sign-up", async () => {
    const { client, credits } = await load("https://credits.test");
    vi.spyOn(client.api, "createAccount").mockResolvedValue({ accountId: "a1", token: "tok", entries: [] });
    const state = vi.spyOn(client.api, "state");
    const earn = vi.spyOn(client.api, "earn");
    await credits.useCredits.getState().init();
    expect(state).not.toHaveBeenCalled();
    expect(earn).not.toHaveBeenCalled();
    expect(credits.useCredits.getState()).toMatchObject({ token: "tok", entries: [], ready: true });
  });

  it("keeps a version-1 save's account and ledger and drops its trials", async () => {
    const welcome = { reason: "welcome", ref: "", kind: "free", delta: 30, at: "2026-12-16T00:00:00.000Z" };
    const broken = { reason: 5, ref: "", kind: "free", delta: "lots", at: "x" };
    store.set("mixgame-credits", JSON.stringify({ version: 1, state: { entries: [welcome, broken], accountId: "a1", token: "tok", trials: { "2026-12-16": ["stud"] } } }));
    const { credits } = await load();
    await credits.useCredits.persist.rehydrate();
    const s = credits.useCredits.getState() as unknown as Record<string, unknown>;
    expect(s.token).toBe("tok");
    expect(s.accountId).toBe("a1");
    expect(s.entries).toEqual([welcome]);
    expect(s.trials).toBeUndefined();
  });

  it("the credit day is Korea's date in remote mode (the server's day key), the device's in local mode", async () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    // 12:00 on the 16th in Los Angeles is already 05:00 on the 17th in Korea.
    const now = new Date("2026-12-16T20:00:00Z");
    const { localDateString } = await import("@/drills/daily/daily");
    expect(localDateString(now)).toBe("2026-12-16");
    const { koreaToday, freePlaysLeft } = await import("@/credits/ledger");
    const remote = await load("https://credits.test");
    expect(remote.credits.creditToday(now)).toBe(koreaToday(now));
    expect(remote.credits.creditToday(now)).toBe("2026-12-17");
    // Three free rounds the server keyed on the 17th: none left today.
    const played = [0, 1, 2].map((i) => ({ reason: "freePlay", ref: `2026-12-17#p000000${i}`, kind: "free" as const, delta: 0, at: now.toISOString() }));
    expect(freePlaysLeft(played, remote.credits.creditToday(now))).toBe(0);
    const local = await load();
    expect(local.credits.creditToday(now)).toBe("2026-12-16");
  });

  it("newPlayId is a 20-character play id", async () => {
    const { credits } = await load();
    const { isPlayId } = await import("@/credits/ledger");
    const id = credits.newPlayId();
    expect(id).toHaveLength(20);
    expect(isPlayId(id)).toBe(true);
  });
});

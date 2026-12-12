import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (e: Record<string, unknown>) => void;

/** A page whose gpt.js "loads" at once and runs `tag` as googletag, swallowing errors like GPT's queue. */
function page(tag: Record<string, unknown>) {
  const push = (f: () => void) => {
    try {
      f();
    } catch {
      // GPT logs and swallows errors thrown in queued commands.
    }
  };
  vi.stubGlobal("window", { googletag: { ...tag, cmd: { push } } });
  vi.stubGlobal("document", {
    createElement: () => ({}),
    head: { appendChild: (s: { onload: () => void }) => queueMicrotask(() => s.onload()) },
  });
}

/** A working googletag whose ad is ready on display and then does `ready`. */
function workingTag(ready: () => boolean) {
  const on = new Map<string, Listener>();
  const slot = { addService: () => slot };
  return {
    enums: { OutOfPageFormat: { REWARDED: 1 } },
    defineOutOfPageSlot: () => slot,
    pubads: () => ({ addEventListener: (t: string, f: Listener) => void on.set(t, f), removeEventListener: (t: string) => void on.delete(t) }),
    enableServices: () => {},
    destroySlots: () => true,
    display: () => on.get("rewardedSlotReady")?.({ slot, makeRewardedVisible: ready }),
  };
}

/** The outcome after ten minutes, or "stuck". */
async function outcome() {
  vi.resetModules();
  const { showRewardedAd } = await import("./rewarded");
  let result = "stuck";
  void showRewardedAd("/1/x").then((r) => (result = r));
  await vi.advanceTimersByTimeAsync(600_000);
  return result;
}

describe("showRewardedAd always ends", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("an ad blocker's empty stand-in for gpt.js", async () => {
    page({});
    expect(await outcome()).toBe("failed");
  });
  it("showing the ad throws", async () => {
    page(workingTag(() => { throw new Error("no"); }));
    expect(await outcome()).toBe("failed");
  });
  it("the ad is shown but never reports that it closed", async () => {
    page(workingTag(() => true));
    expect(await outcome()).toBe("failed");
  });
});

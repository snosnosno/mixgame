/**
 * Rewarded ads on the web through Google Ad Manager (Google Publisher Tag, OutOfPageFormat.REWARDED).
 * Kakao AdFit has no rewarded format. The player always starts it themselves; it never runs during
 * a practice. Unset NEXT_PUBLIC_REWARDED_AD_UNIT turns the feature off.
 *
 * GPT has no server-side verification for web rewarded ads, so the server cannot prove a view.
 * The ledger caps what that can cost: 2 credits, 5 a day, 30 s apart (catalog.ts AD_*).
 */
export const REWARDED_AD_UNIT = process.env.NEXT_PUBLIC_REWARDED_AD_UNIT ?? "";
export const REWARDED_ENABLED = REWARDED_AD_UNIT !== "";

export const GPT_SRC = "https://securepubads.g.doubleclick.net/tag/js/gpt.js";

/** How a rewarded ad ended. */
export type RewardedOutcome = "granted" | "closed" | "unfilled" | "unsupported" | "failed";

// The few GPT calls used here (no @types package; the script is loaded at run time).
interface GptSlot {
  addService(s: unknown): GptSlot;
}
interface GptEvent {
  slot: GptSlot;
  isEmpty?: boolean;
  makeRewardedVisible?: () => boolean | void;
}
interface GoogleTag {
  cmd: { push(f: () => void): void };
  apiReady?: boolean;
  enums: { OutOfPageFormat: { REWARDED: unknown } };
  defineOutOfPageSlot(unit: string, format: unknown): GptSlot | null;
  pubads(): {
    addEventListener(type: string, f: (e: GptEvent) => void): void;
    removeEventListener(type: string, f: (e: GptEvent) => void): void;
  };
  setConfig?(c: Record<string, unknown>): void;
  enableServices(): void;
  display(slot: GptSlot): void;
  destroySlots(slots: GptSlot[]): boolean;
}

type W = Window & { googletag?: GoogleTag };

let loading: Promise<GoogleTag> | null = null;

function loadGpt(): Promise<GoogleTag> {
  if (loading) return loading;
  const w = window as W;
  w.googletag = w.googletag ?? ({ cmd: [] } as unknown as GoogleTag);
  loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GPT_SRC;
    s.async = true;
    s.onload = () =>
      w.googletag!.cmd.push(() => {
        // Creatives render cross-domain (SafeFrame), so our CSP does not apply inside them.
        w.googletag!.setConfig?.({ safeFrame: { forceSafeFrame: true } });
        resolve(w.googletag!);
      });
    s.onerror = () => {
      loading = null;
      reject(new Error("gpt"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Ms to wait for an ad to load before giving up (slow networks, ad blockers). */
const LOAD_TIMEOUT = 12_000;

/**
 * Requests one rewarded ad and shows it as soon as it is ready (the player already tapped "watch").
 * Resolves once the ad is closed or could not be shown. "granted" means GPT reported the reward.
 */
export async function showRewardedAd(unit = REWARDED_AD_UNIT): Promise<RewardedOutcome> {
  let gt: GoogleTag;
  try {
    gt = await loadGpt();
  } catch {
    return "failed";
  }
  return new Promise((resolve) => {
    gt.cmd.push(() => {
      const slot = gt.defineOutOfPageSlot(unit, gt.enums.OutOfPageFormat.REWARDED);
      // Null when the page or device does not support rewarded ads.
      if (!slot) return resolve("unsupported");
      slot.addService(gt.pubads());
      const pubads = gt.pubads();
      let granted = false;
      let shown = false;
      const listeners: [string, (e: GptEvent) => void][] = [];
      const finish = (outcome: RewardedOutcome) => {
        clearTimeout(timer);
        for (const [type, f] of listeners) pubads.removeEventListener(type, f);
        gt.destroySlots([slot]);
        resolve(outcome);
      };
      const on = (type: string, f: (e: GptEvent) => void) => {
        const g = (e: GptEvent) => {
          if (e.slot === slot) f(e);
        };
        listeners.push([type, g]);
        pubads.addEventListener(type, g);
      };
      const timer = setTimeout(() => {
        if (!shown) finish("unfilled");
      }, LOAD_TIMEOUT);
      on("rewardedSlotReady", (e) => {
        shown = true;
        if (e.makeRewardedVisible?.() === false) finish("failed");
      });
      on("slotRenderEnded", (e) => {
        if (e.isEmpty) finish("unfilled");
      });
      on("rewardedSlotGranted", () => {
        granted = true;
      });
      on("rewardedSlotClosed", () => finish(granted ? "granted" : "closed"));
      gt.enableServices();
      gt.display(slot);
    });
  });
}

import { expect, test, type Page } from "@playwright/test";
import { endGame } from "./helpers";

// The ad gate needs an ad unit in the build: NEXT_PUBLIC_REWARDED_AD_UNIT=/1/e2e npm run build.
test.skip(!process.env.NEXT_PUBLIC_REWARDED_AD_UNIT, "no ad unit in this build");
// With credits on, ads are the player's choice (credits.spec.ts), never a gate.
test.skip(process.env.NEXT_PUBLIC_CREDITS_ENABLED === "1", "credits are on");
test.use({ storageState: { cookies: [], origins: [] } });

/** Stands in for Google Publisher Tag: the ad ends the way window.__ad says. */
const GPT = `(() => {
  const on = {};
  const fire = (type, e) => (on[type] || []).slice().forEach((f) => f(e));
  const pubads = { addEventListener: (t, f) => (on[t] = on[t] || []).push(f), removeEventListener: (t, f) => (on[t] = (on[t] || []).filter((x) => x !== f)) };
  const queued = window.googletag.cmd;
  Object.assign(window.googletag, {
    enums: { OutOfPageFormat: { REWARDED: 1 } },
    defineOutOfPageSlot: () => ({ addService() { return this; } }),
    pubads: () => pubads, enableServices() {}, destroySlots: () => true, setConfig() {},
    display: (slot) => {
      if (window.__ad === "empty") return fire("slotRenderEnded", { slot, isEmpty: true });
      fire("rewardedSlotReady", { slot, makeRewardedVisible: () => true });
      if (window.__ad === "watched") fire("rewardedSlotGranted", { slot });
      fire("rewardedSlotClosed", { slot });
    },
    cmd: { push: (f) => f() },
  });
  queued.forEach((f) => f());
})();`;

const setAd = (page: Page, how: string) => page.evaluate((h) => void ((window as unknown as { __ad: string }).__ad = h), how);
const gate = (page: Page) => page.getByRole("heading", { name: "광고 보고 계속하기" });
const games = (page: Page) => page.evaluate(() => localStorage.getItem("mixgame-ad-games"));

/** Opens a drill as if `n` games were finished since the last ad. */
async function open(page: Page, path: string, n: number) {
  await page.route("https://securepubads.g.doubleclick.net/**", (r) => r.fulfill({ contentType: "text/javascript", body: GPT }));
  await page.addInitScript((v) => {
    if (localStorage.getItem("mixgame-ad-games") === null) localStorage.setItem("mixgame-ad-games", v);
  }, String(n));
  await page.goto(path);
}

test("the third finished game brings the ad; closing it early keeps the gate, watching it opens the next game", async ({ page }) => {
  await page.clock.install();
  await open(page, "/games/plo/showdown/", 2);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(gate(page)).toHaveCount(0);
  await endGame(page);
  expect(await games(page)).toBe("3");
  await page.getByRole("button", { name: /다시 하기/ }).click();
  await expect(gate(page)).toBeVisible();

  await setAd(page, "closed");
  await page.getByRole("button", { name: "광고 보기" }).click();
  await expect(page.getByText("광고를 끝까지 봐야 이어서 할 수 있습니다.")).toBeVisible();
  expect(await games(page)).toBe("3");

  await setAd(page, "watched");
  await page.getByRole("button", { name: "광고 보기" }).click();
  await expect(gate(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^1번/ })).toBeVisible();
  expect(await games(page)).toBe("0");
});

test("no ad to show: today's mix starts anyway", async ({ page }) => {
  await open(page, "/daily/", 3);
  await setAd(page, "empty");
  await page.getByRole("button", { name: /시작/ }).click();
  await expect(gate(page)).toBeVisible();
  await page.getByRole("button", { name: "광고 보기" }).click();
  await expect(gate(page)).toHaveCount(0);
  expect(await games(page)).toBe("0");
});

test("an ad blocker does not lock the player out; later goes back", async ({ page }) => {
  await open(page, "/games/nlhe/showdown/", 3);
  await page.unroute("https://securepubads.g.doubleclick.net/**");
  await page.route("https://securepubads.g.doubleclick.net/**", (r) => r.abort());
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await page.getByRole("button", { name: "나중에" }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await page.getByRole("button", { name: "광고 보기" }).click();
  await expect(page.getByRole("button", { name: /^1번/ })).toBeVisible();
});

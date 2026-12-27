import { expect, test, type Page } from "@playwright/test";
import { endGame } from "./helpers";

// Needs both in the build: NEXT_PUBLIC_CREDITS_ENABLED=1 NEXT_PUBLIC_REWARDED_AD_UNIT=/1/e2e npm run build.
test.skip(process.env.NEXT_PUBLIC_CREDITS_ENABLED !== "1" || !process.env.NEXT_PUBLIC_REWARDED_AD_UNIT, "needs credits and a rewarded ad unit");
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
const adButton = (page: Page) => page.getByRole("button", { name: /광고 보고 3판 더 하기/ });
const startButton = (page: Page) => page.getByRole("button", { name: "시작", exact: true });

test("no ad while free rounds are left; after them one ad gives three rounds", async ({ page }) => {
  await page.route("https://securepubads.g.doubleclick.net/**", (r) => r.fulfill({ contentType: "text/javascript", body: GPT }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", JSON.stringify({ state: { entries: [{ reason: "welcome", ref: "1", kind: "free", delta: 30, at: "2026-12-01T00:00:00.000Z" }, { reason: "play", ref: "2026-12-01#seedplay0", kind: "free", delta: -30, at: "2026-12-01T00:00:00.000Z" }], accountId: null, token: null }, version: 2 }));
  });
  await page.clock.install();
  await page.goto("/store/");
  await expect(page.getByText("무료 판을 다 쓴 뒤 보상형 광고 보기 (하루 5번)")).toBeVisible();
  await expect(adButton(page)).toHaveCount(0);

  // Three free rounds in a row: nothing comes up between them.
  await page.goto("/games/plo/showdown/");
  await startButton(page).click();
  for (let i = 0; i < 3; i++) {
    await endGame(page);
    await expect(adButton(page)).toHaveCount(i < 2 ? 0 : 1);
    await page.getByRole("button", { name: /다시 하기/ }).click();
    if (i < 2) await expect(page.getByRole("button", { name: /^1번/ })).toBeVisible();
  }
  const lock = page.getByRole("region", { name: "잠김" });
  await expect(lock.getByText("광고를 한 번 보면 3판을 더 할 수 있어요.", { exact: false })).toBeVisible();

  await setAd(page, "closed");
  await adButton(page).click();
  await expect(page.getByText("광고를 끝까지 봐야 크레딧을 받습니다.")).toBeVisible();
  await expect(lock).toBeVisible();

  await setAd(page, "watched");
  await adButton(page).click();
  await expect(lock).toHaveCount(0);
  await expect(page.getByText("1크레딧 (잔액 3)", { exact: true })).toBeVisible();
  await startButton(page).click();
  await expect(page.getByRole("button", { name: /^1번/ })).toBeVisible();
});

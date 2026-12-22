import { expect, test, type Page } from "@playwright/test";

// A player who has played a few games (the card waits for INSTALL_MIN_PLAYS).
const seedPlays = (page: Page, plays: number) =>
  page.addInitScript((n) => {
    if (localStorage.getItem("mixgame-v2")) return;
    const records = { "plo/showdown": { best: { 4: 10 }, plays: n, correct: 30, total: 40, lastPlayed: "2026-12-20T10:00:00.000Z" } };
    localStorage.setItem("mixgame-v2", JSON.stringify({ state: { lang: "ko", sound: false, records, daily: {}, houseRules: {} }, version: 2 }));
  }, plays);

test.describe("iPhone Safari", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });

  test("install card: after a few games, explains the Share menu, and 'close' keeps it away for good", async ({ page }) => {
    await seedPlays(page, 3);
    await page.goto("/");
    const card = page.getByRole("note", { name: /홈 화면에 추가/ });
    await expect(card).toContainText("홈 화면에 추가");
    await expect(card.getByRole("button", { name: "추가하기" })).toHaveCount(0);
    await card.getByRole("button", { name: "닫기" }).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(card).toHaveCount(0);
  });

  test("install card: not before the third game", async ({ page }) => {
    await seedPlays(page, 2);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("note", { name: /홈 화면에 추가/ })).toHaveCount(0);
  });
});

test("install card: Chrome's own prompt opens from 'Add'", async ({ page }) => {
  await seedPlays(page, 5);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("note", { name: /홈 화면에 추가/ })).toHaveCount(0);
  const card = page.getByRole("note", { name: /홈 화면에 추가/ });
  // The page's script may still be loading: send the browser's event until the card has it.
  await expect(async () => {
    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & Record<string, unknown>;
      e.prompt = async () => {
        (window as unknown as { prompted: boolean }).prompted = true;
      };
      e.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(e);
    });
    await expect(card.getByRole("button", { name: "추가하기" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await card.getByRole("button", { name: "추가하기" }).click();
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
});

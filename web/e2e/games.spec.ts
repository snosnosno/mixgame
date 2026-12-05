import { expect, test, type Page } from "@playwright/test";

const playerTile = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${n}\\s*Player ${n}`) });

test("board reading: answer rounds, time runs out, review opens", async ({ page }) => {
  await page.clock.install();
  await page.goto("/board-reading/");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("가장 강한 핸드를 가진 플레이어를 누르세요")).toBeVisible();
  await playerTile(page, 1).click();
  await expect(page.getByRole("status")).toContainText(/정답!|오답!/);
  await page.clock.runFor(61_000);
  await expect(page.getByText("게임 종료")).toBeVisible();
  await page.getByRole("button", { name: /리뷰/ }).click();
  await expect(playerTile(page, 1)).toBeVisible();
});

test("hi/low: high pick then low pick (or no-low) resolves the round", async ({ page }) => {
  await page.clock.install();
  await page.goto("/hi-low/");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await playerTile(page, 1).click();
  // Either the round ends at once (no low / wrong) or it asks for the low winner.
  await expect(page.getByText(/HI [✓✗]/)).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByText("게임 종료")).toBeVisible();
});

test("pot limit game: submit an amount and get a verdict", async ({ page }) => {
  await page.clock.install();
  await page.goto("/pot-limit/");
  await page.getByRole("button", { name: "게임 시작" }).click();
  // Random hands take a variable number of actions: advance the clock until the question appears.
  const input = page.locator("#pot-guess");
  for (let i = 0; i < 60 && !(await input.isVisible()); i++) await page.clock.runFor(2_000);
  await expect(input).toBeVisible();
  await input.fill("1");
  await page.getByRole("button", { name: "제출" }).click();
  await expect(page.getByText(/정답!|오답!/)).toBeVisible();
});

test("calculator: postflop pot 5,000 facing 2,500 → pot raise to 12,500", async ({ page }) => {
  await page.goto("/calculator/");
  await page.getByRole("tab", { name: /플랍 이후|포스트플랍|Postflop/i }).click();
  await page.locator("#pot").fill("5000");
  await page.locator("#bet").fill("2500");
  await page.getByRole("button", { name: /추가/ }).click();
  await page.getByRole("button", { name: /계산/ }).click();
  await expect(page.getByText("12,500").first()).toBeVisible();
});

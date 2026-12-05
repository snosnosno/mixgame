import { expect, test, type Page } from "@playwright/test";

const playerTile = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${n}\\s*Player ${n}`) });

const boardOf = (page: Page) => page.getByRole("region", { name: "커뮤니티 카드" }).getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

test("showdown drill: answer, time runs out, review and explanation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/showdown/?seed=e2e&players=3");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText(/팟 승자를 고르세요/)).toBeVisible();
  await playerTile(page, 1).click();
  // Either player 1 alone wins (done) or a wrong pick ends it; a split asks for more winners.
  await expect(page.getByRole("status").or(page.getByText(/함께 나눌 승자/))).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByText("게임 종료")).toBeVisible();
  await page.getByRole("button", { name: /리뷰/ }).click();
  await expect(page.getByText(/시드 e2e · 문제 1/)).toBeVisible();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("하이 ·");
});

test("showdown drill: the same seed deals the same board", async ({ page }) => {
  await page.goto("/games/o8/showdown/?seed=same&players=4");
  await page.getByRole("button", { name: "게임 시작" }).click();
  const first = await boardOf(page);
  expect(first).toHaveLength(5);
  await page.goto("/games/o8/showdown/?seed=same&players=4");
  await page.getByRole("button", { name: "게임 시작" }).click();
  expect(await boardOf(page)).toEqual(first);
});

test("O8 showdown: high first, then low or 'no low'", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/o8/showdown/?seed=lo&players=2");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText(/하이 승자를 고르세요/)).toBeVisible();
  await playerTile(page, 1).click();
  // Unless player 1 was half of a split, the low half is asked next.
  await expect(page.getByRole("button", { name: "로우 핸드 없음" }).or(page.getByText(/함께 나눌 승자/))).toBeVisible();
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

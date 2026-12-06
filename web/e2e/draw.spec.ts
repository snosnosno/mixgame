import { expect, test, type Page } from "@playwright/test";

// Phase 6 (draw pack): draw table showdown (2-7, badugi), low-compare speed drill, limit sizes on a draw game.

const playerTile = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${n}번`) });

test("2-7 triple draw showdown: draw table, no board, explanation of the low", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/27td/showdown/?seed=draw&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("드로우 3회 · 교체 장수")).toBeVisible();
  await expect(page.getByRole("region", { name: "커뮤니티 카드" })).toHaveCount(0);
  // Five cards and three draw counts per seat.
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(5);
  await expect(playerTile(page, 1)).toContainText(/드로우 1: (\d장|팻)/);
  await expect(playerTile(page, 1)).toContainText(/드로우 3: (\d장|팻)/);
  await playerTile(page, 1).click();
  await expect(page.getByRole("status").or(page.getByText(/승자가 더 있습니다/))).toBeVisible();
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("로우: 2-7 (A 하이, 스트레이트·플러시는 불리)");
  await expect(sheet).toContainText("분배");
});

test("badugi showdown: four cards a seat, n-card badugi names", async ({ page }) => {
  await page.goto("/games/badugi/showdown/?seed=draw&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(4);
  for (const n of [1, 2, 3, 4]) await playerTile(page, n).click().catch(() => {});
  await expect(page.getByText(/장 배두기/).first()).toBeVisible();
});

test("low compare (2-7): pick the better low, the review says why", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/27td/lowCompare/?seed=e2e");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("더 좋은 로우는?")).toBeVisible();
  await expect(page.getByRole("button", { name: "스플릿", exact: true })).toBeVisible();
  // 2-7 has no qualifier: no "neither" button.
  await expect(page.getByRole("button", { name: "로우 없음", exact: true })).toHaveCount(0);
  await playerTile(page, 1).click();
  await expect(playerTile(page, 1)).toBeDisabled();
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("이유");
});

test("low compare (O8): 'neither qualifies' is an answer", async ({ page }) => {
  await page.goto("/games/o8/lowCompare/?seed=e2e");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await page.getByRole("button", { name: "로우 없음", exact: true }).click();
  await expect(page.getByRole("button", { name: /로우 없음\s*[✓✗]/ })).toBeVisible();
});

test("low compare is offered on every game with a low; 2-7 single draw keeps its NL drill", async ({ page }) => {
  for (const v of ["razz", "badugi", "stud8", "bigo"]) {
    await page.goto(`/games/${v}/`);
    await expect(page.getByRole("link", { name: /로우 비교/ })).toBeVisible();
  }
  await page.goto("/games/27sd/noLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("region", { name: "액션", exact: true })).toBeVisible();
});

test("limit bet sizes on 2-7 triple draw: the table names the draw", async ({ page }) => {
  await page.goto("/games/27td/fixedLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("region", { name: "액션", exact: true })).toBeVisible();
  await expect(page.getByText(/드로우 전|차 드로우 후/).first()).toBeVisible();
});

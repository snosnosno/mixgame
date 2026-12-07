import { expect, test, type Page } from "@playwright/test";
import { endGame } from "./helpers";

async function pay(page: Page, amounts: string[]) {
  for (const a of amounts) {
    await page.keyboard.type(a);
    await page.keyboard.press("Enter");
  }
}

test("payout drill (O8): the odd chip between halves goes to the high, review explains it", async ({ page }) => {
  await page.clock.install();
  // Seed "shot2", 6 players: pot 125,000 in 5,000 chips; seat 6 high, seat 2 low → 13 / 12 chips.
  await page.goto("/games/o8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("팟 125,000, 누가 얼마?")).toBeVisible();
  await expect(page.getByRole("region", { name: "쇼다운 결과" }).getByText("최소 칩 5,000")).toBeVisible();
  await pay(page, ["60000", "65000"]);
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();

  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("5,000짜리 칩 25개");
  await expect(sheet).toContainText("남는 1개는 하이 쪽");
});

test("payout drill (Stud8): highest-card note, a wrong amount is marked with the right one", async ({ page }) => {
  await page.clock.install();
  // Pot 22,700 in 100s = 227 chips: high 114 (11,400) to seat 6, low 113 (11,300) to seat 2.
  await page.goto("/games/stud8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("카드: 이긴 5장 중 최고 카드")).toBeVisible();
  await pay(page, ["11400", "11300"]);
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
  await expect(page.locator("[data-verdict]")).toContainText("2번 11,300 · 6번 11,400");
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("최고 카드(무늬 포함");
});

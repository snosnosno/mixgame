import { expect, test, type Page } from "@playwright/test";

async function pay(page: Page, amounts: string[]) {
  for (const a of amounts) {
    await page.keyboard.type(a);
    await page.keyboard.press("Enter");
  }
}

test("payout drill (O8): the odd chip between halves goes to the high, review explains it", async ({ page }) => {
  await page.clock.install();
  // Seed "shot2", 6 players: pot 25,000 in 1,000 chips; seat 6 high, seat 2 low → 13 / 12 chips.
  await page.goto("/games/o8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("팟 25,000 — 누가 얼마를 받나요?")).toBeVisible();
  await expect(page.getByRole("region", { name: "쇼다운 결과" }).getByText("최소 칩 1,000")).toBeVisible();
  await pay(page, ["12000", "13000"]);
  await expect(page.getByText("정답!")).toBeVisible();

  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("1,000짜리 칩 25개");
  await expect(sheet).toContainText("남는 1개는 하이 쪽");
});

test("payout drill (Stud8): highest-card note, a wrong amount is marked with the right one", async ({ page }) => {
  await page.clock.install();
  // Pot 1,135 in 5s = 227 chips: high 114 (570) to seat 6, low 113 (565) to seat 2.
  await page.goto("/games/stud8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("카드 = 승리한 5장 중 가장 높은 카드")).toBeVisible();
  await pay(page, ["570", "565"]);
  await expect(page.getByText("오답!")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("2번 565 · 6번 570");
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("가장 높은 카드(무늬 포함");
});

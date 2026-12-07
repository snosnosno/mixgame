import { expect, test, type Page } from "@playwright/test";
import { endGame } from "./helpers";

/** Tap a winner's pile, then the chip buttons in order ("+5", "+1", "rest" …). */
async function give(page: Page, seat: number, taps: string[]) {
  await page.getByRole("button", { name: new RegExp(`^${seat}번 \\d+개$`) }).click();
  for (const tap of taps) {
    if (tap === "rest") await page.getByRole("button", { name: "남은 칩 전부" }).click();
    else await page.getByRole("button", { name: `${tap}개 주기` }).click();
  }
}

test("payout drill (PLO8): chips are pushed by hand, the odd chip between halves goes to the high", async ({ page }) => {
  await page.clock.install();
  // Seed "shot2", 6 players: pot 75,000 = 15 chips of 5,000; seat 6 high, seat 2 low → 8 / 7 chips.
  await page.goto("/games/plo8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("팟 75,000, 칩 15개를 나눠 주세요")).toBeVisible();
  const push = page.getByRole("button", { name: "분배 확인" });
  await give(page, 2, ["5", "1", "1"]);
  // The pot is not empty yet: no pushing.
  await expect(push).toBeDisabled();
  await expect(page.getByText("남은 칩 8개")).toBeVisible();
  await give(page, 6, ["rest"]);
  await push.click();
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();

  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("5,000짜리 칩 15개");
  await expect(sheet).toContainText("남는 1개는 하이 쪽");
});

test("payout drill (Stud8): highest-card note, a wrong pile is marked with the right count", async ({ page }) => {
  await page.clock.install();
  // Pot 3,700 = 37 chips of 100: high 19 to seat 6, low 18 to seat 2.
  await page.goto("/games/stud8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("카드: 이긴 5장 중 최고 카드")).toBeVisible();
  await give(page, 2, ["10", "5", "1", "1", "1", "1"]);
  await give(page, 6, ["rest"]);
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
  await expect(page.locator("[data-verdict]")).toContainText("2번 18개 (1,800) · 6번 19개 (1,900)");
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("최고 카드(무늬 포함");
});

import { expect, test, type Page } from "@playwright/test";
import { endGame, holdClock } from "./helpers";

/** Tap a winner's pile. */
const pick = (page: Page, seat: number) => page.getByRole("button", { name: new RegExp(`^${seat}번 [\\d,]+$`) }).click();
/** Push chips of these values ("25,000", "1,000" …) to the winner picked. */
async function chips(page: Page, taps: string[]) {
  for (const tap of taps) await page.getByRole("button", { name: `${tap} 칩 주기` }).click();
}

test("payout drill (PLO8): a pot of mixed chips, paid by pushing chips and by typing", async ({ page }) => {
  await page.clock.install();
  // Seed "shot2", 6 players: pot 106,000 = 25,000×3 · 5,000×6 · 1,000×1. Low to seat 1 (53,000);
  // high 53,000 split by seats 4 and 6, button on 6: the odd 1,000 to seat 4 → 27,000 / 26,000.
  await page.goto("/games/plo8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("팟 106,000을 나눠 주세요")).toBeVisible();
  await expect(page.getByText("25,000×3 · 5,000×6 · 1,000×1")).toBeVisible();
  const push = page.getByRole("button", { name: "분배 확인" });

  await pick(page, 1);
  await chips(page, ["25,000", "25,000", "1,000", "1,000", "1,000", "1,000"]);
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByText("남은 팟 53,000").first()).toBeVisible();
  await expect(push).toBeDisabled();

  await pick(page, 4);
  await page.getByRole("tab", { name: "숫자 입력" }).click();
  await page.keyboard.type("27000");
  await page.getByRole("button", { name: "다음 승자" }).click();
  await page.keyboard.type("26000");
  await holdClock(page);
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();

  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("팟 106,000 = 25,000×3 · 5,000×6 · 1,000×1");
  await expect(sheet).toContainText("하이 53,000 ÷ 2명 = 26,000씩, 남는 1,000 칩 1개");
});

test("payout drill (Stud8): highest-card note, a wrong pile is marked with the right amount", async ({ page }) => {
  await page.clock.install();
  // Pot 3,100 = 1,000 · 500×4 · 100: high 1,600 to seat 6, low 1,500 to seat 2.
  await page.goto("/games/stud8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("카드: 이긴 5장 중 최고 카드")).toBeVisible();
  await pick(page, 2);
  await chips(page, ["1,000", "500", "100"]);
  await pick(page, 6);
  await page.getByRole("button", { name: "남은 팟 전부" }).click();
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
  await expect(page.locator("[data-verdict]")).toContainText("2번 1,500 · 6번 1,600");
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("이긴 5장 중 최고 카드가 높은 승자부터");
});

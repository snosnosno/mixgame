import { expect, test } from "@playwright/test";

// Phase 3 (hold'em pack): NL raise drill, best hand, hand names, 9-seat table, short-deck house rule.

test("NL drill: answer by number pad or yes/no, then read the TDA explanation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/noLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  const yes = page.getByRole("button", { name: "레이즈 가능" });
  if (await yes.isVisible()) await yes.click();
  else {
    // Keypad taps and the keyboard both enter digits.
    await page.getByRole("button", { name: "1", exact: true }).click();
    await page.keyboard.type("00");
    await expect(page.getByLabel("내 답")).toHaveText("100");
    // Enter on a focused key presses that key; with nothing focused, Enter submits.
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("내 답")).toHaveText("1,001");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Enter");
  }
  await expect(page.getByText(/정답!|오답!/)).toBeVisible();
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("TDA");
});

test("best hand: omaha allows only 2 hole cards, five cards submit", async ({ page }) => {
  await page.goto("/games/plo/bestHand/?seed=e2e");
  await page.getByRole("button", { name: "게임 시작" }).click();
  // No player-count picker for a one-player drill.
  const hole = page.getByRole("region", { name: "내 홀카드" }).getByRole("button");
  const board = page.getByRole("region", { name: "커뮤니티 카드" }).getByRole("button");
  await hole.nth(0).click();
  await hole.nth(1).click();
  await expect(hole.nth(2)).toBeDisabled();
  await expect(page.getByText("홀 2/2 · 보드 0/3")).toBeVisible();
  for (let i = 0; i < 3; i++) await board.nth(i).click();
  await expect(board.nth(3)).toBeDisabled();
  await page.getByRole("button", { name: "제출" }).click();
  await expect(page.getByText(/정답!|오답!/)).toBeVisible();
});

test("hand names: four choices, one verdict", async ({ page }) => {
  await page.goto("/games/nlhe/handName/?seed=e2e");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("이 플레이어의 핸드는?")).toBeVisible();
  const options = page.locator("main .grid button");
  await expect(options).toHaveCount(4);
  await options.first().click();
  await expect(page.getByText(/정답!|오답!/)).toBeVisible();
});

test("hold'em showdown seats nine players", async ({ page }) => {
  await page.goto("/games/nlhe/showdown/?seed=e2e&players=9");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByRole("button", { name: /^Player \d\b/ })).toHaveCount(9);
});

test("short deck: the ranking house rule is saved and shown", async ({ page }) => {
  await page.goto("/games/shortdeck/");
  await expect(page.getByText("하이: 숏덱 랭킹 (플러시 > 풀하우스, 트리플 > 스트레이트")).toBeVisible();
  await page.getByRole("button", { name: "홀덤 순위" }).click();
  await expect(page.getByText("하이: 홀덤과 같은 순위")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "홀덤 순위" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/APT 룰 기준 · 홀덤 순위/)).toBeVisible();
});

test("short deck: a replay link carries the ranking", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/shortdeck/showdown/?seed=sd&players=3&sd=holdem");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page).toHaveURL(/sd=holdem/);
  // Default games (APT) keep the link short.
  await page.goto("/games/shortdeck/showdown/?seed=sd&players=3");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page).not.toHaveURL(/sd=/);
});

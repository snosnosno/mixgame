import { expect, test } from "@playwright/test";

// Phase 3 (hold'em pack): best hand, hand name, NL minimum raise, short-deck house rules, 9-handed table.

test("best hand: pick five cards, the fifth is judged, review explains", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/bestHand/?seed=e2e");
  // One-hand drills have no player-count choice.
  await expect(page.getByText("플레이어 수")).toHaveCount(0);
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("쓰는 5장을 고르세요")).toBeVisible();
  const board = page.getByRole("region", { name: "커뮤니티 카드" }).getByRole("button");
  await expect(board).toHaveCount(5);
  await expect(page.getByRole("region", { name: "내 카드" }).getByRole("button")).toHaveCount(2);
  // Pick and put back one card, then pick the five board cards.
  await board.first().click();
  await expect(page.getByText("선택 1/5")).toBeVisible();
  await board.first().click();
  await expect(page.getByText("선택 0/5")).toBeVisible();
  for (let i = 0; i < 5; i++) await board.nth(i).click();
  await expect(page.getByText(/정답!|오답!/)).toBeVisible();
  await expect(page.getByText(/가장 좋은 5장:/)).toBeVisible();
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("내가 고른 5장");
});

test("best hand (Omaha): no more than two hole cards can be picked", async ({ page }) => {
  await page.goto("/games/plo/bestHand/?seed=omaha");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("홀카드 2 + 보드 3")).toBeVisible();
  const hole = page.getByRole("region", { name: "내 카드" }).getByRole("button");
  await hole.nth(0).click();
  await hole.nth(1).click();
  await expect(page.getByText("홀카드 2/2 · 보드 0/3")).toBeVisible();
  await expect(hole.nth(2)).toBeDisabled();
  await expect(hole.nth(3)).toBeDisabled();
});

test("hand name: four options, one answer, the right one is marked", async ({ page }) => {
  await page.goto("/games/nlhe/handName/?seed=names");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("이 핸드의 이름은?")).toBeVisible();
  const options = page.getByRole("group").getByRole("button");
  await expect(options).toHaveCount(4);
  await options.first().click();
  await expect(page.getByRole("group").getByRole("button", { name: /✓/ })).toHaveCount(1);
  await expect(options.first()).toBeDisabled();
});

test("NL drill: answer by keypad or by yes/no, then see the rule", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/noLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByRole("region", { name: "베팅 진행" })).toBeVisible();
  const submit = page.getByRole("button", { name: "제출" });
  if (await submit.isVisible()) {
    await expect(submit).toBeDisabled();
    await page.getByRole("button", { name: "1", exact: true }).click();
    await page.getByRole("button", { name: "000", exact: true }).click();
    await expect(page.getByRole("status", { name: "최소 레이즈 총액" })).toHaveText("1,000");
    await page.getByRole("button", { name: "한 자리 지우기" }).click();
    await expect(page.getByRole("status", { name: "최소 레이즈 총액" })).toHaveText("100");
    await submit.click();
  } else {
    await page.getByRole("button", { name: "레이즈 가능" }).click();
  }
  await expect(page.getByText(/정답!|오답!/)).toBeVisible();
  // Review shows whether each raise was full or short.
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("TDA");
});

test("NL drill: the keyboard types amounts", async ({ page }) => {
  // Find a minimum-raise question (half the questions are).
  for (let i = 0; i < 12; i++) {
    await page.goto(`/games/nlhe/noLimit/?seed=kb${i}&players=4`);
    await page.getByRole("button", { name: "게임 시작" }).click();
    if (await page.getByRole("button", { name: "제출" }).isVisible()) break;
  }
  await page.keyboard.type("2500");
  await expect(page.getByRole("status", { name: "최소 레이즈 총액" })).toHaveText("2,500");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/정답!|오답!/)).toBeVisible();
});

test("short deck: house-rule chips change the ranking and the share link", async ({ page }) => {
  await page.goto("/games/shortdeck/");
  await expect(page.getByText("하우스 룰: APT 룰 기준")).toBeVisible();
  await page.getByRole("button", { name: "플러시 > 풀하우스" }).click();
  await expect(page.getByRole("button", { name: "풀하우스 > 플러시" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("하우스 룰: 변경됨")).toBeVisible();
  await expect(page.getByText(/숏덱 랭킹 \(풀하우스 > 플러시/)).toBeVisible();
  await page.getByRole("link", { name: /쇼다운 판정/ }).click();
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page).toHaveURL(/sd=01/);
  // Back to APT.
  await page.goto("/games/shortdeck/");
  await page.getByRole("button", { name: "APT 기본값으로" }).click();
  await expect(page.getByText("하우스 룰: APT 룰 기준")).toBeVisible();
});

test("hold'em showdown seats nine players", async ({ page }) => {
  await page.goto("/games/nlhe/showdown/");
  await page.getByRole("button", { name: "9", exact: true }).click();
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByRole("button", { name: /^9\s*Player 9/ })).toBeVisible();
  await expect(page).toHaveURL(/players=9/);
});

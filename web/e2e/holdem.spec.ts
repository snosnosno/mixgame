import { expect, test } from "@playwright/test";
import { confirmPick, endGame, playerTile, tableUp } from "./helpers";

// Phase 3 (hold'em pack): hand names, NL minimum raise, short-deck house rules, 9-handed table.

test("showdown: once answered every hand is named, and a tap on one spells it out", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/showdown/?seed=s1&players=8");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  // Seat 1 wins with a pair of eights: a miss keeps the verdict up.
  await playerTile(page, 2).click();
  await expect(playerTile(page, 2)).toHaveAttribute("aria-pressed", "true");
  await confirmPick(page);
  await expect(page.locator("[data-verdict]")).toContainText("1번 · 원페어");
  await expect(playerTile(page, 7)).toContainText("하이카드");
  await expect(playerTile(page, 7)).not.toContainText("A♣ K♦");
  await playerTile(page, 7).click();
  await expect(playerTile(page, 7)).toContainText("하이카드 · A♣ K♦ J♥ 8♦ 7♣");
  // The next question comes to the same table: a new one each time would run a phone out of 3D canvases.
  const canvas = page.locator("[data-table3d] canvas");
  await canvas.evaluate((el) => (el.dataset.same = "yes"));
  await page.getByRole("button", { name: /다음 문제/ }).click();
  await expect(playerTile(page, 7)).not.toContainText("하이카드");
  await expect(canvas).toHaveAttribute("data-same", "yes");
});

test("hand names and low comparison are part of the showdown: their old pages lead there", async ({ page }) => {
  await page.goto("/games/nlhe/handName/?seed=names");
  await expect(page.getByText("쇼다운 판정에 합쳤습니다", { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/games\/nlhe\/showdown\/$/);
  await page.goto("/games/razz/lowCompare/");
  await expect(page).toHaveURL(/\/games\/razz\/showdown\/$/);
});

test("NL drill: answer by keypad or by yes/no, then see the rule", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/noLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("region", { name: "액션", exact: true })).toBeVisible();
  const submit = page.getByRole("button", { name: "제출" });
  if (await submit.isVisible()) {
    await expect(submit).toBeDisabled();
    await page.getByRole("button", { name: "1", exact: true }).click();
    await page.getByRole("button", { name: "000", exact: true }).click();
    await expect(page.getByRole("status", { name: "최소 레이즈 총액" })).toHaveText("1,000");
    await page.getByRole("button", { name: "지우기" }).click();
    await expect(page.getByRole("status", { name: "최소 레이즈 총액" })).toHaveText("100");
    await submit.click();
  } else {
    await page.getByRole("button", { name: /^(레이즈 가능|콜 [\d,]+)$/ }).click();
  }
  await expect(page.locator("[data-verdict]").getByText(/정답!|오답/)).toBeVisible();
  // Review shows whether each raise was full or short.
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText(/(최소 레이즈|토너먼트) 표준 규칙/);
});

test("NL drill: the betting replays on the table, seat by seat", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/noLimit/?seed=t1&players=8");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "액션", exact: true });
  for (const pos of ["SB", "BB", "UTG", "LJ", "HJ", "CO", "BTN"]) await expect(table.getByText(pos, { exact: true })).toBeVisible();
  // Only the blinds are in before the first action.
  await expect(table.getByText("1,000", { exact: true })).toBeVisible();
  await expect(table.getByText(/레이즈/)).toHaveCount(0);
  await page.clock.runFor(800);
  await expect(table.getByText(/레이즈|폴드|콜|올인/).first()).toBeVisible();
  await page.getByRole("button", { name: "건너뛰기" }).click();
  await expect(page.getByRole("button", { name: "건너뛰기" })).toHaveCount(0);
  await expect(table.locator("[aria-current]")).toHaveCount(1);
});

test("NL drill: the keyboard types amounts", async ({ page }) => {
  // Find a minimum-raise question (half the questions are).
  for (let i = 0; i < 12; i++) {
    await page.goto(`/games/nlhe/noLimit/?seed=kb${i}&players=4`);
    await page.getByRole("button", { name: "시작", exact: true }).click();
    await tableUp(page);
    // The keypad comes up once the betting has replayed.
    const skip = page.getByRole("button", { name: "건너뛰기" });
    if (await skip.isVisible()) await skip.click();
    if (await page.getByRole("button", { name: "제출" }).isVisible()) break;
  }
  await page.keyboard.type("2500");
  await expect(page.getByRole("status", { name: "최소 레이즈 총액" })).toHaveText("2,500");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-verdict]").getByText(/정답!|오답/)).toBeVisible();
});

test("NL drill: silent chips are ruled a call or a raise, with the reasons in order", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const panel = page.locator("[data-chips]");
  // Find a chip question (a third of the questions are).
  for (let i = 0; i < 20; i++) {
    await page.goto(`/games/nlhe/noLimit/?seed=chip${i}&players=6`);
    await page.getByRole("button", { name: "시작", exact: true }).click();
    await tableUp(page);
    const skip = page.getByRole("button", { name: "건너뛰기" });
    if (await skip.isVisible()) await skip.click();
    if (await panel.isVisible()) break;
  }
  await expect(panel.getByRole("region", { name: "먼저 낸 칩" })).toBeVisible();
  await expect(panel.getByRole("region", { name: "새로 낸 칩" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^레이즈 → [\d,]+$/ })).toHaveCount(2);
  const call = page.getByRole("button", { name: /^콜 [\d,]+$/ });
  await expect(call).toBeInViewport({ ratio: 1 });
  await call.click();
  await expect(page.locator("[data-verdict]")).toContainText(/정답: (콜|레이즈 →) [\d,]+/);
  await page.getByRole("button", { name: "해설" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("토너먼트 표준 규칙(레이즈 금액");
});

test("bets leave the blinds and the board readable, on a small phone too", async ({ page }) => {
  for (const size of [{ width: 360, height: 640 }, page.viewportSize()!]) {
    await page.setViewportSize(size);
    // Seeds where the chips used to lie on the middle.
    for (const seed of ["ov1", "ov8"]) {
      await page.goto(`/games/nlhe/noLimit/?seed=${seed}&players=6`);
      await page.getByRole("button", { name: "시작", exact: true }).click();
      await tableUp(page);
      const skip = page.getByRole("button", { name: "건너뛰기" });
      if (await skip.isVisible()) await skip.click();
      await expect(skip).toBeHidden();
      await expect(page.locator("[data-bet]").first()).toBeVisible();
      const covered = await page.evaluate(() => {
        const table = document.querySelector("[data-bet]")!.closest("[data-table3d]")!;
        const middle = [...table.querySelectorAll("[data-note], section")].map((e) => e.getBoundingClientRect());
        const bets = [...table.querySelectorAll("[data-bet]")].map((e) => e.getBoundingClientRect());
        const overlap = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return Math.max(...bets.flatMap((b) => middle.map((m) => overlap(b, m))));
      });
      // A corner may touch by a pixel or two.
      expect(covered, `${seed} ${size.width}px`).toBeLessThan(40);
    }
  }
});

test("short deck: house-rule chips change the ranking and the share link", async ({ page }) => {
  await page.goto("/games/shortdeck/");
  await expect(page.getByText("하우스 룰: 기본")).toBeVisible();
  await page.getByRole("button", { name: "플러시 > 풀하우스" }).click();
  await expect(page.getByRole("button", { name: "풀하우스 > 플러시" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("하우스 룰: 변경")).toBeVisible();
  await expect(page.getByText(/숏덱 랭킹 \(풀하우스 > 플러시/)).toBeVisible();
  await page.getByRole("link", { name: /쇼다운 판정/ }).click();
  await expect(page).toHaveURL(/sd=01/);
  // Back to the standard rules.
  await page.goto("/games/shortdeck/");
  await page.getByRole("button", { name: "기본 규칙으로 되돌리기" }).click();
  await expect(page.getByText("하우스 룰: 기본")).toBeVisible();
});

test("hold'em showdown seats eight players (the table size)", async ({ page }) => {
  await page.goto("/games/nlhe/showdown/");
  await page.getByRole("button", { name: "8", exact: true }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await expect(page.getByRole("button", { name: /^8번/ })).toBeVisible();
  await expect(page).toHaveURL(/players=8/);
});

test("number keys pick the seats and Enter confirms, then goes on", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/games/plo/showdown/?seed=a");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await page.keyboard.press("1");
  await expect(playerTile(page, 1)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("1");
  await expect(playerTile(page, 1)).toHaveAttribute("aria-pressed", "false");
  // After a tap the seat has the focus: Enter still confirms once a number was pressed.
  await playerTile(page, 1).click();
  await page.keyboard.press("2");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-verdict]")).toContainText("오답");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^확인/ })).toBeDisabled();

  await page.goto("/games/27td/drawShortage/?seed=a&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await page.keyboard.press("1");
  await expect(page.locator("[data-verdict]")).toContainText("오답");
});

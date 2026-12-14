import { expect, test, type Page } from "@playwright/test";
import { endGame, holdClock } from "./helpers";

/** Types an amount on the on-screen keypad (keyboard input skips focused buttons outside the pad). */
async function pad(page: Page, amount: string) {
  for (const d of amount) await page.getByRole("button", { name: d, exact: true }).click();
}

const potGroup = (page: Page, k: number) => page.getByRole("group", { name: "자격자" }).nth(k);

test("side-pot drill: three pots built right, review lists them, explanation counts the layers", async ({ page }) => {
  await page.clock.install();
  // Seed "shot", 5 players: all-ins of 200, 800, 1,700, seat 4 folded 500, seat 2 bet 4,300 (2,600 uncalled).
  await page.goto("/games/nlhe/sidePot/?seed=shot&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "각자 낸 칩" });
  await expect(table.getByText("총 7,500")).toBeVisible();
  await expect(table.getByText("폴드")).toBeVisible();

  await pad(page, "1000");
  for (const s of ["1번", "2번", "3번", "5번"]) await potGroup(page, 0).getByRole("button", { name: s, exact: true }).click();
  await page.getByRole("button", { name: /팟 추가/ }).click();
  await pad(page, "2100");
  await potGroup(page, 1).getByRole("button", { name: "5번", exact: true }).click();
  await page.getByRole("button", { name: /팟 추가/ }).click();
  await pad(page, "1800");
  await potGroup(page, 2).getByRole("button", { name: "3번", exact: true }).click();
  await expect(potGroup(page, 2).getByRole("button", { pressed: true })).toHaveCount(2);
  await holdClock(page);
  await page.getByRole("button", { name: "팟 확인" }).click();
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();
  await expect(page.getByText("팟 3/3개 맞음")).toBeVisible();

  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await expect(page.getByRole("region", { name: "정답", exact: true })).toContainText("반환 2,600");
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("600 × 3명");
  await expect(sheet).toContainText("폴드한 4번의 칩 300");
  await expect(sheet).toContainText("콜을 받지 못한 칩");
});

test("side-pot drill: the pot being edited stays above the keypad", async ({ page }) => {
  await page.goto("/games/nlhe/sidePot/?seed=shot&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const keypadTop = async () => (await page.getByRole("button", { name: "1", exact: true }).boundingBox())!.y - 72;
  for (let k = 0; k < 3; k++) {
    if (k > 0) await page.getByRole("button", { name: /팟 추가/ }).click();
    const row = (await potGroup(page, k).boundingBox())!;
    expect(row.y + row.height).toBeLessThanOrEqual(await keypadTop());
  }
});

test("side-pot drill: tap seats on the table, then type the amount without touching the pad", async ({ page }) => {
  await page.goto("/games/nlhe/sidePot/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const seats = page.locator("[data-seat]");
  await seats.nth(1).click();
  await page.keyboard.type("6600");
  await expect(potGroup(page, 0).getByRole("button", { name: "2번", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("6,600").first()).toBeVisible();
  // Enter goes to the pad, not to the seat tapped last.
  await page.keyboard.press("Enter");
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
});

test("side-pot drill: a wrong pot scores nothing for it", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/sidePot/?seed=shot&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await pad(page, "100");
  await potGroup(page, 0).getByRole("button", { name: "1번", exact: true }).click();
  await page.getByRole("button", { name: "팟 확인" }).click();
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
  await expect(page.getByText(/팟 0\/\d개 맞음/)).toBeVisible();
});

test("side-pot calculator: pots, eligibility, dead money and the uncalled bet", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /사이드팟 계산기/ }).click();
  await expect(page).toHaveURL(/\/tools\/side-pot-calculator\/$/);
  const result = page.getByRole("status", { name: "팟" });
  await expect(result).toContainText("두 명 이상");
  await page.locator("#sp-0").fill("300");
  await page.locator("#sp-1").fill("1000");
  await page.locator("#sp-2").fill("2500");
  await page.getByRole("button", { name: /플레이어 추가/ }).click();
  await page.locator("#sp-3").fill("200");
  await page.getByRole("button", { name: "4번 폴드" }).click();
  // Main 300 × 3 + folded 200 = 1,100 (1, 2, 3); side 700 × 2 = 1,400 (2, 3); 1,500 back to seat 3.
  await expect(result).toContainText("1,100");
  await expect(result).toContainText("1,400");
  await expect(result).toContainText("3번의 콜을 받지 못한 칩 1,500");
  await expect(result.getByRole("listitem").first()).toContainText("1번, 2번, 3번");
});

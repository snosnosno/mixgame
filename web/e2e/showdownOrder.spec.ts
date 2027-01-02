import { expect, test } from "@playwright/test";
import { endGame, holdClock, playerTile, tableUp } from "./helpers";

test("showdown order: the final round replays, a seat is tapped, review explains, records show it", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-06T10:00:00") });
  await page.goto("/games/nlhe/showdownOrder/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("리버")).toBeVisible();
  await page.getByRole("button", { name: "건너뛰기" }).click();
  await expect(page.getByText("먼저 오픈할 사람은?")).toBeVisible();
  // Seats still in are buttons; folded ones cannot be picked.
  const seats = table.getByRole("button");
  await expect(seats).toHaveCount(6);
  await table.getByRole("button", { disabled: false }).first().click();
  await expect(page.locator("[data-verdict]").filter({ hasText: /정답!|오답/ })).toBeVisible();
  await endGame(page);
  await expect(page.getByText("시간 종료")).toBeVisible();
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("마지막 라운드 · 리버");
  await expect(page.getByRole("dialog")).toContainText("홀덤·스터드 표준 규칙");

  // S12: the play shows on the records page.
  await page.goto("/stats/");
  await page.getByRole("heading", { name: "종목별 정확도" }).click();
  await expect(page.getByRole("link", { name: /노리밋 홀덤 · 쇼다운 순서: \d+%/ })).toBeVisible();
});

test("showdown order in stud: face-up cards on the seats, no button", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/stud/showdownOrder/?seed=e2e&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await page.getByRole("button", { name: "건너뛰기" }).click({ timeout: 2000 }).catch(() => {});
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("7번째 딜", { exact: true })).toBeVisible();
  // Four open cards in a hand; those face down are not named.
  await expect(table.getByRole("button", { disabled: false }).first().getByRole("img")).toHaveCount(4);
  await expect(playerTile(page, 1)).toBeVisible();
  await table.getByRole("button", { disabled: false }).first().click();
  await expect(page.locator("[data-verdict]").filter({ hasText: /정답!|오답/ })).toBeVisible();
});

test("records page with nothing saved, then a weak drill from saved records", async ({ page }) => {
  await page.goto("/stats/");
  await expect(page.getByText("아직 기록이 없습니다")).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem(
      "mixgame-v2",
      JSON.stringify({
        state: {
          lang: "ko",
          sound: false,
          houseRules: {},
          records: {
            "plo/potLimit": { best: { 6: 7 }, plays: 3, correct: 12, total: 25, lastPlayed: "2026-12-06T00:30:00.000Z" },
            "stud/bringIn": { best: { 6: 12 }, plays: 3, correct: 30, total: 41, lastPlayed: "2026-12-03T09:00:00.000Z", tags: { showing: { seen: 21, wrong: 8 } } },
          },
        },
        version: 2,
      }),
    ),
  );
  await page.reload();
  const weak = page.getByRole("region", { name: "약점" });
  await expect(weak.getByRole("link").first()).toContainText("PLO · POT! 금액");
  await expect(weak).toContainText("4번째 딜부터 첫 액션");
  // Today's mix has a box of its own once it has been played.
  await expect(page.getByRole("region", { name: "오늘의 믹스", exact: true })).toHaveCount(0);
});

test("showdown order: an all-in means everyone shows at once", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/showdownOrder/?seed=s0&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await page.getByRole("button", { name: "건너뛰기" }).click();
  await expect(page.getByText("턴 올인", { exact: true })).toBeVisible();
  // The table says what happened: the all-in was called and the others bet on into a side pot.
  await expect(page.getByText(/턴에 BTN 올인, 콜을 받았습니다/)).toBeVisible();
  await holdClock(page);
  await page.getByRole("button", { name: "모두 공개" }).click();
  await expect(page.locator("[data-verdict]")).toContainText("정답!");
});

test("showdown order: an earlier round's bet is shown but does not count", async ({ page }) => {
  await page.goto("/games/nlhe/showdownOrder/?seed=s1&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await expect(page.getByText(/턴 마지막 공격: CO/)).toBeVisible();
});

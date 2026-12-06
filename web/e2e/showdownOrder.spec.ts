import { expect, test } from "@playwright/test";

test("showdown order: the final round replays, a seat is tapped, review explains, records show it", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-06T10:00:00") });
  await page.goto("/games/nlhe/showdownOrder/?seed=e2e&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  const table = page.getByRole("region", { name: "베팅 진행" });
  await expect(table.getByText("리버")).toBeVisible();
  await page.getByRole("button", { name: "바로 보기" }).click();
  await expect(page.getByText("누가 먼저 카드를 보여 주나요?")).toBeVisible();
  // Seats still in are buttons; folded ones cannot be picked.
  const seats = table.getByRole("button");
  await expect(seats).toHaveCount(6);
  await table.getByRole("button", { disabled: false }).first().click();
  await expect(page.getByRole("status").filter({ hasText: /정답!|오답!/ })).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByText("게임 종료")).toBeVisible();
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("마지막 라운드 · 리버");
  await expect(page.getByRole("dialog")).toContainText("APT Texas Hold'em");

  // S12: the play shows on the records page.
  await page.goto("/stats/");
  await expect(page.getByRole("link", { name: /노리밋 홀덤 · 쇼다운 공개 순서: \d+%/ })).toBeVisible();
});

test("showdown order in stud: face-up cards on the seats, no button", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/stud/showdownOrder/?seed=e2e&players=5");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await page.getByRole("button", { name: "바로 보기" }).click({ timeout: 2000 }).catch(() => {});
  const table = page.getByRole("region", { name: "베팅 진행" });
  await expect(table.getByText("7구 (리버)")).toBeVisible();
  await expect(table.getByText("D", { exact: true })).toHaveCount(0);
  await expect(table.getByText("1번")).toBeVisible();
  await table.getByRole("button", { disabled: false }).first().click();
  await expect(page.getByRole("status").filter({ hasText: /정답!|오답!/ })).toBeVisible();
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
  await expect(weak.getByRole("link").first()).toContainText("PLO · 팟 리밋 POT!");
  await expect(weak).toContainText("4구 이후 선행");
  await expect(page.getByRole("region", { name: "오늘의 믹스 기록" })).toContainText("아직 안 했어요");
});

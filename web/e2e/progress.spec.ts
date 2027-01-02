import { expect, test } from "@playwright/test";
import { confirmPick, endGame, playerTile } from "./helpers";

test("first game: grade, experience and the first badge on the results, then the rank on the records page", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/showdown/?seed=e2e&players=3");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await playerTile(page, 1).click();
  await confirmPick(page);
  await endGame(page);
  await expect(page.getByLabel(/^등급 [SABCD]$/)).toBeVisible();
  await expect(page.getByRole("list", { name: "새 배지" })).toContainText("첫 근무");
  await page.goto("/stats/");
  await expect(page.getByLabel("내 딜러 등급")).toContainText("견습 딜러");
});

test("saved records: rank on the records page, day streak on today's mix, badges on the stats page", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00"));
  await page.addInitScript(() => {
    const day = (date: string) => ({ date, mix: "eightGame", score: 15, total: 21, ms: 90_000, plays: 1, at: `${date}T10:00:00.000Z` });
    const daily = Object.fromEntries(["2026-12-08", "2026-12-09", "2026-12-10"].map((d) => [`${d}/eightGame`, day(d)]));
    const records = { "plo/showdown": { best: { 4: 21 }, plays: 12, correct: 180, total: 200, lastPlayed: "2026-12-10T10:00:00.000Z", bestStreak: 11, perfects: 1 } };
    localStorage.setItem("mixgame-v2", JSON.stringify({ state: { lang: "ko", sound: false, records, daily, houseRules: {} }, version: 2 }));
  });
  await page.goto("/");
  // 180 + 3 × 15 = 225 points: senior dealer (200+).
  await expect(page.getByText("🔥 3일 연속")).toBeVisible();
  await page.getByRole("link", { name: "내 기록", exact: true }).click();
  await expect(page.getByLabel("내 딜러 등급")).toContainText("시니어 딜러");
  await page.getByRole("heading", { name: "배지" }).click();
  await expect(page.getByRole("heading", { name: "배지" })).toBeVisible();
  for (const name of ["첫 근무", "칩 100개", "불붙은 손", "노 미스", "스피드 딜러", "3일 연속"]) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
});

test("the stages of dealt hands that go wrong most are on the records page, and lead to that game", async ({ page }) => {
  await page.addInitScript(() => {
    const tags = { pot: { seen: 6, wrong: 4, last: "000011" }, street5: { seen: 5, wrong: 1, last: "01111" }, deal: { seen: 6, wrong: 0, last: "111111" } };
    const records = { "stud8/dealing": { best: { 6: 9 }, plays: 6, correct: 40, total: 50, lastPlayed: "2026-12-30T10:00:00.000Z", tags } };
    localStorage.setItem("mixgame-v2", JSON.stringify({ state: { lang: "ko", sound: false, records, daily: {}, houseRules: {} }, version: 2 }));
  });
  await page.goto("/stats/");
  const stages = page.getByRole("region", { name: "3D 딜링에서 자주 막히는 단계" });
  await expect(stages.getByRole("listitem")).toHaveCount(2);
  await expect(stages.getByRole("listitem").first()).toContainText("팟 밀기최근 6핸드 중 4번");
  await expect(stages.getByRole("listitem").last()).toContainText("5번째 딜");
  await stages.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/dealing\/\?game=stud8$/);
});

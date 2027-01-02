import { expect, test } from "@playwright/test";
import { answerSomething, holdClock } from "./helpers";

test("mock exam: home → start → 20 questions → result, review and the same exam again", async ({ page }) => {
  test.setTimeout(180_000);
  // No card movement: every frame of it is drawn by the CPU here.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-12-21T10:00:00") });
  await page.goto("/challenge/");
  await page.getByRole("link", { name: /모의 시험/ }).click();
  await expect(page).toHaveURL(/\/exam\/$/);
  await expect(page.getByRole("heading", { level: 2, name: "모의 시험" })).toBeVisible();
  await expect(page.getByText(/10종목, 20문제/)).toBeVisible();

  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page).toHaveURL(/\/exam\/\?seed=[A-Z2-9]{8}$/);
  const seed = new URL(page.url()).searchParams.get("seed")!;
  await expect(page.getByText("1 / 20")).toBeVisible();

  // Time moves only below: otherwise the result could come between the check and the click.
  await holdClock(page);
  for (let k = 0; k < 400; k++) {
    if (await page.getByText(/^모의 시험 · 시험 번호/).count()) break;
    await answerSomething(page, k);
    await page.clock.runFor(2600);
  }
  await expect(page.getByText(`모의 시험 · 시험 번호 ${seed}`)).toBeVisible();
  await expect(page.getByText(/20문제 중 \d+문제 정답 · 합격선 80%/)).toBeVisible();
  // Right answers by game: ten games, two questions each.
  await expect(page.getByRole("region", { name: "종목별", exact: true }).getByText(/^\d\/2$/)).toHaveCount(10);
  // The answers count toward the question types missed most, and as no play of a practice.
  const kept = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("mixgame-v2")!).state.records as Record<string, { plays: number; tags?: object }>));
  expect(kept.filter((r) => r.tags).length).toBeGreaterThan(3);
  expect(kept.every((r) => r.plays === 0)).toBe(true);
  // Not passed: a game to practise and a retake of the same exam. No certificate either way.
  await expect(page.getByText("수료증")).toHaveCount(0);
  const passed = (await page.getByText("합격", { exact: true }).count()) > 0;
  if (!passed) {
    await expect(page.getByText("불합격", { exact: true })).toBeVisible();
    await expect(page.getByText(/^약한 종목: /)).toBeVisible();
    await expect(page.getByRole("button", { name: "같은 시험 다시 풀기" })).toBeVisible();
  }

  await page.getByRole("button", { name: "다시 보기", exact: true }).click();
  await expect(page.getByText(new RegExp(`시험 번호 ${seed} · .* 문제 1$`))).toBeVisible();

  // Kept on the records page, and counted before the next exam.
  await page.goto("/stats/");
  const exams = page.getByRole("region", { name: "모의 시험" });
  await expect(exams).toContainText(`지금까지 1번 중 ${passed ? 1 : 0}번 합격`);
  await exams.getByRole("link", { name: new RegExp(seed) }).click();
  await expect(page).toHaveURL(new RegExp(`/exam/\\?seed=${seed}$`));
  await expect(page.getByText(/^지금까지 1번 중/)).toBeVisible();
});

test("mock exam: an exam number replays the same questions", async ({ page }) => {
  const firstQuestion = async () => {
    await page.goto("/exam/?seed=K7MQ2XRA");
    await page.getByRole("button", { name: "시작", exact: true }).click();
    await expect(page).toHaveURL(/seed=K7MQ2XRA$/);
    await expect(page.getByText("1 / 20")).toBeVisible();
    // The cards can be read once the 3D table is up.
    await page.locator("main").getByRole("img").first().waitFor({ state: "attached" });
    return page.locator("main").getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  };
  const a = await firstQuestion();
  expect(a.length).toBeGreaterThan(0);
  expect(await firstQuestion()).toEqual(a);
});

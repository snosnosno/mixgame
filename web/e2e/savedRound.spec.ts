import { expect, test, type Page } from "@playwright/test";
import { answerSomething, holdClock, tableUp } from "./helpers";

const DRILL = "/games/27td/drawShortage/?seed=AUDIT1&players=6";
const resume = (page: Page) => page.getByRole("button", { name: "이어서 하기" });
const next = (page: Page) => page.getByRole("button", { name: /^(다음 문제|결과 보기)/ });
const seconds = async (page: Page) => Number(await page.getByRole("timer").innerText());
/** Any answer will do. */
const answer = (page: Page, i = 0) => page.locator("[data-dock] button:enabled").nth(i).click();
const started = async (page: Page) => {
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
};
/** Answers until one is missed: that one waits, with the clock stopped. Returns how many were answered. */
const untilMiss = async (page: Page) => {
  for (let n = 1; n <= 12; n++) {
    await answer(page);
    await page.clock.runFor(1200);
    if (await next(page).count()) return n;
  }
  throw new Error("never missed");
};

test("a drill left in the middle goes on where it was: after going back, and after a reload", async ({ page }) => {
  await page.clock.install();
  await page.goto(DRILL);
  await started(page);
  await page.clock.runFor(4000);
  await untilMiss(page);
  const [left, score] = [await seconds(page), await page.locator("[data-score]").innerText()];
  expect(left).toBeLessThan(60);

  // The browser's own back (a swipe on a phone) keeps the page, like the button on it.
  await page.goBack();
  await expect(resume(page)).toBeVisible();
  await expect(page).toHaveURL(/drawShortage/);
  await resume(page).click();
  await tableUp(page);
  expect(await seconds(page)).toBeGreaterThanOrEqual(left - 20); // a slow machine needs a while to look
  expect(await seconds(page)).toBeLessThanOrEqual(left);
  await expect(page.locator("[data-score]")).toHaveText(score);

  await page.reload();
  await resume(page).click();
  await tableUp(page);
  await expect(page.locator("[data-score]")).toHaveText(score);
  expect(await seconds(page)).toBeLessThanOrEqual(left);

  // Played to the end, nothing waits any more.
  for (let i = 0; i < 200 && !(await page.getByText("시간 종료").count()); i++) await page.clock.fastForward(500);
  await expect(page.getByText("시간 종료")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeEnabled();
  await expect(resume(page)).toHaveCount(0);
});

test("the clock stands still while the page is not seen", async ({ page }) => {
  await page.clock.install();
  await page.goto(DRILL);
  await started(page);
  await holdClock(page);
  const see = (hidden: boolean) => page.evaluate((h) => Object.defineProperty(document, "hidden", { configurable: true, get: () => h }), hidden);
  await see(true);
  const left = await seconds(page);
  await page.clock.runFor(8000);
  expect(await seconds(page)).toBe(left);
  await see(false);
  await page.clock.runFor(3000);
  expect(await seconds(page)).toBe(left - 3);
});

test("without the clock: ten questions, every one with its explanation, and no best score", async ({ page }) => {
  await page.goto(DRILL);
  // The first time, how it works is shown before the clock runs: there it can be turned off too.
  await page.evaluate(() => {
    localStorage.removeItem("mixgame-seen");
    const saved = JSON.parse(localStorage.getItem("mixgame-v2") ?? '{"state":{"lang":"ko"},"version":2}');
    saved.state.records = { ...saved.state.records, "27td/drawShortage": { best: {}, plays: 3, correct: 21, total: 30, lastPlayed: "2026-12-30T10:00:00.000Z", lately: [[6, 10], [7, 10], [8, 10]] } };
    localStorage.setItem("mixgame-v2", JSON.stringify(saved));
  });
  await page.reload();
  await started(page);
  const hint = page.getByRole("dialog");
  await hint.getByRole("switch", { name: /시간 제한 없이/ }).click();
  await hint.getByRole("button", { name: "알겠습니다" }).click();
  await expect(page.getByRole("timer")).toHaveCount(0);
  for (let n = 1; n <= 10; n++) {
    await expect(page.getByText(`${n} / 10`)).toBeVisible();
    await answer(page, n % 3);
    await expect(page.getByRole("button", { name: "해설", exact: true }).last()).toBeVisible();
    if (n === 4) {
      // Left and taken up again: the answered ones stay answered.
      await page.reload();
      await expect(page.getByText(/10문제 중 4문제/)).toBeVisible();
      await resume(page).click();
      await tableUp(page);
      continue;
    }
    await next(page).click();
  }
  await expect(page.getByText("연습 끝")).toBeVisible();
  await expect(page.getByText(/^\d+\/10$/)).toBeVisible();
  await expect(page.getByText("지난 3판 평균 정확도는 70%였습니다.")).toBeVisible();
  // The choice is kept for the next round, and the 60-second best stays as it was.
  await page.getByRole("button", { name: "설정 바꾸기" }).click();
  const clock = page.getByRole("switch", { name: /시간 제한 없이/ });
  await expect(clock).toHaveAttribute("aria-checked", "true");
  await clock.click();
  await expect(page.getByText("최고 점수", { exact: true }).locator("..")).toContainText("0");
});

test("a mock exam left in the middle goes on with the next question", async ({ page }) => {
  await page.goto("/exam/?seed=K7MQ2XRA");
  await page.evaluate(() => localStorage.setItem("mixgame-round:exam", JSON.stringify({ v: 1, seed: "K7MQ2XRA", at: Date.now(), answers: [] })));
  await page.reload();
  await expect(page.getByText("모의 시험 0/20")).toBeVisible();
  await resume(page).click();
  await tableUp(page);
  await page.goBack();
  await expect(resume(page)).toBeVisible();
  // A record that fits no question is not offered.
  await page.evaluate(() => localStorage.setItem("mixgame-round:exam", JSON.stringify({ v: 1, seed: "K7MQ2XRA", at: Date.now(), answers: [{ a: 3, right: true }] })));
  await page.reload();
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeEnabled();
  await expect(resume(page)).toHaveCount(0);
});

test("today's mix left in the middle goes on with its answers and its time; another day's is over", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-12-06T10:00:00") });
  await page.goto("/daily/");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("1 / 8 종목");
  await page.clock.runFor(900);
  await expect(page.getByText("1 / 3 문제")).toBeVisible();
  await holdClock(page);
  for (let k = 0; k < 60 && !(await page.getByText("2 / 3 문제").count()); k++) {
    await answerSomething(page, k);
    await page.clock.runFor(700);
  }
  await expect(page.getByText("2 / 3 문제")).toBeVisible();
  const time = await page.getByRole("timer").innerText();
  await page.goBack();
  await expect(page.getByText(/24문제 중 1문제/)).toBeVisible();
  // An hour away is not on its clock.
  await page.clock.runFor(3_600_000);
  await page.reload();
  await resume(page).click();
  await expect(page.getByText("2 / 3 문제")).toBeVisible();
  const at = (s: string) => s.trim().split(":").reduce((n, x) => n * 60 + Number(x), 0);
  await page.clock.runFor(1000);
  expect(at(await page.getByRole("timer").innerText()) - at(time)).toBeLessThan(10);
  // The next day brings another mix.
  await page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem("mixgame-round:daily")!);
    localStorage.setItem("mixgame-round:daily", JSON.stringify({ ...kept, seed: "2026-12-05" }));
  });
  await page.clock.pauseAt(new Date("2026-12-07T10:00:00"));
  await page.reload();
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeEnabled();
  await expect(resume(page)).toHaveCount(0);
});

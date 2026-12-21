import { expect, test } from "@playwright/test";
import { answerSomething } from "./helpers";

test("mock exam: home → start → 20 questions → result, review and the same exam again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install({ time: new Date("2026-12-21T10:00:00") });
  await page.goto("/");
  await page.getByRole("link", { name: /모의 시험/ }).click();
  await expect(page).toHaveURL(/\/exam\/$/);
  await expect(page.getByRole("heading", { level: 2, name: "모의 시험" })).toBeVisible();
  await expect(page.getByText(/10종목, 20문제/)).toBeVisible();

  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page).toHaveURL(/\/exam\/\?seed=[A-Z2-9]{8}$/);
  const seed = new URL(page.url()).searchParams.get("seed")!;
  await expect(page.getByText("1 / 20")).toBeVisible();

  for (let k = 0; k < 400; k++) {
    if (await page.getByText(/^모의 시험 · 시험 번호/).count()) break;
    await answerSomething(page, k);
    await page.clock.runFor(2600);
  }
  await expect(page.getByText(`모의 시험 · 시험 번호 ${seed}`)).toBeVisible();
  await expect(page.getByText(/20문제 중 \d+문제 정답 · 합격선 80%/)).toBeVisible();
  // Passed: the certificate form; not passed: a game to practise and a retake of the same exam.
  const passed = (await page.getByText("합격", { exact: true }).count()) > 0;
  if (passed) {
    await expect(page.getByRole("button", { name: "수료증 저장" })).toBeDisabled();
    await page.getByLabel("수료증에 넣을 이름").fill("홍길동");
    await expect(page.getByRole("button", { name: "수료증 저장" })).toBeEnabled();
  } else {
    await expect(page.getByText("불합격", { exact: true })).toBeVisible();
    await expect(page.getByText(/다시 연습해 보세요/)).toBeVisible();
    await expect(page.getByRole("button", { name: "같은 시험 다시 풀기" })).toBeVisible();
  }

  await page.getByRole("button", { name: "다시 보기", exact: true }).click();
  await expect(page.getByText(new RegExp(`시험 번호 ${seed} · .* 문제 1$`))).toBeVisible();
});

test("mock exam: an exam number replays the same questions", async ({ page }) => {
  const firstQuestion = async () => {
    await page.goto("/exam/?seed=K7MQ2XRA");
    await page.getByRole("button", { name: "시작", exact: true }).click();
    await expect(page).toHaveURL(/seed=K7MQ2XRA$/);
    await expect(page.getByText("1 / 20")).toBeVisible();
    return page.locator("main").getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  };
  const a = await firstQuestion();
  expect(a.length).toBeGreaterThan(0);
  expect(await firstQuestion()).toEqual(a);
});

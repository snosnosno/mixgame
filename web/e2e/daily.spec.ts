import { expect, test, type Page } from "@playwright/test";

// A fixed day: the rotation and every question are set by the date (local time).
const DAY = new Date("2026-12-06T10:00:00");

/** Answers whatever drill is on screen: a keypad gets "1", otherwise the k-th enabled button (cycling). */
async function answerSomething(page: Page, k: number) {
  const submit = page.getByRole("button", { name: "제출" });
  if (await submit.count()) {
    await page.keyboard.type("1");
    await submit.click();
    return;
  }
  // Payout: push the whole pot to one winner, then push.
  const rest = page.getByRole("button", { name: "남은 팟 전부" });
  if (await rest.count()) {
    if (await rest.isEnabled()) await rest.click();
    await page.getByRole("button", { name: "분배 확인" }).click();
    return;
  }
  const buttons = page.locator("main button:enabled").filter({ hasNotText: "바로 보기" });
  const n = await buttons.count();
  if (n > 0) await buttons.nth(k % n).click();
}

test("home: today's mix card shows the date, today's order and a link", async ({ page }) => {
  await page.clock.install({ time: DAY });
  await page.goto("/");
  const card = page.getByRole("link", { name: /오늘의 믹스/ });
  await expect(card).toContainText("2026-12-06");
  await expect(card).toContainText("기록 없음");
  await card.click();
  await expect(page).toHaveURL(/\/daily\/$/);
  await expect(page.getByText("2026-12-06")).toBeVisible();
});

test("daily mix: the rotation, the game-change card, a full run, today's record and the records page", async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install({ time: DAY });
  await page.goto("/daily/");
  const order = page.locator("ol li");
  // Dealer's choice is the default: eight games, one of them a POT! calculation.
  await expect(order).toHaveCount(8);
  await expect(page.locator("ol")).toContainText("POT! 계산");
  const first = await order.first().locator(".truncate").first().innerText();
  await page.getByRole("button", { name: "HORSE" }).click();
  await expect(order).toHaveCount(4);
  await page.getByRole("button", { name: "8-Game" }).click();
  await expect(order).toHaveCount(7);
  await page.getByRole("button", { name: "딜러스 초이스" }).click();

  await page.getByRole("button", { name: "시작", exact: true }).click();
  // S11: the game-change card first, then the first question.
  await expect(page.getByRole("status")).toContainText("1 / 8 종목");
  await expect(page.getByRole("status")).toContainText(first);
  await page.clock.runFor(900);
  await expect(page.getByText(/1 \/ 3 문제/)).toBeVisible();

  for (let k = 0; k < 300; k++) {
    if (await page.getByText(/^결과 · 2026-12-06/).count()) break;
    await answerSomething(page, k);
    await page.clock.runFor(700);
  }
  await expect(page.getByText(/^결과 · 2026-12-06/)).toBeVisible();
  // The first run of the day is the record by default: no "new best" banner for it.
  await expect(page.getByText("오늘 최고 점수 경신!")).toHaveCount(0);
  const byGame = page.getByRole("region", { name: "종목별", exact: true }).locator("li");
  await expect(byGame).toHaveCount(8);

  const [picture] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "결과 공유" }).click()]);
  expect(picture.suggestedFilename()).toBe("dealer-master-2026-12-06.png");

  await page.getByRole("button", { name: /다시 보기/ }).click();
  await expect(page.getByText(/2026-12-06 · 딜러스 초이스/)).toBeVisible();
  await page.getByRole("button", { name: "닫기" }).click();

  // The record shows on the home card and on the records page (S12).
  await page.goto("/");
  await expect(page.getByRole("link", { name: /오늘의 믹스/ })).not.toContainText("기록 없음");
  await page.getByRole("link", { name: "기록", exact: true }).click();
  await expect(page).toHaveURL(/\/stats\/$/);
  await expect(page.getByRole("region", { name: "오늘의 믹스", exact: true })).toContainText("2026-12-06 · 딜러스 초이스");
});

test("daily mix: everyone gets the same first question on the same day", async ({ page }) => {
  await page.clock.install({ time: DAY });
  const firstQuestion = async () => {
    await page.goto("/daily/?mix=horse");
    await expect(page.getByRole("button", { name: "HORSE" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "시작", exact: true }).click();
    await page.clock.runFor(900);
    return page.locator("main").getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  };
  const a = await firstQuestion();
  expect(a.length).toBeGreaterThan(0);
  expect(await firstQuestion()).toEqual(a);
});

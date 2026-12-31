import { expect, test, type Page } from "@playwright/test";
import { tableUp, tapSeats } from "./helpers";

async function pad(page: Page, amount: string) {
  for (const d of amount) await page.getByRole("button", { name: d, exact: true }).click();
}

/** Misses the first side-pot question of the fixed deal "shot" (5 players). */
async function missSidePot(page: Page) {
  await pad(page, "100");
  await tapSeats(page, 1);
  await page.getByRole("button", { name: "팟 확인" }).click();
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
}

test("missed questions: a miss is noted, dealt again exactly, and stays until it is right", async ({ page }) => {
  await page.clock.install();
  await page.goto("/notes/");
  await expect(page.getByText(/아직 틀린 문제가 없어요/)).toBeVisible();

  await page.goto("/games/nlhe/sidePot/?seed=shot&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  const firstDeal = await page.locator("main").innerText();
  await missSidePot(page);

  await page.goto("/challenge/");
  await expect(page.getByRole("link", { name: /오답 노트/ })).toContainText("틀린 문제 1개 다시 풀기");
  await page.getByRole("link", { name: /오답 노트/ }).click();
  await expect(page).toHaveURL(/\/notes\/$/);
  await expect(page.getByText("남은 오답 1문제")).toBeVisible();
  await expect(page.getByRole("list", { name: "종목별 오답" })).toContainText("사이드팟");

  await page.getByRole("button", { name: "1문제 다시 풀기" }).click();
  await expect(page.getByText("1 / 1")).toBeVisible();
  // The same deal: every stack and bet on the table reads the same as when it was missed.
  await tableUp(page);
  const again = await page.locator("main").innerText();
  const amounts = (s: string) => s.match(/\d[\d,]{2,}/g)?.join(" ");
  expect(amounts(firstDeal)?.length).toBeGreaterThan(5);
  expect(amounts(again)).toBe(amounts(firstDeal));
  await missSidePot(page);
  // The button just pressed is gone: focus stays in the question.
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  // A miss waits, with its explanation one tap away.
  await page.clock.runFor(5000);
  await page.getByRole("button", { name: "해설", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: /다음 문제/ }).click();
  await expect(page.getByText("0문제를 노트에서 지웠어요. 남은 오답 1문제.")).toBeVisible();
  await page.getByRole("button", { name: "다시 보기", exact: true }).click();
  await expect(page.getByText(/사이드팟/).first()).toBeVisible();
});

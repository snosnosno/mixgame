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
  await expect(page.getByText("오늘 풀 오답 1문제")).toBeVisible();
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
  await expect(page.getByText("노트에서 뺀 문제 0개, 남은 오답 1문제.")).toBeVisible();
  await page.getByRole("button", { name: "다시 보기", exact: true }).click();
  await expect(page.getByText(/사이드팟/).first()).toBeVisible();
});

test("a right answer rests the question until its day, and the third one takes it out", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-02T10:00:00") });
  const save = (extra: object) =>
    page.evaluate((e) => {
      const note = { variant: "nlhe", drill: "sidePot", seed: "shot:1", players: 5, at: "2027-01-01T01:00:00.000Z", misses: 1, ...e };
      localStorage.setItem("mixgame-notes", JSON.stringify({ state: { notes: [note] }, version: 1 }));
    }, extra);
  const solve = async () => {
    await tableUp(page);
    for (const [i, [amount, ...seats]] of [["1000", 1, 2, 3, 5], ["2100", 5], ["1800", 3]].entries()) {
      if (i > 0) await page.getByRole("button", { name: /팟 추가/ }).click();
      await pad(page, amount as string);
      await tapSeats(page, ...(seats as number[]));
    }
    await page.getByRole("button", { name: "팟 확인" }).click();
    await page.clock.runFor(1000);
  };
  await page.goto("/notes/");
  await save({});
  await page.reload();
  await page.getByRole("button", { name: "1문제 다시 풀기" }).click();
  await solve();
  await expect(page.getByText("노트에서 뺀 문제 0개, 남은 오답 1문제. 쉬는 문제 1개, 다음 복습은 1월 3일입니다.")).toBeVisible();
  await page.goto("/challenge/");
  await expect(page.getByRole("link", { name: /오답 노트/ })).toContainText("다음 복습 1월 3일");
  await page.goto("/notes/");
  await expect(page.getByText("오늘 풀 오답은 다 풀었습니다.")).toBeVisible();
  await expect(page.getByRole("button", { name: "미리 1문제 풀기" })).toBeVisible();

  await save({ step: 2, due: "2027-01-02" });
  await page.reload();
  await page.getByRole("button", { name: "1문제 다시 풀기" }).click();
  await solve();
  await expect(page.getByText("노트에서 뺀 문제 1개, 남은 오답 0문제.")).toBeVisible();
});

test("a round of one practice only, picked from the list", async ({ page }) => {
  await page.goto("/notes/");
  await page.evaluate(() => {
    const note = (variant: string, drill: string, n: number) => ({ variant, drill, seed: `pick:${n}`, players: 4, at: "2027-01-01T01:00:00.000Z", misses: 1 });
    const notes = [note("plo", "potLimit", 1), note("plo", "potLimit", 2), note("nlhe", "sidePot", 3)];
    localStorage.setItem("mixgame-notes", JSON.stringify({ state: { notes }, version: 1 }));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "3문제 다시 풀기" })).toBeVisible();
  const row = page.getByRole("list", { name: "종목별 오답" }).getByRole("button", { name: /사이드팟/ });
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "1문제 다시 풀기" }).click();
  await expect(page.getByText("1 / 1")).toBeVisible();
  await missSidePot(page);
  await page.getByRole("button", { name: /다음 문제/ }).click();
  // Nothing was lost of the others; the same one again is offered, as it is still due.
  await expect(page.getByText("노트에서 뺀 문제 0개, 남은 오답 3문제.")).toBeVisible();
  await page.goBack();
  await page.goto("/notes/");
  await expect(row).toHaveAttribute("aria-pressed", "false");
  await row.click();
  await row.click();
  await expect(page.getByRole("button", { name: "3문제 다시 풀기" })).toBeVisible();
});

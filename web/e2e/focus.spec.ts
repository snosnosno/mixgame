import { expect, test } from "@playwright/test";
import { tableUp } from "./helpers";

const rec = (tags: Record<string, { seen: number; wrong: number }>) => ({ best: { 4: 9 }, plays: 2, correct: 12, total: 20, lastPlayed: "2026-12-30T00:00:00.000Z", tags });

test("a type missed often is practised more: from the records, and again from the result", async ({ page }) => {
  await page.addInitScript(
    (records) => {
      if (!localStorage.getItem("focus-seeded")) localStorage.setItem("mixgame-v2", JSON.stringify({ state: { lang: "ko", sound: false, untimed: true, records, daily: {}, houseRules: {} }, version: 2 }));
      localStorage.setItem("focus-seeded", "1");
    },
    { "stud/bringIn": rec({ bringIn: { seen: 10, wrong: 7 }, showing: { seen: 10, wrong: 1 } }) },
  );
  await page.goto("/stats/");
  await page.getByRole("link", { name: /3번째 딜 브링인/ }).click();
  // From a menu it starts at once; the address deals the same questions again.
  await tableUp(page);
  await expect(page).toHaveURL(/\/games\/stud\/bringIn\/\?seed=.*&focus=bringIn/);
  // Left and back: it goes on as the same kind of round.
  await page.getByRole("button", { name: "뒤로" }).click();
  await expect(page.getByText(/^(?!집중).* · 3번째 딜 브링인/)).toBeVisible();
  const start = page.getByRole("button", { name: "시작", exact: true });
  await expect(page.getByText("집중 연습: 3번째 딜 브링인")).toBeVisible();
  await page.getByRole("button", { name: "전체로" }).click();
  await expect(page.getByText(/집중 연습/)).toHaveCount(0);
  await page.getByRole("button", { name: "이어서 하기" }).click();
  await tableUp(page);

  const next = page.getByRole("button", { name: /^(다음 문제|결과 보기)/ });
  for (let i = 0; i < 10; i++) {
    await page.getByRole("button", { name: /^\d번/, disabled: false }).first().click();
    await next.click();
  }
  await expect(page.getByText("맞힌 문제")).toBeVisible();
  // Neither the best score of the minute nor a shared result.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mixgame-v2")!).state.records["stud/bringIn"])).toMatchObject({ best: { 4: 9 }, plays: 3 });
  await page.getByRole("button", { name: /^더 풀기: / }).first().click();
  await expect(page.getByText(/^집중 연습: /)).toBeVisible();
  await expect(start).toBeEnabled();
});

test("challenge page: the type missed most lately, one tap from a round of it", async ({ page }) => {
  await page.goto("/challenge/");
  await expect(page.getByRole("link", { name: /약한 유형/ })).toHaveCount(0);
  await page.evaluate(() => {
    // Missed half the time once, but not lately; the other type is the weak one now.
    const tags = { bringIn: { seen: 40, wrong: 20, last: "1".repeat(20) }, showing: { seen: 6, wrong: 3, last: "010101" } };
    const records = { "stud/bringIn": { best: {}, plays: 3, correct: 23, total: 46, lastPlayed: null, tags } };
    localStorage.setItem("mixgame-v2", JSON.stringify({ state: { lang: "ko", sound: false, records, daily: {}, houseRules: {} }, version: 2 }));
  });
  await page.reload();
  const row = page.getByRole("link", { name: /약한 유형/ });
  await expect(row).toContainText("최근 6문제 중 3개 틀림");
  await row.click();
  await expect(page).toHaveURL(/\/games\/stud\/bringIn\/\?focus=showing$/);
  await expect(page.getByText(/^집중 연습: /)).toBeVisible();
});

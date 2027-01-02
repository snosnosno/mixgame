import { expect, test } from "@playwright/test";
import { confirmPick, playerTile, tableUp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
});

test("the explanation of a showdown shows the hand that was picked and why it does not win", async ({ page }) => {
  await page.goto("/games/plo/showdown/?seed=a");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await playerTile(page, 2).click();
  await confirmPick(page);
  await page.getByRole("button", { name: "해설", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("내가 고른 답 · 2번")).toBeVisible();
  await expect(sheet.getByText(/홀카드 1장 \+ 보드 4장이라 쓸 수 없습니다/)).toBeVisible();
});

test("the explanation of an amount says where the one entered went wrong", async ({ page }) => {
  await page.goto("/games/plo/potLimit/?seed=ex5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  const submit = page.getByRole("button", { name: "제출" });
  await expect(async () => {
    await page.clock.runFor(1000);
    expect(await submit.count()).toBe(1);
  }).toPass();
  await page.keyboard.type("92500");
  await submit.click();
  await page.getByRole("button", { name: "해설", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("내 답 92,500")).toBeVisible();
  await expect(page.getByRole("dialog").getByText(/여기에 현재 베팅을 더해야/)).toBeVisible();
});

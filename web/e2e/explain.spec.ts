import { expect, test } from "@playwright/test";
import { confirmPick, playerTile, tableUp, tapSeats } from "./helpers";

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

test("the explanation of a wrong side pot says what is wrong with it", async ({ page }) => {
  await page.goto("/games/nlhe/sidePot/?seed=shot&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  for (const d of "100") await page.getByRole("button", { name: d, exact: true }).click();
  await tapSeats(page, 1);
  await page.getByRole("button", { name: "팟 확인" }).click();
  await page.getByRole("button", { name: "해설", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("내 답 · 메인팟 100")).toBeVisible();
  await expect(sheet.getByText(/이 팟에도 칩을 냈으니 받을 수 있습니다/)).toBeVisible();
});

test("the explanation of a wrong way to deal says when the burn was left out", async ({ page }) => {
  await page.goto("/games/27td/drawShortage/?seed=a&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await page.getByRole("button", { name: "평소대로 딜" }).click();
  await page.getByRole("button", { name: "해설", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("내 답 · 평소대로 딜")).toBeVisible();
  await expect(sheet.getByText(/번 1장이 빠졌습니다\. 스텁 7장은 교체할 7장과 같아서/)).toBeVisible();
});

test("the explanation of a wrong seat says what the seat was picked for", async ({ page }) => {
  await page.goto("/games/stud/bringIn/?seed=a&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  await playerTile(page, 5).click();
  await page.getByRole("button", { name: "해설", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("내 답 · 5번")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("숫자는 같습니다. 이럴 때는 무늬로 정합니다.")).toBeVisible();

  await page.goto("/games/nlhe/showdownOrder/?seed=c&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  const button = page.getByRole("region", { name: "액션", exact: true }).getByRole("button", { name: /BTN/ });
  await expect(async () => {
    await page.clock.runFor(1000);
    expect(await button.isEnabled()).toBe(true);
  }).toPass();
  await button.click();
  await page.getByRole("button", { name: "해설", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(/앞 라운드에서 공격한 사람입니다/)).toBeVisible();
});

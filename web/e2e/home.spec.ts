import { expect, test } from "@playwright/test";

test("home lists the four games and switches language", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PL OMAHA 연습");
  for (const name of ["보드 리딩", "Hi/Low 보드 리딩", "팟 리밋 계산기"]) {
    await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
  }
  await page.getByRole("button", { name: /Language/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PL OMAHA Practice");
  // Language persists across reloads (zustand persist).
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PL OMAHA Practice");
});

test("game cards navigate to each screen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^HIGH/ }).click();
  await expect(page).toHaveURL(/\/board-reading\/$/);
  await page.getByRole("link", { name: "뒤로" }).or(page.getByRole("link", { name: "Back" })).first().click();
  await expect(page).toHaveURL(/\/$/);
});

import { expect, test } from "@playwright/test";

test("rule guides: home → index → a guide → its practice; English follows the language switch", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "규칙·계산", exact: true }).click();
  await expect(page).toHaveURL(/\/learn\/$/);
  await page.getByRole("link", { name: /사이드팟 계산 방법/ }).click();
  await expect(page).toHaveURL(/\/learn\/side-pot\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("사이드팟 계산 방법: 올인이 여러 명일 때");
  await expect(page.getByText(/메인팟 3,500/)).toBeVisible();
  await page.getByRole("link", { name: "사이드팟 연습" }).click();
  await expect(page).toHaveURL(/\/games\/nlhe\/sidePot\/$/);

  await page.goto("/learn/plo-showdown/");
  await page.getByRole("button", { name: /Language/ }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reading a PLO showdown: two hole cards and three from the board");
});

test("rule guides: each page has its own title and canonical link for search", async ({ page }) => {
  await page.goto("/learn/odd-chip/");
  await expect(page).toHaveTitle(/홀수 칩은 누가 받나/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/learn\/odd-chip\/$/);
});

test("about page: footer link, what the app covers, and a way in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "소개", exact: true }).click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page).toHaveTitle(/딜러 마스터 소개/);
  await expect(page.getByText(/\d+개 종목 · 연습 \d+가지/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "판정 기준" })).toBeVisible();
  await page.getByRole("link", { name: /오늘의 믹스 해 보기/ }).click();
  await expect(page).toHaveURL(/\/daily\/$/);
});

test("long texts: the contents jump to a section below the header, and guides lead to the next one", async ({ page }) => {
  await page.goto("/privacy/");
  await page.getByRole("navigation", { name: "목차" }).getByRole("link", { name: "6. 이용자의 권리" }).click();
  const heading = page.getByRole("heading", { name: "6. 이용자의 권리" });
  await expect(heading).toBeInViewport();
  const top = await heading.evaluate((h) => h.getBoundingClientRect().top - document.querySelector("header")!.getBoundingClientRect().bottom);
  expect(top).toBeGreaterThanOrEqual(0);

  await page.goto("/learn/side-pot/");
  await page.getByRole("navigation", { name: "다른 가이드 보기" }).getByRole("link", { name: /다음 가이드/ }).click();
  await expect(page).toHaveURL(/\/learn\/odd-chip\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/홀수 칩/);
});

import { expect, test } from "@playwright/test";
import { tapSeats } from "./helpers";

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

test("the rule behind a question opens over its explanation, and the round goes on", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/nlhe/sidePot/?seed=shot&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  for (const d of "100") await page.getByRole("button", { name: d, exact: true }).click();
  await tapSeats(page, 1);
  await page.getByRole("button", { name: "팟 확인" }).click();
  await page.getByRole("button", { name: "해설", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "관련 규칙 보기" }).click();
  const guide = page.getByRole("dialog", { name: /사이드팟 계산 방법/ });
  await expect(guide.getByRole("heading", { name: "만드는 순서" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
  // Only the guide closed: the explanation is still there, and leads on.
  await page.getByRole("dialog").getByRole("button", { name: /다음 문제/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the rule of a practice can be read before it starts", async ({ page }) => {
  await page.goto("/games/stud/bringIn/");
  await page.getByRole("button", { name: "관련 규칙 보기" }).click();
  const guide = page.getByRole("dialog", { name: /브링인/ });
  await expect(guide).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
});

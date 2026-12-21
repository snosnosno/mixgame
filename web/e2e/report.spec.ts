import { expect, test, type Page } from "@playwright/test";
import { endGame } from "./helpers";

// The report link needs a support address in the build (NEXT_PUBLIC_SUPPORT_EMAIL).
const EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;

async function pad(page: Page, amount: string) {
  for (const d of amount) await page.getByRole("button", { name: d, exact: true }).click();
}

test("ruling report: after a miss and in review, a mail with the question's code and replay link", async ({ page }) => {
  test.skip(!EMAIL, "built without a support address");
  await page.clock.install();
  await page.goto("/games/nlhe/sidePot/?seed=shot&players=5");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await pad(page, "100");
  await page.getByRole("group", { name: "자격자" }).first().getByRole("button", { name: "1번", exact: true }).click();
  await page.getByRole("button", { name: "팟 확인" }).click();
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
  const report = page.getByRole("link", { name: "판정이 이상한가요? 신고하기" });
  await expect(report).toHaveCount(0); // only with the explanation open
  await page.getByRole("button", { name: "해설", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "판정이 이상한가요? 신고하기" })).toBeVisible();
  const href = await report.getAttribute("href");
  expect(href).toMatch(new RegExp(`^mailto:${EMAIL!.replace(/[.@]/g, "\\$&")}\\?`));
  const body = new URLSearchParams(href!.slice(href!.indexOf("?") + 1)).get("body")!;
  expect(body).toContain("문제 코드: nlhe|sidePot|shot:1|5||");
  expect(body).toContain("/games/nlhe/sidePot/?seed=shot&players=5 (#1)");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await expect(report.first()).toHaveAttribute("href", /nlhe%7CsidePot%7Cshot%3A1%7C5/);
});

test("ruling report: no link without a support address", async ({ page }) => {
  test.skip(!!EMAIL, "built with a support address");
  await page.goto("/notes/");
  await page.evaluate(() =>
    localStorage.setItem("mixgame-notes", JSON.stringify({ state: { notes: [{ variant: "plo", drill: "showdown", seed: "a:1", players: 4, at: "2026-12-20T10:00:00Z", misses: 1 }] }, version: 1 })),
  );
  await page.reload();
  await expect(page.getByText("남은 오답 1문제")).toBeVisible();
  await expect(page.getByRole("link", { name: /신고하기/ })).toHaveCount(0);
});

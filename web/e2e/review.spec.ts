import { expect, test } from "@playwright/test";
import { confirmPick, endGame, playerTile, tableUp } from "./helpers";

test("the result leads on, and the review can go through the missed questions only", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/games/nlhe/showdown/?seed=shot");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  // Seat 1 is right only now and then: a round with both right and missed questions.
  for (let k = 0; k < 6; k++) {
    await playerTile(page, (k % 2) + 1).click();
    await confirmPick(page);
    const next = page.getByRole("button", { name: /다음 문제/ });
    await page.clock.runFor(1000);
    if (await next.count()) await next.click();
    await expect(page.getByRole("button", { name: /^확인/ })).toBeVisible();
  }
  await endGame(page);

  // "Play again" is on the first screen of the result, above the details.
  await expect(page.getByRole("button", { name: /다시 하기/ })).toBeInViewport({ ratio: 1 });
  const marks = await page.getByRole("button", { name: /^문제 \d+: / }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
  const missed = marks.filter((m) => !m.includes("정답")).map((m) => Number(/\d+/.exec(m)![0]));
  expect(missed.length).toBeGreaterThan(1);
  expect(missed.length).toBeLessThan(marks.length);

  await page.getByRole("button", { name: "다시 보기", exact: true }).click();
  const at = (n: number) => expect(page.getByText(`문제 ${n} / ${marks.length}`, { exact: true })).toBeVisible();
  const next = page.getByRole("button", { name: "다음", exact: true });
  await at(missed[0]);
  await expect(next).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: `틀린 문제만 ${missed.length}` }).click();
  for (const n of missed.slice(1)) {
    await next.click();
    await at(n);
  }
  await expect(next).toBeDisabled();
  await page.keyboard.press("ArrowLeft");
  await at(missed.at(-2)!);
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("button", { name: /다시 하기/ })).toBeVisible();
});

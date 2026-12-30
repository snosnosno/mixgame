import { expect, test, type Page } from "@playwright/test";
import { endGame, holdClock } from "./helpers";

async function finishGame(page: Page) {
  await page.clock.install();
  await page.goto("/games/27td/fixedLimit/?seed=share&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const skip = page.getByRole("button", { name: "캡 (콜만)" });
  await skip.click();
  await endGame(page);
}

test("result share: where there is no share sheet the picture is downloaded", async ({ page }) => {
  await finishGame(page);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "결과 공유" }).click()]);
  expect(file.suggestedFilename()).toMatch(/^dealer-master-\d{4}-\d\d-\d\d\.png$/);
  await expect(page.getByText("결과 이미지를 저장했습니다.")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("result share: the share sheet gets the picture and a plain link; closing it is not an error", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { shared: { type: string; size: number; text: string }[] };
      w.shared = [];
      navigator.canShare = () => true;
      navigator.share = async (d) => {
        w.shared.push({ type: d!.files![0].type, size: d!.files![0].size, text: d!.text! });
        throw new DOMException("closed", "AbortError");
      };
    });
    await finishGame(page);
    const button = page.getByRole("button", { name: "결과 공유" });
    await button.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared.length)).toBe(1);
    const [sent] = await page.evaluate(() => (window as unknown as { shared: { type: string; size: number; text: string }[] }).shared);
    expect(sent.type).toBe("image/png");
    expect(sent.size).toBeGreaterThan(10_000);
    expect(sent.text).toContain("/games/27td/fixedLimit/?ref=share");
    expect(sent.text).not.toContain("seed");
    await expect(button).toBeEnabled();
    await expect(page.getByText("이미지를 만들지 못했습니다")).toHaveCount(0);
  });
});

test("limit drill before the draw: both blinds are up before anyone acts", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/27td/fixedLimit/?seed=share&players=4");
  await holdClock(page);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  // The betting plays out once the table is up: the clock is moved until then and no further.
  test.setTimeout(90_000);
  const up = page.locator('[data-table3d="ready"]');
  while (!(await up.count())) await page.clock.runFor(50);
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("드로우 전")).toBeVisible();
  const seat = (name: string) => table.locator("[data-seat]").filter({ hasText: new RegExp(`^${name}`) });
  await expect(seat("SB")).toContainText("놓인 칩 100");
  await expect(seat("BB")).toContainText("놓인 칩 200");
});

test("limit drill: the table posts the blinds (or stud's small bet), never the big bet", async ({ page }) => {
  await page.goto("/games/27td/fixedLimit/?seed=f24&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("블라인드 500/1,000")).toBeVisible();
  await expect(table.getByText("1,000/2,000")).toHaveCount(0);
  await page.goto("/games/stud/fixedLimit/?seed=e2e&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(table.getByText(/^스몰 벳 [\d,]+$/)).toBeVisible();
});

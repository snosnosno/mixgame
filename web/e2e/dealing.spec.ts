import { expect, test } from "@playwright/test";

test("3D dealing: a misplaced card is named and the hand still runs to the river", async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/dealing/");
  const table = page.locator("canvas");
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });

  // Setting the first card down on the board.
  const box = (await table.boundingBox())!;
  const [x, y] = (await table.getAttribute("data-deck"))!.split(",").map(Number);
  await page.mouse.move(box.x + x * box.width, box.y + y * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.5 * box.width, box.y + 0.55 * box.height, { steps: 6 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expect(page.getByRole("status")).toContainText("아직 모두 두 장씩");

  const autoUntil = (step: string) =>
    expect(async () => {
      if ((await table.getAttribute("data-step")) !== step) await page.getByRole("button", { name: "대신 해 주기" }).click({ timeout: 500 }).catch(() => {});
      await expect(table).toHaveAttribute("data-step", step, { timeout: 50 });
    }).toPass({ timeout: 45_000, intervals: [50] });
  await autoUntil("tap");
  // The dealer's tap on the bare cloth, by hand.
  await expect(table).toHaveAttribute("data-moving", "0", { timeout: 15_000 });
  const [fx, fy] = (await table.getAttribute("data-front"))!.split(",").map(Number);
  await page.mouse.click(box.x + fx * box.width, box.y + fy * box.height);
  await expect(table).toHaveAttribute("data-step", "burn");
  await autoUntil("done");
  await expect(page.getByText("실수 1")).toBeVisible();
  await page.getByRole("button", { name: "새로 딜하기" }).click();
  await expect(table).toHaveAttribute("data-step", "deal");
  expect(errors).toEqual([]);
});

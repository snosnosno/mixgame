import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page, kind: string) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dealing/");
  const table = page.locator("canvas");
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  await page.getByLabel("상황").selectOption(kind);
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  await expect(table).toHaveAttribute("data-step", "deal");
  const at = async (what: "deck" | "front" | "grab" | "aim") => {
    await expect(table).toHaveAttribute("data-moving", "0", { timeout: 15_000 });
    const box = (await table.boundingBox())!;
    const [x, y] = (await table.getAttribute(`data-${what}`))!.split(",").map(Number);
    return [box.x + x * box.width, box.y + y * box.height] as const;
  };
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 8 });
    await page.waitForTimeout(300);
    await page.mouse.up();
  };
  const autoUntil = (steps: RegExp) =>
    expect(async () => {
      if (!steps.test((await table.getAttribute("data-step"))!)) await page.getByRole("button", { name: "대신 해 주기" }).click({ timeout: 500 }).catch(() => {});
      await expect(table).toHaveAttribute("data-step", steps, { timeout: 50 });
    }).toPass({ timeout: 60_000, intervals: [30] });
  return { table, at, drag, autoUntil };
};

test("3D dealing: mistakes are named, bets are taken by hand and the pot is pushed", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { table, at, drag, autoUntil } = await open(page, "allFold");

  // The first card set down in front of the dealer's board.
  const [x, y] = await at("deck");
  await drag([x, y], [x, y - (await table.boundingBox())!.height * 0.15]);
  await expect(page.getByRole("status")).toContainText("아직 모두 두 장씩");

  // Burning while somebody still has to act.
  await autoUntil(/^bet$/);
  await drag(await at("deck"), await at("front"));
  await page.mouse.click(...(await at("aim")));
  await expect(table).toHaveAttribute("data-step", /^(bet|muck)$/);

  // Folded cards, by hand, to the muck.
  await autoUntil(/^muck$/);
  await drag(await at("grab"), await at("aim"));
  await expect(table).not.toHaveAttribute("data-step", "muck");

  // The pot, by hand, to the only player left.
  await autoUntil(/^push$/);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "done");
  await expect(page.getByText("승자:")).toBeVisible();
  await page.getByRole("button", { name: "새로 딜하기" }).click();
  await expect(table).toHaveAttribute("data-step", "deal");
  expect(errors).toEqual([]);
});

test("3D dealing: a side pot hand runs to the end, through a turned screen", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { at, autoUntil } = await open(page, "sidePot");
  await autoUntil(/^collect$/);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await autoUntil(/^show$/);
  await page.mouse.click(...(await at("aim")));
  await autoUntil(/^push$/);
  await expect(page.getByText("사이드 1", { exact: true })).toBeVisible();
  await autoUntil(/^done$/);
  expect(errors).toEqual([]);
});

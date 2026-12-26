import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page, kind?: string) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dealing/");
  const table = page.locator("canvas");
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  if (kind) {
    await page.getByLabel("상황").selectOption(kind);
    await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
    // Between hands the deck is only shuffled.
    await expect(table).toHaveAttribute("data-step", "riffle");
    await page.getByRole("button", { name: "셔플 건너뛰기" }).click();
    await expect(table).toHaveAttribute("data-step", "deal");
  }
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
  await expect(table).toHaveAttribute("data-step", "riffle");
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

test("3D dealing: a new deck is spread, washed, shuffled and cut before the deal", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { table, at, drag, autoUntil } = await open(page);
  await expect(table).toHaveAttribute("data-step", "fan");
  const stroke = async () => drag(await at("grab"), await at("aim"));

  // By hand: the ribbon (two rows on a phone).
  await expect(async () => {
    if ((await table.getAttribute("data-step")) === "fan") await stroke();
    await expect(table).toHaveAttribute("data-step", "turnover", { timeout: 200 });
  }).toPass({ timeout: 20_000 });

  // Turned over by the app, washed by hand, with the screen turned half way.
  await autoUntil(/^wash$/);
  await stroke();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect(async () => {
    if ((await table.getAttribute("data-step")) === "wash") {
      const [[x, y], [to]] = [await at("grab"), await at("aim")];
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let k = 0; k <= 90; k++) await page.mouse.move(x + (to - x) * (0.5 - 0.5 * Math.cos(k / 9)), y + Math.sin(k / 2.3) * (to - x) * 0.18);
      await page.mouse.up();
    }
    await expect(table).toHaveAttribute("data-step", "gather", { timeout: 200 });
  }).toPass({ timeout: 40_000 });

  // The deck pulled towards the dealer: a strip, where a riffle is due.
  await autoUntil(/^riffle$/);
  const [x, y] = await at("grab");
  await drag([x, y], [x, y + 60]);
  await expect(page.getByRole("status")).toContainText("지금은 리플입니다");
  // Parted by hand, then held until every card is down.
  await stroke();
  await stroke();
  await autoUntil(/^strip$/);
  await stroke();
  await autoUntil(/^cut$/);
  await stroke();
  await stroke();
  await expect(table).toHaveAttribute("data-step", "deal");
  await autoUntil(/^bet$/);
  expect(errors).toEqual([]);
});

test("3D dealing: skipping the shuffle while cards are still moving goes straight to a clean deal", async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/dealing/");
  const table = page.locator("canvas");
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  const near = await table.getAttribute("data-deck");
  // Both in the page: a click from outside may come after the cards have stopped.
  await page.evaluate(async () => {
    const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
    button("대신 해 주기").click();
    while (document.querySelector("canvas")!.dataset.moving === "0") await new Promise(requestAnimationFrame);
    button("셔플 건너뛰기").click();
  });
  await expect(table).toHaveAttribute("data-step", "deal");
  // The camera leans back to show every seat.
  await expect(table).not.toHaveAttribute("data-deck", near!, { timeout: 15_000 });
  await expect(table).toHaveAttribute("data-moving", "0", { timeout: 15_000 });
  await expect(page.getByText("실수 0")).toBeVisible();
  expect(errors).toEqual([]);
});

import { expect, test } from "@playwright/test";
import { tableUp } from "./helpers";

// What a phone shows with the browser's own bars on screen, not the bare 390x844.
const SIZES = [{ width: 390, height: 670 }, { width: 360, height: 600 }];
const GAMES = ["shortdeck/noLimit", "plo8/potLimit", "stud/fixedLimit", "27td/fixedLimit", "plo8db/showdown"];

for (const size of SIZES) {
  for (const game of GAMES) {
    test(`${game} at ${size.width}x${size.height}: the game and the question are in full view`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto(`/games/${game}/?seed=AUDIT1&players=6`);
      // As on a phone: scrolled down to reach the start button.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.getByRole("button", { name: "시작", exact: true }).click();
      await tableUp(page);
      const ask = page.locator("[data-ask]");
      await expect(ask).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const skip = page.getByRole("button", { name: "건너뛰기" });
      if (await skip.count()) await skip.click();

      const header = page.locator("header");
      const clipped = await header.locator("h1 *").evaluateAll((els) => els.filter((e) => getComputedStyle(e).overflow === "hidden" && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
      expect(clipped).toEqual([]);
      const [bar, title] = [await header.boundingBox(), await header.locator("h1").boundingBox()];
      expect(title!.height).toBeLessThanOrEqual(bar!.height);

      if (game.endsWith("showdown")) return;
      const pad = page.getByRole("button", { name: "제출" });
      if (!(await pad.count())) return; // this seed asks a yes/no question
      const hidden = await page.evaluate(() => {
        const padBox = [...document.querySelectorAll("main *")].find((e) => getComputedStyle(e).position === "sticky" && getComputedStyle(e).bottom === "0px")!;
        return document.querySelector("main section")!.getBoundingClientRect().bottom - padBox.getBoundingClientRect().top;
      });
      expect(hidden).toBeLessThanOrEqual(0);
    });
  }
}

// One of each kind of answer: keypad, choices, confirm, chips.
for (const game of ["shortdeck/noLimit", "plo8/potLimit", "stud/fixedLimit", "plo8db/showdown", "stud/showdown", "nlhe/payout", "nlhe/sidePot", "nlhe/showdownOrder", "27td/drawShortage"]) {
  test(`${game}: the answer buttons stay at the bottom of the screen, scrolled or not`, async ({ page }) => {
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`/games/${game}/?seed=AUDIT1&players=6`);
      await page.getByRole("button", { name: "시작", exact: true }).click();
      await tableUp(page);
      await expect(page.locator("[data-ask]")).toBeVisible();
      const skip = page.getByRole("button", { name: "건너뛰기" });
      if (await skip.count()) await skip.click();
      const dock = page.locator("[data-dock]");
      for (const y of [0, 100000]) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await expect.poll(async () => { const b = (await dock.boundingBox())!; return Math.round(b.y + b.height); }).toBe(size.height);
      }
    }
  });
}

for (const game of ["plo/potLimit", "nlhe/showdown", "plo8db/showdown", "27td/fixedLimit", "shortdeck/noLimit", "nlhe/showdownOrder", "stud/showdownOrder", "stud/bringIn", "27td/drawShortage"]) {
  test(`${game}: a phone held sideways shows the question and every answer button without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(`/games/${game}/?seed=AUDIT1&players=6`);
    await page.getByRole("button", { name: "시작", exact: true }).click();
    await tableUp(page);
    const skip = page.getByRole("button", { name: "건너뛰기" });
    if (await skip.count()) await skip.click();
    await expect(page.locator("[data-ask]")).toBeInViewport({ ratio: 1 });
    for (const b of await page.locator("[data-dock] button").all()) await expect(b).toBeInViewport({ ratio: 1 });
  });
}

test("a small phone: the seat asked about is not behind the keypad", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto("/games/plo/potLimit/?seed=AUDIT1&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await tableUp(page);
  const skip = page.getByRole("button", { name: "건너뛰기" });
  if (await skip.count()) await skip.click();
  const pad = (await page.locator("[data-dock]").boundingBox())!;
  const seat = (await page.locator('[data-seat][aria-current="true"]').boundingBox())!;
  expect(seat.y + seat.height).toBeLessThanOrEqual(pad.y);
});

for (const game of ["nlhe/showdown", "plo8db/showdown", "nlhe/showdownOrder", "stud/bringIn", "27td/drawShortage"]) {
  test(`${game}: on a small phone held sideways nothing lies over the table, also after an answer`, async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await page.goto(`/games/${game}/?seed=AUDIT1&players=4`);
    await page.getByRole("button", { name: "시작", exact: true }).click();
    await tableUp(page);
    const skip = page.getByRole("button", { name: "건너뛰기" });
    if (await skip.count()) await skip.click();
    const table = page.locator("[data-table3d]");
    const covered = async () => {
      const t = (await table.boundingBox())!;
      if (t.y + t.height > 360) return "below the screen";
      for (const dock of await page.locator("[data-dock]:visible").all()) {
        const d = (await dock.boundingBox())!;
        if (d.x < t.x + t.width && d.x + d.width > t.x && d.y < t.y + t.height && d.y + d.height > t.y) return "under the buttons";
      }
      return "";
    };
    await expect.poll(covered).toBe("");
    const before = (await table.boundingBox())!;
    // Any answer: a miss leaves "next question" on the screen.
    for (let i = 0; i < 6 && !(await page.getByRole("button", { name: /다음 문제/ }).count()); i++) {
      if (game === "27td/drawShortage") await page.locator("[data-dock] button:enabled").nth(i % 3).click();
      else await page.locator("[data-seat]:enabled").nth(i % 2).click();
      const confirm = page.getByRole("button", { name: /^확인/ });
      if ((await confirm.count()) && (await confirm.isEnabled())) await confirm.click();
      await page.waitForTimeout(1500);
    }
    await expect(page.getByRole("button", { name: /다음 문제/ })).toBeInViewport({ ratio: 1 });
    await expect.poll(covered).toBe("");
    expect((await table.boundingBox())!.width).toBeCloseTo(before.width, 0);
  });
}

for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 740, height: 360 }]) {
  test(`bet amounts at ${size.width}x${size.height}: the blinds, the pot, the bets and what each seat did can all be read`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const seed of ["a", "b", "d"]) {
      await page.goto(`/games/plo/potLimit/?seed=${seed}&players=6&bb=2000`);
      await page.getByRole("button", { name: "시작", exact: true }).click();
      await tableUp(page);
      const skip = page.getByRole("button", { name: "건너뛰기" });
      if (await skip.count()) await skip.click();
      await expect(page.locator('[data-seat][aria-current="true"]')).toBeVisible();
      expect(await page.locator("[data-pile]").count()).toBe(seed === "a" ? 0 : 1);
      expect((await page.locator("[data-note]").boundingBox())!.width).toBeGreaterThan(60);
      const over = await page.locator("[data-table3d]").evaluate((table) => {
        const boxes = (q: string) => [...table.querySelectorAll(q)].filter((e) => e.textContent?.trim()).map((e) => ({ text: e.textContent, r: e.getBoundingClientRect() }));
        const texts = [...boxes("[data-note]"), ...boxes("[data-seat] > span > span:last-child")];
        return texts.flatMap((a) => boxes("[data-bet], [data-pile]").filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 4 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 4 && a.r.width < 200).map((b) => `${b.text} over ${a.text}`));
      });
      expect(over).toEqual([]);
      // The pot makes room for the blinds, also in a phone's own, wider font.
      if (seed === "a") continue;
      await page.addStyleTag({ content: "[data-note] { letter-spacing: 0.1em }" });
      const [note, pot] = [(await page.locator("[data-note]").boundingBox())!, (await page.locator("[data-pile]").boundingBox())!];
      expect(pot.x + pot.width).toBeLessThan(note.x);
    }
  });
}

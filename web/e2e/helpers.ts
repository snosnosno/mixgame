import { expect, test, type Page } from "@playwright/test";

export const playerTile = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${n}번`) });

/** At least this long for a test with a 3D table, more where the config or the test says so. */
const moreTime = () => test.setTimeout(Math.max(test.info().timeout, 90_000));

/** The 3D table shows the question. A CI machine draws it with its CPU: the first one can take longer than the usual 5 s, and the test gets more time. */
export async function tableUp(page: Page) {
  moreTime();
  await expect(page.locator('[data-table3d="ready"]')).toBeVisible({ timeout: 30_000 });
}

/** Award the current half to the picked seats (showdown drills pick, then confirm). */
export const confirmPick = (page: Page) => page.getByRole("button", { name: /^확인/ }).click();

/**
 * Stops the installed clock before a right answer: the next question comes after 0.9 s, so on a busy
 * machine its verdict can be gone before it is read. runFor still moves the clock. The clock runs on until
 * it is stopped, which took more than a second on a slow machine: 5 s is well ahead of it.
 */
export const holdClock = async (page: Page) => page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));

/**
 * Lets the drill clock run out. A miss stops the clock until "next question", and betting replays
 * stop it too, so move on first and give it more than the 60 s.
 */
export async function endGame(page: Page) {
  moreTime();
  const next = page.getByRole("button", { name: /다음 문제/ });
  if (await next.waitFor({ timeout: 1500 }).then(() => true, () => false)) await next.click();
  // In small steps: each replayed action schedules the next one only after React renders. Jumps, not runFor: that
  // would draw every frame in between (30 a step), which takes a minute and more without a GPU.
  for (let i = 0; i < 200 && !(await page.getByText("시간 종료").count()); i++) await page.clock.fastForward(500);
}

/** Answers whatever drill is on screen: a keypad gets "1", otherwise the k-th enabled button (cycling). */
export async function answerSomething(page: Page, k: number) {
  // The game-change card lies over the last table: nothing to answer.
  if (await page.locator("main [inert]").count()) return;
  // A new 3D table comes up on a timer, which a stopped clock never fires.
  const loading = page.locator('[data-table3d="loading"]');
  if (await loading.count()) {
    await expect(async () => {
      await page.clock.runFor(50);
      expect(await loading.count()).toBe(0);
    }).toPass({ timeout: 30_000 });
  }
  const submit = page.getByRole("button", { name: "제출" });
  if (await submit.count()) {
    await page.keyboard.type("1");
    await submit.click();
    return;
  }
  // Payout: the pot cut in two, all of it on the first stack, pushed to the first winner, then push.
  const rest = page.getByRole("button", { name: "나머지 쌓기" });
  if (await rest.count()) {
    await page.getByRole("group", { name: "팟 나누기" }).getByRole("button", { name: "2", exact: true }).click();
    if (await rest.isEnabled()) await rest.click();
    await page.locator("[data-seat]:enabled").first().click();
    await page.getByRole("button", { name: "분배 확인" }).click();
    return;
  }
  const buttons = page.locator("main button:enabled").filter({ hasNotText: "바로 보기", visible: true });
  const n = await buttons.count();
  if (n > 0) await buttons.nth(k % n).click();
}

/** Building pots: puts these seats (from 1) in the pot being edited, or takes them out, on the table. */
export async function tapSeats(page: Page, ...seats: number[]) {
  for (const s of seats) await page.locator("[data-seat]").nth(s - 1).click();
}
/** The pots so far: one tab each. */
export const potTab = (page: Page, k: number) => page.getByRole("group", { name: "내 팟" }).locator("[aria-pressed]").nth(k);

/** A first visit, except that the hints shown once for each practice have been read. */
export const FIRST_VISIT = {
  cookies: [],
  origins: [{ origin: "http://127.0.0.1:4173", localStorage: [{ name: "mixgame-seen", value: JSON.stringify(["showdown", "potLimit", "noLimit", "fixedLimit", "sidePot", "payout", "showdownOrder", "bringIn", "drawShortage", "dealing", "chipCount"]) }] }],
};

import { expect, test, type Locator, type Page } from "@playwright/test";
import { endGame, holdClock } from "./helpers";

/** Tap a winner's pile. */
const pick = (page: Page, seat: number) => page.getByRole("button", { name: new RegExp(`^${seat}번 [\\d,]+$`) }).click();
/** Put chips of these values ("25,000", "1,000" …) from the pot on the dealer's stack. */
async function chips(page: Page, taps: string[]) {
  for (const tap of taps) await page.getByRole("button", { name: `${tap} 칩 쌓기`, exact: true }).click();
}
/** The dealer's stack, named by its amount and who it goes to. */
const stackTray = (page: Page) => page.locator("[data-stack]");

test("payout drill (PLO8): a pot of mixed chips, paid by pushing chips and by typing", async ({ page }) => {
  await page.clock.install();
  // Seed "shot2", 6 players: pot 106,000 = 25,000×3 · 5,000×6 · 1,000×1. Low to seat 1 (53,000);
  // high 53,000 split by seats 4 and 6, button on 6: the odd 1,000 to seat 4 → 27,000 / 26,000.
  await page.goto("/games/plo8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("팟 106,000을 나눠 주세요")).toBeVisible();
  await expect(page.getByText("25,000×3 · 5,000×6 · 1,000×1")).toBeVisible();
  const push = page.getByRole("button", { name: "분배 확인" });

  // 53,000 for seat 1: two 25,000s and three 1,000s, but the pot holds one 1,000.
  await chips(page, ["25,000", "25,000", "1,000"]);
  await expect(page.getByRole("button", { name: "1,000 칩 쌓기", exact: true })).toBeDisabled();
  // Change is made by hand: a 5,000 broken into five 1,000s.
  await page.getByRole("button", { name: "칩 교환", exact: true }).click();
  await expect(page.getByRole("button", { name: "1,000 칩 교환", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "5,000 칩 교환", exact: true }).click();
  await page.getByRole("button", { name: "칩 교환", exact: true }).click();
  await chips(page, ["1,000"]);
  await expect(stackTray(page)).toHaveAccessibleName("쌓은 칩 52,000을 1번에게 주기");
  await chips(page, ["1,000", "1,000"]);
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(stackTray(page)).toHaveAccessibleName("쌓은 칩 53,000을 1번에게 주기");
  await expect(stackTray(page)).toContainText("25,000×2 · 1,000×3");
  await pick(page, 1);
  await expect(page.getByRole("button", { name: "1번 53,000" })).toBeVisible();
  await expect(page.getByText("남은 팟 53,000").first()).toBeVisible();
  await expect(push).toBeDisabled();

  await pick(page, 4);
  await page.getByRole("tab", { name: "숫자 입력" }).click();
  await page.keyboard.type("27000");
  await page.getByRole("button", { name: "다음 승자" }).click();
  await page.keyboard.type("26000");
  await holdClock(page);
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();

  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("팟 106,000 = 25,000×3 · 5,000×6 · 1,000×1");
  await expect(sheet).toContainText("하이 53,000 ÷ 2명 = 26,000씩, 남는 1,000 칩 1개");
});

test("payout drill (Stud8): highest-card note, a wrong pile is marked with the right amount", async ({ page }) => {
  await page.clock.install();
  // Pot 3,100 = 1,000 · 500×4 · 100: high 1,600 to seat 6, low 1,500 to seat 2.
  await page.goto("/games/stud8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("카드: 이긴 5장 중 최고 카드")).toBeVisible();
  await chips(page, ["1,000", "500", "100"]);
  await pick(page, 2);
  await pick(page, 6);
  await page.getByRole("button", { name: "남은 팟 전부" }).click();
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
  await expect(page.locator("[data-verdict]")).toContainText("2번 1,500 · 6번 1,600");
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("이긴 5장 중 최고 카드가 높은 승자부터");
});

test("payout drill on a touch screen: a long press stacks every chip held, a drag moves them, a tap pushes the stack", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, storageState: "e2e/unlocked.json", serviceWorkers: "block", locale: "ko-KR", baseURL: "http://127.0.0.1:4173" });
  const page = await context.newPage();
  await page.goto("/games/plo8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const tray = (seat: number) => page.getByRole("button", { name: new RegExp(`^${seat}번 [\\d,]+$`) });
  const centre = async (l: Locator) => {
    const b = (await l.boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  };
  const amount = async (seat: number) => Number((await tray(seat).getAttribute("aria-label"))!.replace(/^\d번 |,/g, ""));
  const five = page.getByRole("button", { name: "5,000 칩 쌓기", exact: true });
  const stacked = async () => Number((await stackTray(page).getAttribute("aria-label"))!.replace(/^쌓은 칩 |을.*$|,/g, ""));

  // A short tap stacks exactly one.
  await five.tap();
  await expect(stackTray(page)).toHaveAccessibleName("쌓은 칩 5,000을 1번에게 주기");

  await touch("touchStart", ...(await centre(five)));
  // Past the browser's own long-press time.
  await expect(page.locator("[data-hand]")).toContainText(/×[3-9]/);
  await touch("touchEnd");
  await expect.poll(stacked).toBeGreaterThanOrEqual(20_000);
  const held = await stacked();
  // A tap on the stack pushes all of it to the winner picked.
  await stackTray(page).tap();
  await expect.poll(() => amount(1)).toBe(held);
  const given = await amount(1);

  // The 5,000s may all be on the stack: a 25,000 is dragged straight to seat 6.
  const [x, y] = await centre(page.getByRole("button", { name: "25,000 칩 쌓기", exact: true }));
  const [tx, ty] = await centre(tray(6));
  await touch("touchStart", x, y);
  for (let k = 1; k <= 5; k++) await touch("touchMove", x + ((tx - x) * k) / 5, y + ((ty - y) * k) / 5);
  await touch("touchEnd");
  await expect(tray(6)).toHaveAccessibleName("6번 25,000");
  expect(await amount(1)).toBe(given);
  await context.close();
});

test("payout drill: chips are dragged to a winner, held onto the stack, the stack dragged whole, chips dragged back", async ({ page }) => {
  // Pot 106,000 = 25,000×3 · 5,000×6 · 1,000×1; winners 1, 4 and 6.
  await page.goto("/games/plo8/payout/?seed=shot2&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const tray = (seat: number) => page.getByRole("button", { name: new RegExp(`^${seat}번 [\\d,]+$`) });
  const stack = (chip: string) => page.getByRole("button", { name: `${chip} 칩 쌓기`, exact: true });
  const centre = async (l: Locator) => {
    const b = (await l.boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  };
  const drag = async (from: Locator, to: Locator) => {
    // Both places first: time spent between press and move would pick up more chips.
    const end = await centre(to);
    await page.mouse.move(...(await centre(from)));
    await page.mouse.down();
    await page.mouse.move(...end, { steps: 8 });
    await page.mouse.up();
  };
  await drag(stack("25,000"), tray(4));
  await expect(tray(4)).toHaveAccessibleName("4번 25,000");
  await expect(tray(4)).toHaveAttribute("aria-pressed", "true");

  // Held: the hand fills up, and letting go without moving puts all of it on the stack.
  await page.mouse.move(...(await centre(stack("5,000"))));
  await page.mouse.down();
  await expect(page.locator("[data-hand]")).toContainText(/×\d/);
  await page.mouse.up();
  await expect(tray(4)).toHaveAccessibleName("4번 25,000");
  // The stack is dragged to the winner as one.
  await drag(stackTray(page), tray(4));
  await expect(tray(4)).not.toHaveAccessibleName("4번 25,000");
  await expect(stackTray(page)).toBeDisabled();
  const held = Number((await tray(4).getAttribute("aria-label"))!.replace(/^4번 |,/g, "")) - 25_000;
  expect(held).toBeGreaterThanOrEqual(10_000);
  expect(held % 5_000).toBe(0);
  // What lies there is what was put there: one 25,000 and the 5,000s, not coloured up.
  await expect(tray(4).locator("[data-chip]").first()).toHaveAttribute("data-chip", "25000");
  await expect(tray(4).locator("[data-chip]").last()).toHaveAttribute("data-chip", "5000");

  // Back to the pot, then to another winner; dropping on nothing changes nothing.
  await drag(tray(4).locator('[data-chip="25000"]').first(), page.locator("[data-pot]"));
  await expect(tray(4)).toHaveAccessibleName(`4번 ${held.toLocaleString("en-US")}`);
  await drag(tray(4).locator('[data-chip="5000"]').first(), tray(6));
  await expect(tray(6)).toHaveAccessibleName("6번 5,000");
  await drag(stack("25,000"), page.locator("[data-task]"));
  await expect(tray(6)).toHaveAccessibleName("6번 5,000");
});

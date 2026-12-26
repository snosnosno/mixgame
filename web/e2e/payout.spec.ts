import { expect, test, type Locator, type Page } from "@playwright/test";
import { endGame, holdClock } from "./helpers";

/** Tap a winner's pile. */
const pick = (page: Page, seat: number) => page.getByRole("button", { name: new RegExp(`^${seat}번 [\\d,]+$`) }).click();
/** Put chips of these values ("25,000", "1,000" …) from the pot on the stack picked. */
async function chips(page: Page, taps: string[]) {
  for (const tap of taps) await page.getByRole("button", { name: `${tap} 칩 쌓기`, exact: true }).click();
}
/** The dealer's stack n (from 1), named by its number and amount. */
const stackTray = (page: Page, n = 1) => page.locator(`[data-stack="${n - 1}"]`);
/** Cut what is named (the pot, or "스택 n") into n stacks. */
const split = (page: Page, n: number, what = "팟") => page.getByRole("group", { name: `${what} 나누기`, exact: true }).getByRole("button", { name: String(n), exact: true }).click();

// Seed "pay872", PLO8, 6 players: pot 126,000 = 25,000×4 · 5,000×5 · 1,000×1, winners 1 (21,000),
// 3 (21,000) and 5 (84,000). Seat 3's 21,000 needs chips broken: a 25,000 and a 5,000.
const PLO8 = "/games/plo8/payout/?seed=pay872&players=6";

test("payout drill (PLO8): cut the pot into stacks, even them up, then push each to a winner; a short colour is broken by hand", async ({ page }) => {
  await page.clock.install();
  await page.goto(PLO8);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("팟 126,000을 나눠 주세요")).toBeVisible();
  await expect(page.getByText("25,000×4 · 5,000×5 · 1,000×1")).toBeVisible();
  const push = page.getByRole("button", { name: "분배 확인" });
  // No stack until the dealer says into how many to cut the pot.
  await expect(page.locator("[data-stack]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "남은 팟 전부 쌓기" })).toBeDisabled();
  await split(page, 3);
  await expect(page.locator("[data-stack]")).toHaveCount(3);

  await chips(page, ["5,000", "5,000", "5,000", "5,000", "1,000"]);
  await expect(stackTray(page, 1)).toHaveAccessibleName("스택 1 21,000");
  await stackTray(page, 2).click();
  await chips(page, ["5,000"]);
  await expect(page.getByRole("button", { name: "5,000 칩 쌓기", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "1,000 칩 쌓기", exact: true })).toBeDisabled();
  // Change is made by hand: a 25,000 into five 5,000s, a 5,000 into five 1,000s.
  await page.getByRole("button", { name: "칩 교환", exact: true }).click();
  await expect(page.getByRole("button", { name: "1,000 칩 교환", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "25,000 칩 교환", exact: true }).click();
  await page.getByRole("button", { name: "5,000 칩 교환", exact: true }).click();
  await page.getByRole("button", { name: "칩 교환", exact: true }).click();
  await chips(page, ["5,000", "5,000", "5,000", "1,000", "1,000"]);
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(stackTray(page, 2)).toHaveAccessibleName("스택 2 21,000");
  await stackTray(page, 3).click();
  await page.getByRole("button", { name: "남은 팟 전부 쌓기" }).click();
  await expect(stackTray(page, 3)).toHaveAccessibleName("스택 3 84,000");
  // Nothing goes to a winner until a stack is pushed.
  await expect(page.getByRole("button", { name: "1번 0" })).toBeVisible();
  await expect(push).toBeDisabled();

  await stackTray(page, 1).click();
  await pick(page, 1);
  await expect(page.getByRole("button", { name: "1번 21,000" })).toBeVisible();
  await expect(stackTray(page, 1)).toHaveAccessibleName("스택 1 0");
  // The next stack still to push is picked.
  await expect(stackTray(page, 2)).toHaveAttribute("aria-pressed", "true");
  await pick(page, 3);
  await pick(page, 5);
  await expect(page.getByRole("button", { name: "5번 84,000" })).toBeVisible();
  await holdClock(page);
  await push.click();
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();

  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("팟 126,000 = 25,000×4 · 5,000×5 · 1,000×1");
});

// Seed "cut695", double board PLO8, 6 players: pot 4,400 = 1,000×3 · 500×2 · 100×4. Board 1: HI 1,100 to 3, LO 1,100 to 2.
// Board 2: HI 1,100 between 1 (600, the odd chip) and 2 (500), LO 1,100 to 3.
test("payout drill (double board PLO8): boards, then halves, then the tie, each stack cut again and pushed", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo8db/payout/?seed=cut695&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("팟 4,400을 나눠 주세요")).toBeVisible();
  const rest = page.getByRole("button", { name: "남은 팟 전부 쌓기" });
  const undo = page.getByRole("button", { name: "되돌리기" });
  const stacks = async (...amounts: string[]) => {
    await expect(page.locator("[data-stack]")).toHaveCount(amounts.length);
    for (const [i, amount] of amounts.entries()) await expect(stackTray(page, i + 1)).toHaveAccessibleName(`스택 ${i + 1} ${amount}`);
  };
  /** Puts chips on the stack picked and the rest on the next one. */
  const halve = async (taps: string[], next: number) => {
    await chips(page, taps);
    await stackTray(page, next).click();
    await rest.click();
  };

  // The pot: half to each board.
  await split(page, 2);
  await halve(["1,000", "1,000", "100", "100"], 2);
  await stacks("2,200", "2,200");
  // Board 1 again: its chips go back to the middle, two new stacks take its place, board 2 waits.
  await stackTray(page, 1).click();
  await split(page, 2, "스택 1");
  await stacks("0", "0", "2,200");
  await expect(page.locator("[data-pot]")).toContainText("남은 팟 2,200");
  // Undone and done again; the number changed on the way changes this cut only.
  await undo.click();
  await stacks("2,200", "2,200");
  await split(page, 3, "스택 1");
  await stacks("0", "0", "0", "2,200");
  await split(page, 2);
  await stacks("0", "0", "2,200");
  await halve(["1,000", "100"], 2);
  await stacks("1,100", "1,100", "2,200");
  await stackTray(page, 1).click();
  // The seats at the table take a stack too; the ones that won nothing do not.
  const seat = (n: number) => page.locator("[data-seat]").nth(n - 1);
  await expect(seat(5)).toBeDisabled();
  await seat(3).click();
  await expect(page.getByRole("button", { name: "3번 1,100" })).toBeVisible();
  await pick(page, 2);
  // Board 2: the stacks pushed have left the row.
  await expect(stackTray(page, 3)).toHaveAttribute("aria-pressed", "true");
  await split(page, 2, "스택 3");
  await stacks("0", "0");
  await halve(["500", "500", "100"], 2);
  await stacks("1,100", "1,100");
  await pick(page, 3);
  // The high is tied: cut once more, the odd chip to seat 1.
  await split(page, 2, "스택 1");
  await halve(["500", "100"], 2);
  await stacks("600", "500");
  await stackTray(page, 1).click();
  await pick(page, 1);
  await pick(page, 2);
  await expect(page.getByRole("button", { name: "2번 1,600" })).toBeVisible();
  await expect(page.getByRole("button", { name: "3번 2,200" })).toBeVisible();
  await holdClock(page);
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();

  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const tree = page.getByRole("dialog").getByRole("region", { name: "나누는 순서" });
  await expect(tree).toContainText(/팟4,400.*보드 1.*2,200.*하이.*1,100.*→ 3번.*보드 2.*2,200.*→ 1번600.*→ 2번500/);
});

test("payout drill: a push or an undo in the middle of a cut does not pick the stack that waits", async ({ page }) => {
  await page.goto("/games/plo8db/payout/?seed=cut695&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const rest = page.getByRole("button", { name: "남은 팟 전부 쌓기" });
  await split(page, 2);
  await chips(page, ["1,000", "1,000", "100", "100"]);
  await stackTray(page, 2).click();
  await rest.click();
  await stackTray(page, 1).click();
  await split(page, 2, "스택 1");
  await chips(page, ["1,000", "100"]);
  // Pushed with 1,100 still in the middle: the rest goes on this cut's stacks, not on board 2's.
  await pick(page, 3);
  await rest.click();
  await expect(stackTray(page, 1)).toHaveAccessibleName("스택 1 1,100");
  await expect(stackTray(page, 3)).toHaveAccessibleName("스택 3 2,200");
  // The waiting stack picked, then the last step undone.
  await stackTray(page, 3).click();
  await page.getByRole("button", { name: "되돌리기" }).click();
  await rest.click();
  await expect(stackTray(page, 2)).toHaveAccessibleName("스택 2 1,100");
  await expect(stackTray(page, 3)).toHaveAccessibleName("스택 3 2,200");
});

test("payout drill (PLO8): typed amounts", async ({ page }) => {
  await page.clock.install();
  await page.goto(PLO8);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await split(page, 2);
  await chips(page, ["25,000"]);
  // Typing starts from the pot: the stacks go back.
  await page.getByRole("tab", { name: "숫자 입력" }).click();
  for (const [seat, amount] of [[1, "21000"], [3, "21000"], [5, "84000"]] as const) {
    await pick(page, seat);
    await page.keyboard.type(amount);
  }
  await holdClock(page);
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();
});

test("payout drill (Stud8): highest-card note, 'stack the rest', a wrong pile is marked with the right amount", async ({ page }) => {
  await page.clock.install();
  // Pot 3,100 = 500×6 · 100: 1,500 to seat 4, 1,600 to seat 5.
  await page.goto("/games/stud8/payout/?seed=pay36&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("카드: 이긴 5장 중 최고 카드")).toBeVisible();
  await split(page, 2);
  await chips(page, ["500", "500", "500", "100"]);
  await stackTray(page, 2).click();
  await page.getByRole("button", { name: "남은 팟 전부 쌓기" }).click();
  await expect(stackTray(page, 2)).toHaveAccessibleName("스택 2 1,500");
  await stackTray(page, 1).click();
  await pick(page, 4);
  await pick(page, 5);
  await page.getByRole("button", { name: "분배 확인" }).click();
  await expect(page.getByText("오답", { exact: true })).toBeVisible();
  await expect(page.locator("[data-verdict]")).toContainText("4번 1,500 · 5번 1,600");
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("이긴 5장 중 최고 카드가 높은 승자부터");
});

test("payout drill on a touch screen: a long press stacks every chip held, a chip dropped on a winner is stacked, a tap on the winner pushes the stack", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, storageState: "e2e/unlocked.json", serviceWorkers: "block", locale: "ko-KR", baseURL: "http://127.0.0.1:4173" });
  const page = await context.newPage();
  await page.goto(PLO8);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("group", { name: "팟 나누기" }).getByRole("button", { name: "1", exact: true })).toHaveCount(0);
  await split(page, 2);
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const tray = (seat: number) => page.getByRole("button", { name: new RegExp(`^${seat}번 [\\d,]+$`) });
  const centre = async (l: Locator) => {
    const b = (await l.boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  };
  const amount = async (seat: number) => Number((await tray(seat).getAttribute("aria-label"))!.replace(/^\d번 |,/g, ""));
  const stacked = async () => Number((await stackTray(page).getAttribute("aria-label"))!.replace(/^스택 1 |,/g, ""));
  const five = page.getByRole("button", { name: "5,000 칩 쌓기", exact: true });

  // A short tap stacks exactly one.
  await five.tap();
  await expect(stackTray(page)).toHaveAccessibleName("스택 1 5,000");

  await touch("touchStart", ...(await centre(five)));
  // Past the browser's own long-press time.
  await expect(page.locator("[data-hand]")).toContainText(/×[2-4]/);
  await touch("touchEnd");
  await expect.poll(stacked).toBeGreaterThanOrEqual(15_000);
  const held = await stacked();

  // Dragged onto a winner, a pot chip still lands on the stack.
  const [x, y] = await centre(page.getByRole("button", { name: "25,000 칩 쌓기", exact: true }));
  const [tx, ty] = await centre(tray(5));
  await touch("touchStart", x, y);
  for (let k = 1; k <= 5; k++) await touch("touchMove", x + ((tx - x) * k) / 5, y + ((ty - y) * k) / 5);
  await touch("touchEnd");
  await expect.poll(stacked).toBe(held + 25_000);
  await expect(tray(5)).toHaveAccessibleName("5번 0");

  await tray(1).tap();
  await expect.poll(() => amount(1)).toBe(held + 25_000);
  await expect(stackTray(page)).toHaveAccessibleName("스택 1 0");

  // Any stack takes chips dragged from the pot, picked or not, and is picked by it.
  await split(page, 3);
  for (const n of [3, 2]) {
    const [px, py] = await centre(page.getByRole("button", { name: "25,000 칩 쌓기", exact: true }));
    const [sx, sy] = await centre(stackTray(page, n));
    await touch("touchStart", px, py);
    for (let k = 1; k <= 5; k++) await touch("touchMove", px + ((sx - px) * k) / 5, py + ((sy - py) * k) / 5);
    await touch("touchEnd");
    await expect(stackTray(page, n)).toHaveAccessibleName(`스택 ${n} 25,000`);
    await expect(stackTray(page, n)).toHaveAttribute("aria-pressed", "true");
  }
  await context.close();
});

test("payout drill: chips are dragged between stacks, a stack's chip dropped on a winner pushes the whole stack, chips are dragged back off a pile", async ({ page }) => {
  await page.goto(PLO8);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await split(page, 2);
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
  await drag(stack("25,000"), stackTray(page));
  await expect(stackTray(page)).toHaveAccessibleName("스택 1 25,000");

  // Held: the hand fills up, and letting go without moving puts all of it on the stack.
  await page.mouse.move(...(await centre(stack("5,000"))));
  await page.mouse.down();
  await expect(page.locator("[data-hand]")).toContainText(/×\d/);
  await page.mouse.up();
  await expect(stackTray(page)).not.toHaveAccessibleName("스택 1 25,000");
  // Stacks are evened up by moving chips between them.
  await drag(stackTray(page).locator('[data-chip="5000"]').first(), stackTray(page, 2));
  await expect(stackTray(page, 2)).toHaveAccessibleName("스택 2 5,000");
  // A stack's chip dropped on a winner takes the whole stack there.
  await drag(stackTray(page).locator('[data-chip="5000"]').first(), tray(5));
  await expect(stackTray(page)).toHaveAccessibleName("스택 1 0");
  const held = Number((await tray(5).getAttribute("aria-label"))!.replace(/^5번 |,/g, "")) - 25_000;
  expect(held).toBeGreaterThanOrEqual(5_000);
  expect(held % 5_000).toBe(0);
  // What lies there is what was put there: one 25,000 and the 5,000s, not coloured up.
  await expect(tray(5).locator("[data-chip]").first()).toHaveAttribute("data-chip", "25000");
  await expect(tray(5).locator("[data-chip]").last()).toHaveAttribute("data-chip", "5000");

  // Back to the pot, then to another winner; dropping on nothing changes nothing.
  await drag(tray(5).locator('[data-chip="25000"]').first(), page.locator("[data-pot]"));
  await expect(tray(5)).toHaveAccessibleName(`5번 ${held.toLocaleString("en-US")}`);
  await drag(tray(5).locator('[data-chip="5000"]').first(), tray(3));
  await expect(tray(3)).toHaveAccessibleName("3번 5,000");
  await drag(stack("25,000"), page.locator("[data-task]"));
  await expect(tray(3)).toHaveAccessibleName("3번 5,000");
  await expect(stackTray(page)).toHaveAccessibleName("스택 1 0");
});

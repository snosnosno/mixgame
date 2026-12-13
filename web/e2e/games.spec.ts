import { expect, test, type Page } from "@playwright/test";
import { confirmPick, endGame, playerTile, holdClock } from "./helpers";


const boardOf = (page: Page) => page.getByRole("region", { name: "커뮤니티 카드" }).getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

test("showdown drill: answer, time runs out, review and explanation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/showdown/?seed=e2e&players=3");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("승자는? (스플릿이면 모두)", { exact: true })).toBeVisible();
  // Seat 1 wins this deal: a miss keeps its verdict up, a right answer moves on after 0.9 s.
  await playerTile(page, 2).click();
  await confirmPick(page);
  await expect(page.locator("[data-verdict]")).toBeVisible();
  await endGame(page);
  await expect(page.getByText("시간 종료")).toBeVisible();
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await expect(page.getByText(/시드 e2e · 문제 1/)).toBeVisible();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("하이 ·");
});

test("showdown drill: the same seed deals the same board", async ({ page }) => {
  await page.goto("/games/plo8/showdown/?seed=same&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const first = await boardOf(page);
  expect(first).toHaveLength(5);
  await page.goto("/games/plo8/showdown/?seed=same&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  expect(await boardOf(page)).toEqual(first);
});

test("PLO8 showdown: high first, then low or 'no low'", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo8/showdown/?seed=lo&players=2");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText(/하이 승자는\?/)).toBeVisible();
  // Picking alone judges nothing; confirming the high moves on to the low.
  await playerTile(page, 1).click();
  await expect(page.getByText(/하이 승자는\?/)).toBeVisible();
  await confirmPick(page);
  await expect(page.getByRole("button", { name: "로우 없음", exact: true })).toBeVisible();
});

test("POT! drill: the betting plays out one action a second, someone calls POT!, then the keypad", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/potLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("BTN", { exact: true })).toBeVisible();
  // While the betting plays out there is no keypad and no POT! yet.
  await expect(page.getByRole("button", { name: "제출" })).toHaveCount(0);
  await expect(table.getByText("POT!")).toHaveCount(0);
  await page.clock.runFor(1100);
  await expect(table.getByText(/레이즈|폴드|콜|체크|벳/).first()).toBeVisible();
  await page.getByRole("button", { name: "건너뛰기" }).click();
  await expect(table.getByText("POT!").first()).toBeVisible();
  await expect(page.getByText(/POT! 총액은\?/)).toBeVisible();
  await page.keyboard.type("700");
  await expect(page.getByRole("status", { name: "POT! 총액" })).toHaveText("700");
  await page.getByRole("button", { name: "제출" }).click();
  await expect(page.locator("[data-verdict]").getByText(/정답!|오답/)).toBeVisible();
});

test("POT! drill: blinds picked on the start screen hold for the game and stay in the link", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/potLimit/?seed=blinds&players=6");
  const blinds = page.getByRole("combobox", { name: "블라인드" });
  await expect(blinds).toHaveValue("");
  await blinds.selectOption({ label: "2,500 / 5,000" });
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page).toHaveURL(/bb=5000/);
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("2,500/5,000")).toBeVisible();
  // A shared link opens with the same blinds picked.
  await page.goto("/games/plo/potLimit/?seed=blinds&players=6&bb=1000");
  await expect(page.getByRole("combobox", { name: "블라인드" })).toHaveValue("1000");
});

test("POT! drill: with reduced motion the betting still plays out before the question", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/games/plo/potLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("button", { name: "건너뛰기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "제출" })).toHaveCount(0);
});

test("POT! drill: each seat lists its actions in order, the blinds first", async ({ page }) => {
  // Find a preflop round where some seat acted twice.
  for (let i = 0; i < 20; i++) {
    await page.goto(`/games/plo/potLimit/?seed=hist${i}&players=4`);
    await page.getByRole("button", { name: "시작", exact: true }).click();
    const skip = page.getByRole("button", { name: "건너뛰기" });
    if (await skip.isVisible()) await skip.click();
    const table = page.getByRole("region", { name: "액션", exact: true });
    if ((await table.getByText("프리플랍").count()) === 0) continue;
    await expect(table.getByText(/^블라인드 /)).toHaveCount(2);
    return;
  }
  throw new Error("no preflop round found");
});

test("POT! review: the explanation counts the pot out", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/potLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await page.getByRole("button", { name: "건너뛰기" }).click();
  await page.keyboard.type("700");
  await page.getByRole("button", { name: "제출" }).click();
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("POT! = 현재 베팅");
});

test("old pot-limit and calculator pages forward to their new homes", async ({ page }) => {
  await page.goto("/pot-limit/");
  await page.getByRole("link", { name: "바로 가기" }).click();
  await expect(page).toHaveURL(/\/games\/plo\/potLimit\//);
  await page.goto("/calculator/");
  await page.getByRole("link", { name: "바로 가기" }).click();
  await expect(page).toHaveURL(/\/tools\/pot-calculator\//);
});

test("calculator: a re-raise leaves your own chips out once", async ({ page }) => {
  await page.goto("/tools/pot-calculator/");
  // 100/200, UTG raises to 700, then 2,400; UTG re-pots: 7,500 (not 8,200).
  for (const bet of ["700", "2400"]) {
    await page.locator("#bet").fill(bet);
    await page.getByRole("button", { name: /추가/ }).click();
  }
  await page.locator("#sb").fill("100");
  await page.locator("#bb").fill("200");
  await page.locator("#own").fill("700");
  await page.getByRole("button", { name: /계산/ }).click();
  await expect(page.getByRole("status")).toContainText("7,500");
});

test("calculator: postflop pot 5,000 facing 2,500 → pot raise to 12,500", async ({ page }) => {
  await page.goto("/tools/pot-calculator/");
  await page.getByRole("tab", { name: /플랍 이후|포스트플랍|Postflop/i }).click();
  await page.locator("#pot").fill("5000");
  await page.locator("#bet").fill("2500");
  await page.getByRole("button", { name: /추가/ }).click();
  await page.getByRole("button", { name: /계산/ }).click();
  await expect(page.getByText("12,500").first()).toBeVisible();
});

test("PLO8 review: each half marked on its own, payout with quartering in the explanation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo8/showdown/?seed=q19&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  // High split between 1번 and 3번 (right); low to 1번 (wrong: 3번 alone).
  await playerTile(page, 1).click();
  await playerTile(page, 3).click();
  await confirmPick(page);
  await playerTile(page, 1).click();
  await confirmPick(page);
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await expect(page.getByText("이 반쪽을 맞게 고름").first()).toBeAttached();
  await page.getByRole("button", { name: "해설" }).click();
  const payout = page.getByRole("dialog").getByRole("region", { name: "분배" });
  await expect(payout).toContainText("쿼터");
  await expect(payout).toContainText("3/4");
  await expect(payout).toContainText("750");
});

test("razz showdown: seven cards a hand, no board, low only", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/razz/showdown/?seed=s1&players=7");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("다운 2장 · 업 4장 · 7구 다운")).toBeVisible();
  await expect(page.getByRole("region", { name: "커뮤니티 카드" })).toHaveCount(0);
  await expect(playerTile(page, 7).getByRole("img")).toHaveCount(7);
  await expect(page.getByText("승자는? (스플릿이면 모두)", { exact: true })).toBeVisible();
  await playerTile(page, 4).click();
  await holdClock(page);
  await confirmPick(page);
  await expect(page.locator("[data-verdict]")).toContainText("LOW");
});

test("bring-in drill: pick the seat, the review explains the rule and the hands showing", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/stud/bringIn/?seed=b1&players=7");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("4구", { exact: true })).toBeVisible();
  await expect(page.getByText("첫 액션은?")).toBeVisible();
  // Player 5 folded earlier: its seat cannot be picked.
  await expect(playerTile(page, 5)).toBeDisabled();
  await playerTile(page, 1).click();
  await expect(page.locator("[data-verdict]")).toContainText(/정답: \d번/);
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("region", { name: "업카드" })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("♣ < ♦ < ♥ < ♠");
});

test("limit drill: the round replays, the total is entered, the review counts the bets", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/27td/fixedLimit/?seed=f24&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  // A later round at 1,000/2,000, nobody has bet: the SB opens for one big bet.
  await expect(page.getByText("SB 벳 총액은?")).toBeVisible();
  await holdClock(page);
  await page.keyboard.type("2000");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-verdict]")).toContainText("정답!");
  await page.clock.runFor(1500);
  await page.getByRole("button", { name: "캡 (콜만)" }).click();
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("region", { name: "벳 세기" })).toBeVisible();
});

test("card shortage quiz: eight-handed stud, 3 cards in the stub → one community card", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/stud/cardShortage/?seed=c1&players=8");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "이번 핸드" });
  await expect(table).toContainText("스텁");
  await expect(table).toContainText("머크");
  await expect(table).toContainText("6구");
  await holdClock(page);
  await page.getByRole("button", { name: /커뮤니티 카드 1장/ }).click();
  await expect(page.locator("[data-verdict]")).toContainText("정답!");
  await expect(page.locator("[data-verdict]")).toContainText("스텁 3장");
  // The table moves on to 7th street with the community card in the middle.
  await expect(table).toContainText("7구");
  await expect(table).toContainText("커뮤니티");
});

test("card shortage: the muck never goes back in", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/stud/cardShortage/?seed=c1&players=8");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await page.getByRole("button", { name: /머크 섞어서 딜/ }).click();
  await expect(page.locator("[data-verdict]")).toContainText("죽은 카드");
});

test("a miss stops the clock until 'next question', with the explanation one tap away; results list each question", async ({ page }) => {
  await page.clock.install();
  // PLO8 seed q19: the high is split between 1번 and 3번, so 1번 alone is a miss.
  await page.goto("/games/plo8/showdown/?seed=q19&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await playerTile(page, 1).click();
  await confirmPick(page);
  await playerTile(page, 3).click();
  await confirmPick(page);
  const next = page.getByRole("button", { name: /다음 문제/ });
  await expect(next).toBeVisible();
  await page.clock.runFor(5_000);
  await expect(page.getByText("60", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "해설", exact: true }).click();
  // One tap opens the explanation sheet itself.
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("이 반쪽을 맞게 고름").first()).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await endGame(page);
  await expect(page.getByText("시간 종료")).toBeVisible();
  // The first question is the miss: its chip opens the review there.
  await page.getByRole("button", { name: /^문제 1:/ }).click();
  await expect(page.getByText(/문제 1 \//)).toBeVisible();
});

test("drills start inside their player range (card shortage needs 7–8 players)", async ({ page }) => {
  await page.goto("/games/stud/cardShortage/");
  const picked = page.getByRole("button", { pressed: true }).filter({ hasText: /^\d$/ });
  await expect(picked).toHaveText(/^[78]$/);
});

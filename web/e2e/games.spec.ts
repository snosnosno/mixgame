import { expect, test, type Page } from "@playwright/test";
import { confirmPick, endGame, playerTile } from "./helpers";


const boardOf = (page: Page) => page.getByRole("region", { name: "커뮤니티 카드" }).getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

test("showdown drill: answer, time runs out, review and explanation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/showdown/?seed=e2e&players=3");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("승자는? (스플릿이면 모두)", { exact: true })).toBeVisible();
  await playerTile(page, 1).click();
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

test("POT! drill: one hand from preflop to the flop, the clock only runs on the keypad", async ({ page }) => {
  await page.goto("/games/plo/potLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("BTN", { exact: true })).toBeVisible();
  await expect(page.getByText("프리플랍 · 1/2")).toBeVisible();
  // While the betting replays there is no keypad, only the actions as they happen.
  await expect(page.getByRole("button", { name: "제출" })).toHaveCount(0);
  await page.getByRole("button", { name: "건너뛰기" }).click();
  await expect(table.getByText("POT!")).toBeVisible();
  await expect(page.getByRole("list", { name: "액션 순서" })).toBeVisible();
  await expect(page.getByText(/POT! 총액은\?/)).toBeVisible();
  await page.keyboard.type("700");
  await expect(page.getByRole("status", { name: "POT! 총액" })).toHaveText("700");
  await page.getByRole("button", { name: "제출" }).click();
  // Between the streets the round closes and the clock waits for the tap.
  await expect(page.locator("[data-verdict]").getByText(/프리플랍 · (정답!|오답)/)).toBeVisible();
  const timer = page.getByRole("timer");
  const before = await timer.getAttribute("aria-label");
  // Long enough for the rest of the round to replay and then some: the clock still has not moved.
  // Real time (a fake clock fires the replay before React can restart the countdown): long enough
  // for the rest of the round to replay and then some, and the clock still has not moved.
  await page.waitForTimeout(6_000);
  await expect(timer).toHaveAttribute("aria-label", before!);
  await page.getByRole("button", { name: /플랍으로/ }).click();
  await expect(page.getByText("플랍 · 2/2")).toBeVisible();
  await expect(page.getByRole("group", { name: "커뮤니티 카드" }).getByRole("img")).toHaveCount(3);
  const skip = page.getByRole("button", { name: "건너뛰기" });
  const submit = page.getByRole("button", { name: "제출" });
  await expect(skip.or(submit)).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await expect(submit).toBeVisible();
  await page.keyboard.type("700");
  await submit.click();
  await expect(page.locator("[data-verdict]")).toHaveCount(2);
});

test("POT! review: both streets are counted out in the explanation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/plo/potLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  for (const street of ["프리플랍", "플랍"]) {
    if (street === "플랍") await page.getByRole("button", { name: /플랍으로/ }).click();
    await page.getByRole("button", { name: "건너뛰기" }).click();
    await page.keyboard.type("700");
    await page.getByRole("button", { name: "제출" }).click();
  }
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("region", { name: "프리플랍" })).toContainText("POT! = 현재 베팅");
  await expect(sheet.getByRole("region", { name: "플랍", exact: true })).toContainText("이전 스트리트 팟");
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
  await page.goto("/games/lhe/fixedLimit/?seed=f2&players=7");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  // River at 1,000/2,000, nobody has bet: the SB opens for one big bet.
  await expect(page.getByText("SB 벳 총액은?")).toBeVisible();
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

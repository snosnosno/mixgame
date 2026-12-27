import { expect, test } from "@playwright/test";
import { confirmPick, endGame, playerTile, holdClock } from "./helpers";

// Phase 6 (draw pack): draw table showdown (2-7, badugi), limit sizes on a draw game.


test("2-7 triple draw showdown: draw table, no board, explanation of the low", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/27td/showdown/?seed=draw&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByText("드로우 3회 · 교체 장수")).toBeVisible();
  await expect(page.getByRole("region", { name: "커뮤니티 카드" })).toHaveCount(0);
  // Five cards and three draw counts per seat.
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(5);
  await expect(playerTile(page, 1)).toContainText(/드로우 1: (\d장|팻)/);
  await expect(playerTile(page, 1)).toContainText(/드로우 3: (\d장|팻)/);
  await playerTile(page, 1).click();
  await confirmPick(page);
  await expect(page.locator("[data-verdict]")).toBeVisible();
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("로우: 2-7 (A 하이, 스트레이트·플러시는 불리)");
  await expect(sheet).toContainText("분배");
});

test("badugi showdown: four cards a seat, n-card badugi names", async ({ page }) => {
  await page.goto("/games/badugi/showdown/?seed=draw&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(4);
  await playerTile(page, 1).click();
  await confirmPick(page);
  await expect(page.getByText(/장 바두기/).first()).toBeVisible();
});

test("low compare (PLO8): 'neither qualifies' is an answer", async ({ page }) => {
  await page.goto("/games/plo8/lowCompare/?seed=e2e");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await page.getByRole("button", { name: "로우 없음", exact: true }).click();
  await expect(page.getByRole("button", { name: /로우 없음\s*[✓✗]/ })).toBeVisible();
});

test("low compare on the A-5 games only (2-7 and badugi showdowns already compare lows); 2-7 single draw keeps its NL drill", async ({ page }) => {
  for (const v of ["razz", "stud8", "bigo"]) {
    await page.goto(`/games/${v}/`);
    await expect(page.getByRole("link", { name: /로우 비교/ })).toBeVisible();
  }
  for (const v of ["27td", "badugi"]) {
    await page.goto(`/games/${v}/`);
    await expect(page.getByRole("link", { name: /로우 비교/ })).toHaveCount(0);
  }
  // Its raise drill is hold'em's: the game page leads there.
  await page.goto("/games/27sd/");
  const raises = page.getByRole("link", { name: /NLH 연습과 같은 문제/ });
  await expect(raises).toBeVisible();
  await raises.click();
  await expect(page).toHaveURL(/\/games\/nlhe\/noLimit\/$/);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("region", { name: "액션", exact: true })).toBeVisible();
});

test("limit bet sizes on 2-7 triple draw: the table names the draw", async ({ page }) => {
  await page.goto("/games/27td/fixedLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.getByRole("region", { name: "액션", exact: true })).toBeVisible();
  await expect(page.getByText(/드로우 전|(1st|2nd|3rd) 드로우/).first()).toBeVisible();
});

test("draw tables show the round: 3rd draw with three burn cards", async ({ page }) => {
  await page.goto("/games/27td/fixedLimit/?seed=d1&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "액션", exact: true });
  await expect(table.getByText("3rd 드로우")).toBeVisible();
  await expect(table.getByRole("img", { name: "번 카드 3장" })).toBeVisible();
});

test("badacey showdown: the A-5 half, then the badugi half; the odd chip goes to the A-5 half", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/badacey/showdown/?seed=e2e&players=4");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(5);
  await expect(page.getByText("A-5 승자는? (스플릿이면 모두)")).toBeVisible();
  // No qualifier in A-5: no "no low" button.
  await expect(page.getByRole("button", { name: "로우 없음" })).toHaveCount(0);
  // Seed e2e, question 1: A-5 → seat 3 (6-5-4-2-A); badugi → seats 2 and 3 tie with 5-4-2-A.
  await playerTile(page, 3).click();
  await confirmPick(page);
  await expect(page.getByText("바두기 승자는? (스플릿이면 모두)")).toBeVisible();
  await playerTile(page, 2).click();
  await playerTile(page, 3).click();
  await holdClock(page);
  await confirmPick(page);
  const verdict = page.locator("[data-verdict]");
  await expect(verdict).toContainText("A-5 ✓");
  await expect(verdict).toContainText("BADUGI ✓");
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("4장 바두기");
  await expect(sheet).toContainText("홀수 칩은 A-5 쪽이 받습니다.");
});

test("badeucey game page: grouped with badugi, 2-7 / BADUGI halves, no low compare", async ({ page }) => {
  await page.goto("/games/badeucey/");
  await expect(page.getByText("2-7 / BADUGI").first()).toBeVisible();
  await expect(page.getByText("2-7 반 + 바두기 반 · 홀수 칩은 2-7 쪽")).toBeVisible();
  await expect(page.getByRole("link", { name: /팟 분배/ })).toBeVisible();
  await expect(page.locator('a[href*="lowCompare"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Badacey|바데시/ }).first()).toBeVisible();
});

test("draw card shortage: stub and burns are not enough, so the muck goes in", async ({ page }) => {
  await page.clock.install();
  // Seed d1: 2nd draw, stub 9 + burn 1, 11 cards asked for (2 + 1 + 3 + 3 + 2), muck 17.
  await page.goto("/games/27td/drawShortage/?seed=d1&players=6");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.getByRole("region", { name: "이번 핸드" });
  await expect(table).toContainText("2nd 드로우");
  await expect(table).toContainText("17장");
  await holdClock(page);
  await page.getByRole("button", { name: "스텁 + 번 + 먹 섞어서 딜" }).click();
  const verdict = page.locator("[data-verdict]");
  await expect(verdict).toContainText("정답!");
  await expect(verdict).toContainText("스텁 9장 · 교체 11장");
  await expect(verdict).toContainText("스텁 15장 남음");
  await endGame(page);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("스텁 + 번 + 먹: 9 + 1 + 17 = 27장");
});

test("drills start inside their player range (the draw card shortage needs 5–6 players)", async ({ page }) => {
  await page.goto("/games/27td/drawShortage/");
  const picked = page.getByRole("button", { pressed: true }).filter({ hasText: /^\d$/ });
  await expect(picked).toHaveText(/^[56]$/);
});

test("fixed limit: no seat hides behind the keypad on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  for (const url of ["/games/27td/fixedLimit/?seed=ov0&players=6", "/games/stud/fixedLimit/?seed=ov0&players=6"]) {
    await page.goto(url);
    await page.getByRole("button", { name: "시작", exact: true }).click();
    const skip = page.getByRole("button", { name: "건너뛰기" });
    if (await skip.isVisible()) await skip.click();
    const cap = page.getByRole("button", { name: /^캡/ });
    await expect(cap).toBeVisible();
    const padTop = await cap.evaluate((e) => e.closest(".sticky")!.getBoundingClientRect().top);
    const seats = await page.locator("[data-seat]").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().bottom));
    expect(Math.max(...seats), url).toBeLessThanOrEqual(padTop + 1);
  }
});

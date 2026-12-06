import { expect, test, type Page } from "@playwright/test";

// Phase 6 (draw pack): draw table showdown (2-7, badugi), low-compare speed drill, limit sizes on a draw game.

const playerTile = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${n}\\s*Player ${n}`) });

test("2-7 triple draw showdown: draw table, no board, explanation of the low", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/27td/showdown/?seed=draw&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("드로우 3회 · 회차별 교체 장수")).toBeVisible();
  await expect(page.getByRole("region", { name: "커뮤니티 카드" })).toHaveCount(0);
  // Five cards and three draw counts per seat.
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(5);
  await expect(playerTile(page, 1)).toContainText(/드로우 1: (\d장|스탠드 팻)/);
  await expect(playerTile(page, 1)).toContainText(/드로우 3: (\d장|스탠드 팻)/);
  await playerTile(page, 1).click();
  await expect(page.getByRole("status").or(page.getByText(/함께 나눌 승자/))).toBeVisible();
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("로우: 2-7 (A는 하이, 스트레이트·플러시는 불리)");
  await expect(sheet).toContainText("분배");
});

test("badugi showdown: four cards a seat, n-card badugi names", async ({ page }) => {
  await page.goto("/games/badugi/showdown/?seed=draw&players=4");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(4);
  for (const n of [1, 2, 3, 4]) await playerTile(page, n).click().catch(() => {});
  await expect(page.getByText(/장 바두기/).first()).toBeVisible();
});

test("badacey showdown: the A-5 half, then the badugi half (split), odd chip to the A-5 half", async ({ page }) => {
  await page.clock.install();
  // seed e2e, question 1: A-5 → Player 3 (6-5-4-2-A); badugi → Players 2 and 3 tie with 5-4-2-A.
  await page.goto("/games/badacey/showdown/?seed=e2e&players=4");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(playerTile(page, 1).getByRole("img")).toHaveCount(5);
  await expect(page.getByText("A-5 승자를 고르세요 (스플릿이면 모두)")).toBeVisible();
  // No qualifier in A-5: no "no low" button.
  await expect(page.getByRole("button", { name: "로우 핸드 없음" })).toHaveCount(0);
  await playerTile(page, 3).click();
  await expect(page.getByText("바두기 승자를 고르세요 (스플릿이면 모두)")).toBeVisible();
  await playerTile(page, 2).click();
  await playerTile(page, 3).click();
  const status = page.getByRole("status");
  await expect(status).toContainText("A-5 ✓");
  await expect(status).toContainText("BADUGI ✓");
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("4장 바두기");
  await expect(sheet).toContainText("팟을 반으로 나눌 때 남는 칩은 A-5 쪽에 갑니다.");
});

test("badeucey game page: 2-7 / BADUGI halves, odd chip to the 2-7 half", async ({ page }) => {
  await page.goto("/games/badeucey/");
  await expect(page.getByText("2-7 / BADUGI").first()).toBeVisible();
  await expect(page.getByText("2-7 반 + 바두기 반. 홀수 칩은 2-7 쪽으로 (APT)")).toBeVisible();
  await expect(page.getByRole("link", { name: /팟 분배/ })).toBeVisible();
});

test("low compare (2-7): pick the better low, the review says why", async ({ page }) => {
  await page.clock.install();
  await page.goto("/games/27td/lowCompare/?seed=e2e");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByText("더 좋은 로우는?")).toBeVisible();
  await expect(page.getByRole("button", { name: "동점 (스플릿)" })).toBeVisible();
  // 2-7 has no qualifier: no "neither" button.
  await expect(page.getByRole("button", { name: "둘 다 로우 없음" })).toHaveCount(0);
  await playerTile(page, 1).click();
  await expect(playerTile(page, 1)).toBeDisabled();
  await page.clock.runFor(61_000);
  await page.getByRole("button", { name: /리뷰/ }).click();
  await page.getByRole("button", { name: "해설" }).click();
  await expect(page.getByRole("dialog")).toContainText("승부 근거");
});

test("low compare (O8): 'neither qualifies' is an answer", async ({ page }) => {
  await page.goto("/games/o8/lowCompare/?seed=e2e");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await page.getByRole("button", { name: "둘 다 로우 없음" }).click();
  await expect(page.getByRole("button", { name: /둘 다 로우 없음\s*[✓✗]/ })).toBeVisible();
});

test("low compare is offered on every game with a low; 2-7 single draw keeps its NL drill", async ({ page }) => {
  for (const v of ["razz", "badugi", "stud8", "bigo"]) {
    await page.goto(`/games/${v}/`);
    await expect(page.getByRole("link", { name: /로우 비교/ })).toBeVisible();
  }
  await page.goto("/games/27sd/noLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByRole("region", { name: "베팅 진행" })).toBeVisible();
});

test("limit bet sizes on 2-7 triple draw: the table names the draw", async ({ page }) => {
  await page.goto("/games/27td/fixedLimit/?seed=e2e&players=6");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page.getByRole("region", { name: "베팅 진행" })).toBeVisible();
  await expect(page.getByText(/드로우 전|차 드로우 후/).first()).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { confirmPick, endGame, playerTile } from "./helpers";

// A first visit: no credits saved yet (the other specs start with every pack open).
test.use({ storageState: { cookies: [], origins: [] } });

const seed = (extra: number) => {
  const entries = [
    { reason: "welcome", ref: "1", kind: "free", delta: 30, at: "2026-12-01T00:00:00.000Z" },
    { reason: "admin", ref: "seed", kind: "free", delta: extra, at: "2026-12-01T00:00:00.000Z" },
  ];
  return JSON.stringify({ state: { entries, accountId: null, token: null, trials: {} }, version: 1 });
};

// Credits are off at launch: run these on a build made with NEXT_PUBLIC_CREDITS_ENABLED=1.
const CREDITS = process.env.NEXT_PUBLIC_CREDITS_ENABLED === "1";

test("first visit: welcome credits, every game locked with one free showdown a day, free tools stay open", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /크레딧 상점: 30 크레딧/ })).toBeVisible();
  await expect(page.locator('a[href="/games/plo/"]').getByRole("img", { name: "잠김" })).toBeVisible();
  await expect(page.locator('a[href="/games/nlhe/"]').getByRole("img", { name: "잠김" })).toBeVisible();

  // Hold'em is locked too, with the common practices in its pack.
  await page.goto("/games/nlhe/sidePot/");
  await expect(page.getByRole("heading", { name: "홀덤 종목은 크레딧으로 엽니다" })).toBeVisible();
  // Today's mix and the calculators need no credits.
  for (const path of ["/daily/", "/tools/side-pot-calculator/", "/calculator/", "/board-reading/"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "잠김" })).toHaveCount(0);
  }

  await page.goto("/games/plo/showdown/?seed=e2e&players=3");
  await expect(page.getByRole("heading", { name: "오마하 종목은 크레딧으로 엽니다" })).toBeVisible();
  await expect(page.getByRole("button", { name: "100 크레딧으로 열기" })).toBeDisabled();
  await page.getByRole("button", { name: "무료로 1판 해 보기" }).click();
  await playerTile(page, 1).click();
  await confirmPick(page);
  await endGame(page);
  // The free game paid its reward (practice + first badge).
  await expect(page.getByText(/🪙 \+\d+ 크레딧/)).toBeVisible();
  if (process.env.NEXT_PUBLIC_REWARDED_AD_UNIT) await expect(page.getByRole("button", { name: /광고.*\+2/ })).toBeVisible();
  await page.getByRole("button", { name: /다시 하기/ }).click();
  await expect(page.getByRole("button", { name: "오늘 무료 체험을 썼습니다" })).toBeDisabled();

  // Other drills of a locked game have no free try.
  await page.goto("/games/plo/potLimit/");
  await expect(page.getByRole("heading", { name: "오마하 종목은 크레딧으로 엽니다" })).toBeVisible();
  await expect(page.getByRole("button", { name: /무료로 1판/ })).toHaveCount(0);
});

test("open a pack with credits, a day pass from the store, history and terms", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(100));
  await page.goto("/games/stud/showdown/");
  await page.getByRole("button", { name: "100 크레딧으로 열기" }).click();
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
  // The whole pack is open: Razz too.
  await page.goto("/games/razz/bringIn/");
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();

  await page.goto("/store/");
  await expect(page.getByRole("region", { name: "보유 크레딧" })).toContainText("30");
  await expect(page.getByText("결제는 준비 중입니다", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "오늘만 10 크레딧" }).first().click();
  await expect(page.getByRole("region", { name: "보유 크레딧" })).toContainText("20");
  await expect(page.getByText("오늘 이용 중").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "최근 내역" })).toBeVisible();
  await expect(page.getByText("종목 열기", { exact: false }).first()).toBeVisible();
  await page.getByRole("link", { name: "이용약관 · 환불 규정" }).last().click();
  await expect(page.getByRole("heading", { name: "청약철회 · 환불" })).toBeVisible();
});

test("open every game at once for one pack less", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(500));
  await page.goto("/store/");
  await page.getByRole("listitem").filter({ hasText: "전 종목 한 번에 열기" }).getByRole("button", { name: "500 크레딧으로 열기" }).click();
  await expect(page.getByRole("region", { name: "보유 크레딧" })).toContainText("30");
  await expect(page.getByText("전 종목 한 번에 열기")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator('a[href="/games/plo/"]')).toBeVisible();
  await expect(page.getByRole("img", { name: "잠김" })).toHaveCount(0);
});

test("payment pages: a canceled payment says so and leads back to the store", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.goto("/store/fail/?code=PAY_PROCESS_CANCELED&message=x&orderId=dm_x");
  await expect(page.getByText("결제를 취소했습니다")).toBeVisible();
  await page.getByRole("link", { name: "다시 시도" }).click();
  await expect(page).toHaveURL(/\/store\/$/);
});

test("credits off: every game is open, no balance or store, terms sell nothing", async ({ page }) => {
  test.skip(CREDITS, "credits are on");
  await page.goto("/");
  await expect(page.locator('a[href="/games/plo/"]')).toBeVisible();
  await expect(page.getByRole("img", { name: "잠김" })).toHaveCount(0);
  await expect(page.locator('a[href="/store/"]')).toHaveCount(0);
  await page.goto("/games/plo/potLimit/");
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
  await page.goto("/terms/");
  await expect(page.getByRole("heading", { name: "광고", exact: true })).toBeVisible();
  await expect(page.getByText(/크레딧|환불/)).toHaveCount(0);
  await page.goto("/privacy/");
  await expect(page.getByText(/크레딧|토스페이먼츠|복구 코드/)).toHaveCount(0);
});

test("seller details in the home footer; privacy policy and terms carry them too", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("107-37-40217");
  await expect(footer).toContainText("제2026-인천부평-0255호");
  await footer.getByRole("link", { name: "개인정보 처리방침" }).click();
  await expect(page.getByRole("heading", { name: "개인정보 처리방침", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "4. 처리 위탁과 국외 이전" })).toBeVisible();
  await expect(page.getByRole("region", { name: "사업자 정보" })).toContainText("스노스튜디오");
  await page.goto("/terms/");
  await expect(page.getByRole("region", { name: "사업자 정보" })).toContainText("김승호");
});

test("refund policy on its own page, with the seller details", async ({ page }) => {
  await page.goto("/refund/");
  await expect(page.getByRole("heading", { name: "환불 규정", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "청약철회 · 환불" })).toBeVisible();
  await expect(page.getByText("구매 후 7일 이내에 사용하지 않은 충전 크레딧은 전액 환불합니다.")).toBeVisible();
  await expect(page.getByRole("region", { name: "사업자 정보" })).toContainText("107-37-40217");
});

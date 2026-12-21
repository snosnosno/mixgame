import { expect, test, type Page } from "@playwright/test";
import { endGame } from "./helpers";

// A first visit: no credits saved yet (the other specs start with 630 credits).
test.use({ storageState: { cookies: [], origins: [] } });

/** A saved ledger: the welcome credits, `spent` of them used, and `freeToday` free rounds played today (local date). */
const seed = (spent: number, freeToday: number) => {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const entries = [
    { reason: "welcome", ref: "1", kind: "free", delta: 30, at: "2026-12-01T00:00:00.000Z" },
    { reason: "play", ref: "2026-12-01#seedplay0", kind: "free", delta: -spent, at: "2026-12-01T00:00:00.000Z" },
    ...Array.from({ length: freeToday }, (_, i) => ({ reason: "freePlay", ref: `${today}#seedfree${i}`, kind: "free", delta: 0, at: d.toISOString() })),
  ];
  return JSON.stringify({ state: { entries, accountId: null, token: null }, version: 2 });
};

// Credits are off at launch: run these on a build made with NEXT_PUBLIC_CREDITS_ENABLED=1.
const CREDITS = process.env.NEXT_PUBLIC_CREDITS_ENABLED === "1";
// No-ads is sold only in a build with a banner or rewarded ad unit.
const ADS = !!(process.env.NEXT_PUBLIC_ADFIT_UNIT || process.env.NEXT_PUBLIC_REWARDED_AD_UNIT);

const DRILL = "/games/plo/potLimit/";
const startButton = (page: Page) => page.getByRole("button", { name: "시작", exact: true });

/** Opens the drill's start screen, checks what this round costs, starts it. */
async function startRound(page: Page, cost: string) {
  await page.goto(DRILL);
  await expect(page.getByText(cost, { exact: true })).toBeVisible();
  await startButton(page).click();
  await expect(startButton(page)).toHaveCount(0);
}

test("first visit: three free plays, then one credit a game; free tools stay open", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /크레딧 상점: 30 크레딧/ })).toBeVisible();
  await expect(page.getByText("무료 3판 남음")).toBeVisible();
  // A first-time player is told what the welcome credits are and what stays free.
  await expect(page.getByRole("note", { name: "첫 방문" })).toContainText("30크레딧");

  await startRound(page, "무료 3판 남음");
  await startRound(page, "무료 2판 남음");
  await startRound(page, "무료 1판 남음");
  await startRound(page, "1크레딧 (잔액 30)");
  await page.goto(DRILL);
  await expect(page.getByText("1크레딧 (잔액 29)", { exact: true })).toBeVisible();

  // Today's mix and the calculators need no credits.
  await page.goto("/daily/");
  await page.getByRole("button", { name: /시작/ }).click();
  for (const path of ["/tools/side-pot-calculator/", "/calculator/", "/board-reading/"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "잠김" })).toHaveCount(0);
  }
  await page.goto("/");
  await expect(page.getByRole("link", { name: /크레딧 상점: 29 크레딧/ })).toBeVisible();
  // The free rounds are used: the header stops counting them.
  await expect(page.getByText(/무료 \d판 남음/)).toHaveCount(0);
});

test("out of credits: the lock screen offers an ad and the store", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(30, 3));
  await page.goto(DRILL);
  const lock = page.getByRole("region", { name: "잠김" });
  await expect(lock.getByRole("heading", { name: "오늘 무료 판을 다 썼어요" })).toBeVisible();
  await expect(startButton(page)).toHaveCount(0);
  if (process.env.NEXT_PUBLIC_REWARDED_AD_UNIT) await expect(lock.getByRole("button", { name: /광고 보고 \+2 크레딧/ })).toBeVisible();
  else await expect(lock.getByText("광고")).toHaveCount(0);
  await expect(lock.getByRole("link", { name: "30일 이용권" })).toHaveAttribute("href", "/store/#pass");
  await expect(lock.getByRole("link", { name: /오늘의 믹스는 무료로 하기/ })).toHaveAttribute("href", "/daily/");
  await lock.getByRole("link", { name: "크레딧 사기" }).click();
  await expect(page).toHaveURL(/\/store\/#credits$/);
  await expect(page.locator("#credits")).toBeVisible();
});

test("missed questions are free: a player out of rounds can still review them, at no cost", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  const note = { variant: "nlhe", drill: "sidePot", seed: "shot:1", players: 5, at: "2026-12-01T00:00:00.000Z", misses: 1 };
  await page.addInitScript(
    ([credits, notes]) => {
      if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", credits);
      if (!localStorage.getItem("mixgame-notes")) localStorage.setItem("mixgame-notes", notes);
    },
    [seed(30, 3), JSON.stringify({ state: { notes: [note] }, version: 1 })],
  );
  await page.goto("/notes/");
  await expect(page.getByRole("region", { name: "잠김" })).toHaveCount(0);
  await expect(page.getByText(/크레딧 \(잔액/)).toHaveCount(0);
  await page.getByRole("button", { name: "1문제 다시 풀기" }).click();
  await expect(page.getByText("1 / 1")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /크레딧 상점: 0 크레딧/ })).toBeVisible();
});

test("a locked player is not made to watch the forced ad first: play again goes straight to the lock screen", async ({ page }) => {
  test.skip(!CREDITS || !process.env.NEXT_PUBLIC_REWARDED_AD_UNIT, "needs credits and a rewarded ad unit");
  await page.route("https://securepubads.g.doubleclick.net/**", (r) => r.abort());
  // The last credit, today's free rounds used, and the next finished game makes the forced ad due.
  // Today's badge and rank rewards are used up too (five, delta 0), so the game earns nothing back.
  const saved = JSON.parse(seed(29, 3));
  const now = new Date().toISOString();
  saved.state.entries.push(...[1, 2, 3, 4, 5].map((n) => ({ reason: "rank", ref: String(n), kind: "free", delta: 0, at: now })));
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
    if (localStorage.getItem("mixgame-ad-games") === null) localStorage.setItem("mixgame-ad-games", "2");
  }, JSON.stringify(saved));
  await page.clock.install();
  await page.goto("/games/plo/showdown/");
  await expect(page.getByText("1크레딧 (잔액 1)", { exact: true })).toBeVisible();
  await startButton(page).click();
  await endGame(page);
  await page.getByRole("button", { name: /다시 하기/ }).click();
  await expect(page.getByRole("region", { name: "잠김" }).getByRole("heading", { name: "오늘 무료 판을 다 썼어요" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "광고 보고 계속하기" })).toHaveCount(0);
});

test("store: three packs, no-ads (with ads only) and the 30-day pass; buying needs the server", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(5, 0));
  await page.goto("/store/");
  await expect(page.getByRole("region", { name: "보유 크레딧" })).toContainText("25");
  const products = [
    ["#credits", "100 크레딧", "3,900원"],
    ["#credits", "270 크레딧", "9,900원"],
    ["#credits", "600 크레딧", "19,900원"],
    ...(ADS ? [["#noads", "광고 제거", "4,900원"]] : []),
    ["#pass", "30일 이용권", "6,900원"],
  ];
  for (const [section, name, price] of products) {
    const buy = page.locator(section).getByRole("button", { name: new RegExp(`(?=.*${name})(?=.*${price})`) });
    await expect(buy).toBeVisible();
    await expect(buy).toBeDisabled();
  }
  if (!ADS) await expect(page.locator("#noads")).toHaveCount(0);
  // Without a pass the earn list offers the rewarded ad (when the build has one).
  await expect(page.getByRole("region", { name: "크레딧 모으기" }).getByText(/보상형 광고/)).toHaveCount(process.env.NEXT_PUBLIC_REWARDED_AD_UNIT ? 1 : 0);
  await expect(page.getByText("결제는 준비 중입니다", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "최근 내역" })).toBeVisible();
  await page.getByRole("link", { name: "이용약관 · 환불 규정" }).last().click();
  await expect(page.getByRole("heading", { name: "청약철회 · 환불" })).toBeVisible();
  await expect(page.getByText("을 시작할 때 1크레딧을 씁니다", { exact: false })).toBeVisible();
  await expect(page.getByText("30일 이용권: 결제 후 7일 안이고", { exact: false })).toBeVisible();
});

test("store: bought no-ads shows as owned; a running pass shows its end date and extends", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const entries = [
      { reason: "welcome", ref: "1", kind: "free", delta: 30, at: "2026-12-01T00:00:00.000Z" },
      { reason: "noAds", ref: "dm_e2e_noads", kind: "paid", delta: 0, at },
      { reason: "pass", ref: "dm_e2e_pass", kind: "paid", delta: 0, at },
    ];
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", JSON.stringify({ state: { entries, accountId: null, token: null }, version: 2 }));
  });
  await page.goto("/store/");
  const pass = page.locator("#pass");
  await expect(pass.getByText(/^\d{4}년 \d{1,2}월 \d{1,2}일까지$/)).toBeVisible();
  await expect(pass.getByRole("button", { name: "30일 이용권 30일 더하기" })).toBeVisible();
  // A pass hides the rewarded ad, in the earn list too.
  const earn = page.getByRole("region", { name: "크레딧 모으기" });
  await expect(earn).toBeVisible();
  await expect(earn.getByText(/보상형 광고/)).toHaveCount(0);
  const noAds = page.locator("#noads");
  if (ADS) {
    await expect(noAds.getByText("구매함", { exact: true })).toBeVisible();
    await expect(noAds.getByRole("button")).toHaveCount(0);
  } else await expect(noAds).toHaveCount(0);
});

test("payment pages: a canceled payment says so and leads back to the store", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.goto("/store/fail/?code=PAY_PROCESS_CANCELED&message=x&orderId=dm_x");
  await expect(page.getByText("결제를 취소했습니다")).toBeVisible();
  await page.getByRole("link", { name: "다시 시도" }).click();
  await expect(page).toHaveURL(/\/store\/$/);
});

test("payment pages: a second no-ads payment says ad removal is already bought", async ({ page }) => {
  test.skip(!CREDITS || !ADS, "needs credits and an ad unit (no-ads is sold)");
  await page.addInitScript(() => {
    const entries = [
      { reason: "welcome", ref: "1", kind: "free", delta: 30, at: "2026-12-01T00:00:00.000Z" },
      { reason: "noAds", ref: "dm_e2e_noads", kind: "paid", delta: 0, at: "2026-12-01T00:00:00.000Z" },
    ];
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", JSON.stringify({ state: { entries, accountId: "a", token: "t" }, version: 2 }));
  });
  // The server refuses the second no-ads order before Toss takes any money.
  await page.route("**/v1/payments/confirm", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "already" }) }));
  await page.goto("/store/success/?paymentKey=pk_2&orderId=dm_e2e_noads2&amount=4900");
  await expect(page.getByText("이미 광고 제거를 구매했어요")).toBeVisible();
  await expect(page.getByText("이미 처리됐습니다.")).toHaveCount(0);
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
  await expect(page.getByText(/크레딧 팩: 구매 후 7일 안에 충전 크레딧을 쓰지 않았으면 전액 환불합니다/)).toBeVisible();
  await expect(page.getByRole("region", { name: "사업자 정보" })).toContainText("107-37-40217");
});

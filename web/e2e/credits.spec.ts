import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { FIRST_VISIT } from "./helpers";

// A first visit: no credits saved yet (the other specs start with 630 credits).
test.use({ storageState: FIRST_VISIT });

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
/** Skins are on sale: the credit packs are not. */
const SKINS = CREDITS && process.env.NEXT_PUBLIC_SKINS_ENABLED === "1";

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
  if (process.env.NEXT_PUBLIC_REWARDED_AD_UNIT) await expect(lock.getByRole("button", { name: /광고 보고 3크레딧 받기/ })).toBeVisible();
  else await expect(lock.getByText("광고")).toHaveCount(0);
  await expect(lock.getByRole("link", { name: "30일 이용권" })).toHaveAttribute("href", "/store/#pass");
  await expect(lock.getByRole("link", { name: /오늘의 믹스는 무료로 하기/ })).toHaveAttribute("href", "/daily/");
  const sold = SKINS ? "skins" : "credits";
  await lock.getByRole("link", { name: SKINS ? "스킨 사고 크레딧 받기" : "크레딧 사기" }).click();
  await expect(page).toHaveURL(new RegExp(`/store/#${sold}$`));
  await expect(page.locator(`#${sold}`)).toBeVisible();
});

test("a round left unfinished goes on at no cost, even with no credits left", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(29, 3));
  const plays = () => page.evaluate(() => JSON.parse(localStorage.getItem("mixgame-credits")!).state.entries.filter((e: { reason: string }) => e.reason === "play").length);
  await startRound(page, "1크레딧 (잔액 1)");
  await expect.poll(plays).toBe(2);
  await page.goto(DRILL);
  await expect(page.getByRole("region", { name: "잠김" })).toBeVisible();
  await page.getByRole("button", { name: "이어서 하기" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  expect(await plays()).toBe(2);
});

test("without the clock a round costs two credits, and one credit left still starts a timed one", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(27, 3));
  const clock = page.getByRole("switch", { name: /시간 제한 없이/ });
  await page.goto(DRILL);
  await expect(page.getByText("1크레딧 (잔액 3)", { exact: true })).toBeVisible();
  await clock.click();
  await expect(page.getByText("2크레딧 (잔액 3)", { exact: true })).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("mixgame-seen"));
  await startButton(page).click();
  // Paid as a round without the clock: how it works is shown, but the kind of round is settled.
  await expect(page.getByRole("dialog").getByRole("button", { name: "알겠습니다" })).toBeVisible();
  await expect(clock).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByText("2크레딧 (잔액 1)", { exact: true })).toBeVisible();
  await page.goto(DRILL);
  await expect(startButton(page)).toBeDisabled();
  await expect(page.getByText(/크레딧이 모자랍니다/)).toBeVisible();
  await clock.click();
  await expect(page.getByText("1크레딧 (잔액 1)", { exact: true })).toBeVisible();
  await expect(startButton(page)).toBeEnabled();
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

test("home on a phone: the app name stays on one line beside the credit balance", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.getByText("무료 3판 남음")).toBeVisible();
    const title = await page.getByRole("heading", { level: 1 }).boundingBox();
    const chip = await page.locator('header a[href^="/store/"]').boundingBox();
    expect(title!.height).toBeLessThan(30);
    expect(title!.x + title!.width).toBeLessThanOrEqual(chip!.x);
  }
});

test("store: two packs (none once skins sell) and the 30-day pass; buying needs the server", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(5, 0));
  await page.goto("/store/");
  await expect(page.getByRole("region", { name: "보유 크레딧" })).toContainText("25");
  const products = [
    ...(SKINS ? [] : [["#credits", "100 크레딧", "3,900원"], ["#credits", "270 크레딧", "9,900원"]]),
    ["#pass", "30일 이용권", "6,900원"],
  ];
  for (const [section, name, price] of products) {
    const buy = page.locator(section).getByRole("button", { name: new RegExp(`(?=.*${name})(?=.*${price})`) });
    await expect(buy).toBeVisible();
    await expect(buy).toBeDisabled();
  }
  await expect(page.locator("#credits").getByRole("button")).toHaveCount(SKINS ? 0 : 2);
  await expect(page.locator("#noads")).toHaveCount(0);
  // Without a pass the earn list offers the rewarded ad (when the build has one).
  await expect(page.getByRole("region", { name: "크레딧 모으기" }).getByText(/보상형 광고/)).toHaveCount(process.env.NEXT_PUBLIC_REWARDED_AD_UNIT ? 1 : 0);
  await expect(page.getByText("결제는 준비 중입니다", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "최근 내역" })).toBeVisible();
  // Card reviewers look for the seller's details and the no-cash-out rule on the page that sells.
  await expect(page.getByText("현금으로 바꾸거나 다른 사람에게 보낼 수 없고", { exact: false })).toBeVisible();
  await expect(page.getByText("사업자등록번호 107-37-40217", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "이용약관 · 환불 규정" }).last().click();
  await expect(page.getByRole("heading", { name: "청약철회 · 환불" })).toBeVisible();
  await expect(page.getByText("을 시작할 때 1크레딧을 쓰고, '시간 제한 없이 풀기'는 한 판에 2크레딧을 씁니다", { exact: false })).toBeVisible();
  await expect(page.getByText("30일 이용권: 결제 후 7일 안이고", { exact: false })).toBeVisible();
});

test("store: a running pass shows its end date and extends", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const entries = [
      { reason: "welcome", ref: "1", kind: "free", delta: 30, at: "2026-12-01T00:00:00.000Z" },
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
});

test("payment page: without an order it says so and leads back to the store", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.goto("/store/success/");
  await expect(page.getByText("결제를 완료하지 못했습니다")).toBeVisible();
  await page.getByRole("link", { name: "다시 시도" }).click();
  await expect(page).toHaveURL(/\/store\/$/);
});

test("payment pages: a canceled payment says so and leads back to the store", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.goto("/store/success/?paymentId=dm_x&code=FAILURE_TYPE_PG&message=%EC%82%AC%EC%9A%A9%EC%9E%90%EA%B0%80%20%EA%B2%B0%EC%A0%9C%EB%A5%BC%20%EC%B7%A8%EC%86%8C%ED%96%88%EC%8A%B5%EB%8B%88%EB%8B%A4");
  await expect(page.getByText("결제를 취소했습니다")).toBeVisible();
  await page.getByRole("link", { name: "다시 시도" }).click();
  await expect(page).toHaveURL(/\/store\/$/);
});

test("credits off: every game is open, no balance or store, terms sell nothing", async ({ page }) => {
  test.skip(CREDITS, "credits are on");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "한 핸드 딜링" })).toBeVisible();
  await expect(page.getByRole("img", { name: "잠김" })).toHaveCount(0);
  await expect(page.locator('a[href="/store/"]')).toHaveCount(0);
  await page.goto("/games/plo/potLimit/");
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
  await page.goto("/terms/");
  await expect(page.getByRole("heading", { name: "광고", exact: true })).toBeVisible();
  await expect(page.getByText(/크레딧|환불/)).toHaveCount(0);
  await page.goto("/privacy/");
  await expect(page.getByText(/크레딧|KICC|복구 코드/)).toHaveCount(0);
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

test("a start screen waiting for the credit server says so instead of staying blank", async ({ request }) => {
  test.skip(!CREDITS, "credits are off");
  // The exported page is the waiting state: what a first visitor sees until the server answers.
  for (const path of [DRILL, "/exam/"]) expect(await (await request.get(path)).text(), path).toContain("시작 화면을 준비하는 중…");
});

test("store: a table theme is previewed, bought once for 50 credits and kept", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  // 630 credits.
  const { origins } = JSON.parse(readFileSync("e2e/unlocked.json", "utf8"));
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, origins[0].localStorage[0].value);
  const html = page.locator("html");
  const themes = page.getByRole("region", { name: "테이블 테마" });
  const balance = page.getByRole("region", { name: "보유 크레딧" });
  await page.goto("/store/");
  await expect(balance).toContainText("630");

  // A preview costs nothing and ends when it is turned off or the page is left.
  await themes.getByRole("button", { name: "네이비 미리 보기" }).click();
  await expect(html).toHaveAttribute("data-theme", "navy");
  await themes.getByRole("button", { name: "네이비 그만 보기" }).click();
  await expect(html).not.toHaveAttribute("data-theme");
  await themes.getByRole("button", { name: "버건디 미리 보기" }).click();
  await page.getByRole("link", { name: "이용약관 · 환불 규정" }).last().click();
  await expect(page.getByText("테이블 테마는 하나에 50크레딧", { exact: false })).toBeVisible();
  await expect(html).not.toHaveAttribute("data-theme");

  await page.goto("/store/");
  await themes.getByRole("button", { name: "네이비 미리 보기" }).click();
  await themes.getByRole("button", { name: "네이비 50크레딧에 구매" }).click();
  await expect(themes.getByText("사용 중")).toBeVisible();
  await expect(balance).toContainText("580");
  await expect(html).toHaveAttribute("data-theme", "navy");

  // Kept on every page and after a reload; switching back and forth is free.
  await page.goto("/games/plo/showdown/");
  await expect(html).toHaveAttribute("data-theme", "navy");
  await page.goto("/store/");
  await themes.getByRole("button", { name: "기본 사용" }).click();
  await expect(html).not.toHaveAttribute("data-theme");
  await themes.getByRole("button", { name: "네이비 사용" }).click();
  await expect(html).toHaveAttribute("data-theme", "navy");
  await expect(balance).toContainText("580");
});

test("store: a theme can't be bought without 50 credits, and a picked theme needs to be owned", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    localStorage.setItem("mixgame-credits", v);
    localStorage.setItem("mixgame-v2", JSON.stringify({ state: { lang: "ko", sound: false, theme: "navy", records: {}, daily: {}, houseRules: {} }, version: 2 }));
  }, seed(5, 0));
  await page.goto("/store/");
  const themes = page.getByRole("region", { name: "테이블 테마" });
  await expect(page.getByRole("region", { name: "보유 크레딧" })).toContainText("25");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await themes.getByRole("button", { name: "네이비 미리 보기" }).click();
  await expect(themes.getByText("25크레딧이 더 필요합니다")).toBeVisible();
  await expect(themes.getByRole("button", { name: "네이비 50크레딧에 구매" })).toBeDisabled();
});

test("3D dealing: one hand costs one round, a new hand is paid again, and the last one leads to the lock screen", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  test.setTimeout(120_000);
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(28, 3));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dealing/");
  await expect(page.getByText("1크레딧 (잔액 2)", { exact: true })).toBeVisible();
  const table = page.locator("canvas");
  const balance = () => page.evaluate(() => (JSON.parse(localStorage.getItem("mixgame-credits")!).state.entries as { delta: number }[]).reduce((n, e) => n + e.delta, 0));
  const dealt = () => expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  // A second click pays nothing more.
  await startButton(page).dblclick();
  await dealt();
  expect(await balance()).toBe(1);
  await page.getByRole("button", { name: "셔플 건너뛰기" }).click();
  await expect(async () => {
    await page.getByRole("button", { name: "대신 해 주기" }).click({ timeout: 200 }).catch(() => {});
    await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeVisible({ timeout: 30 });
  }).toPass({ timeout: 60_000, intervals: [30] });
  await page.getByRole("button", { name: "새 핸드" }).click();
  await dealt();
  expect(await balance()).toBe(0);
  // Leaving the hand gives no new one for free.
  await page.getByRole("button", { name: "뒤로" }).click();
  await expect(page.getByRole("region", { name: "잠김" })).toBeVisible();
  await expect(table).toHaveCount(0);
});

test("3D dealing: leaving while the table is still loading costs nothing, and the setup waits with it", async ({ page }) => {
  test.skip(!CREDITS, "credits are off");
  await page.addInitScript((v) => {
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", v);
  }, seed(28, 3));
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let asked = false;
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes("WebGLRenderer")) {
      asked = true;
      await held;
    }
    await route.fulfill({ response });
  });
  await page.goto("/dealing/");
  await expect(page.getByText("1크레딧 (잔액 2)", { exact: true })).toBeVisible();
  await startButton(page).click();
  await expect.poll(() => asked).toBe(true);
  await expect(page.getByRole("button", { name: "2", exact: true })).toBeDisabled();
  await expect(page.getByLabel("상황")).toBeDisabled();
  await page.getByRole("link", { name: "뒤로" }).click();
  await expect(page).toHaveURL(/\/$/);
  release();
  await page.waitForTimeout(1500);
  await expect(page.getByRole("link", { name: /크레딧 상점: 2 크레딧/ })).toBeVisible();
});

test("skins: a running pass is put on, extended and taken off; an ended one is for sale again; the table is previewed before buying", async ({ page }) => {
  test.skip(!SKINS, "skins are off");
  await page.addInitScript(() => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const entries = [
      { reason: "skin", ref: "dm_e2e_1@midnight-set-7", kind: "paid", delta: 80, at: ago(2) },
      { reason: "skin", ref: "dm_e2e_2@royal-fox-1", kind: "paid", delta: 5, at: ago(2) },
    ];
    if (!localStorage.getItem("mixgame-credits")) localStorage.setItem("mixgame-credits", JSON.stringify({ state: { entries, accountId: null, token: null }, version: 2 }));
  });
  await page.goto("/store/");
  const skins = page.getByRole("region", { name: "스킨", exact: true });
  const html = page.locator("html");
  await expect(skins.getByRole("button", { name: "미드나이트 칩 7일권 3,900원에 연장" })).toBeDisabled();
  await skins.getByRole("button", { name: "로열", exact: true }).click();
  // Its day is over: not to be worn, for sale again.
  await expect(skins.getByRole("button", { name: "여우 딜러 사용" })).toHaveCount(0);
  await expect(skins.getByRole("button", { name: "여우 딜러 7일권 3,900원에 사기" })).toBeDisabled();
  await skins.getByRole("button", { name: "30일권", exact: true }).click();
  await expect(skins.getByRole("button", { name: "로열 세트 30일권 29,900원에 사기" })).toBeDisabled();

  await skins.getByRole("button", { name: "로열 테이블 미리 보기" }).click();
  await expect(html).toHaveAttribute("data-theme", "royal-table");
  await skins.getByRole("button", { name: "로열 테이블 그만 보기" }).click();
  await expect(html).not.toHaveAttribute("data-theme", /./);

  await skins.getByRole("button", { name: "미드나이트", exact: true }).click();
  for (const name of ["미드나이트 카드", "미드나이트 테이블", "미드나이트 칩", "부엉이 딜러"]) await skins.getByRole("button", { name: `${name} 사용` }).click();
  await expect(html).toHaveAttribute("data-theme", "midnight-table");
  await expect(html).toHaveAttribute("data-cards", "midnight-card");
  await expect(html).toHaveAttribute("data-chips", "midnight-chip");
  await page.goto("/stats/");
  await expect(page.locator('[data-avatar="midnight-owl"]')).toBeVisible();
  await page.goto("/store/");
  await skins.getByRole("button", { name: "미드나이트 카드 벗기" }).click();
  await expect(html).not.toHaveAttribute("data-cards", /./);

  await page.goto("/terms/");
  await expect(page.getByText("함께 받은 크레딧 1개에 39원", { exact: false })).toBeVisible();
});

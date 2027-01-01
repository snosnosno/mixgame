import { expect, test, type Page } from "@playwright/test";

/** Out of a round that is on: first its setup, then the page it belongs to. */
const leaveGame = async (page: Page) => {
  await page.getByRole("button", { name: "뒤로" }).click();
  await page.getByRole("link", { name: "뒤로" }).click();
};

test("home: brand, game groups, language persists", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("딜러 마스터");
  const pick = page.getByRole("group", { name: "종목" });
  for (const name of ["홀덤", "오마하", "오마하 HI/LO", "스터드", "2-7 드로우", "바두기"]) await expect(pick.getByRole("button", { name, exact: true })).toBeVisible();
  await pick.getByRole("button", { name: "스터드", exact: true }).click();
  await page.getByRole("link", { name: "규칙 보기" }).click();
  await expect(page).toHaveURL(/\/games\/stud\/$/);
  // The switch moves between the games of the group.
  await page.getByRole("link", { name: "Razz" }).click();
  await expect(page).toHaveURL(/\/games\/razz\/$/);
  await expect(page.getByRole("link", { name: "Razz" })).toHaveAttribute("aria-current", "page");
  await page.goto("/");
  await page.getByRole("button", { name: /Language/ }).click();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dealer Master");
  // Language persists across reloads (zustand persist, key mixgame-v2).
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dealer Master");
});

test("home: the picked game brings its drills, stays picked, and its table comes up in 3D", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^카드 부족/ })).toHaveCount(0);
  const pick = page.getByRole("group", { name: "종목" });
  await pick.getByRole("button", { name: "2-7 드로우", exact: true }).click();
  await expect(page.getByRole("link", { name: /^카드 부족/ })).toHaveAttribute("href", "/games/27td/drawShortage/");
  await pick.getByRole("button", { name: "오마하", exact: true }).click();
  await pick.getByRole("button", { name: "5카드 PLO", exact: true }).click();
  await page.reload();
  await expect(pick.getByRole("button", { name: "5카드 PLO", exact: true })).toHaveAttribute("aria-pressed", "true");
  // The pot-limit drill is shared with PLO.
  await expect(page.getByRole("link", { name: /^벳 금액/ })).toHaveAttribute("href", "/games/plo/potLimit/");
  await expect(page.locator("[data-home-table]")).toHaveAttribute("data-home-table", "3d", { timeout: 30_000 });
  await page.getByRole("link", { name: "인원·상황 고르기" }).click();
  await expect(page.getByRole("combobox", { name: "종목" })).toHaveValue("plo5");
  // The players picked there are remembered too.
  await page.getByRole("button", { name: "8", exact: true }).click();
  await page.goto("/dealing/");
  await expect(page.getByRole("combobox", { name: "종목" })).toHaveValue("plo5");
  await expect(page.getByRole("button", { name: "8", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("the menu leads to the four main pages, and the pages under them lead back", async ({ page }) => {
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "메뉴" });
  for (const [name, path] of [["도전", "/challenge/"], ["규칙·계산", "/learn/"], ["내 기록", "/stats/"], ["테이블", "/"]] as const) {
    await menu.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL((u) => u.pathname === path);
    await expect(menu.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  }
  for (const [path, back] of [["/daily/", "/challenge/"], ["/exam/", "/challenge/"], ["/notes/", "/challenge/"], ["/tools/pot-calculator/", "/learn/"]]) {
    await page.goto(path);
    await expect(menu).toHaveCount(0);
    await page.getByRole("link", { name: "뒤로" }).click();
    await expect(page).toHaveURL((u) => u.pathname === back);
  }
});

test("rules → game page → drill → back to the table", async ({ page }) => {
  await page.goto("/learn/");
  await page.getByRole("link", { name: "팟 리밋 오마하", exact: true }).click();
  await expect(page).toHaveURL(/\/games\/plo\/$/);
  await expect(page.getByText("반드시 홀카드 2장 + 보드 3장", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /쇼다운 판정/ }).click();
  await expect(page).toHaveURL(/\/games\/plo\/showdown\/\?seed=/);
  await leaveGame(page);
  await expect(page).toHaveURL((u) => u.pathname === "/");
});

test("side pots are one drill for every game, reached from home", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^사이드팟 올인/ }).click();
  await expect(page).toHaveURL(/\/games\/nlhe\/sidePot\/\?seed=/);
  await leaveGame(page);
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/games/plo/");
  await expect(page.getByRole("link", { name: /사이드팟/ })).toHaveCount(0);
});

test("the showdown order is one drill for every game, and stud has its own", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^쇼다운 순서/ }).click();
  await expect(page).toHaveURL(/\/games\/nlhe\/showdownOrder\/\?seed=/);
  await leaveGame(page);
  await expect(page).toHaveURL(/\/$/);
  for (const id of ["nlhe", "plo", "razz", "27td"]) {
    await page.goto(`/games/${id}/`);
    await expect(page.getByRole("link", { name: /^쇼다운 판정/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^쇼다운 순서/ })).toHaveCount(0);
  }
  await page.goto("/games/stud/");
  await page.getByRole("link", { name: /^쇼다운 순서/ }).click();
  await expect(page).toHaveURL(/\/games\/stud\/showdownOrder\/\?seed=/);
});

test("old URLs forward to the new drills", async ({ page }) => {
  await page.goto("/board-reading/");
  await expect(page).toHaveURL(/\/games\/plo\/showdown\/$/);
  await page.goto("/hi-low/");
  await expect(page).toHaveURL(/\/games\/plo8\/showdown\/$/);
  // A drill shared between games: a link with a question keeps it.
  await page.goto("/games/plo5/potLimit/?seed=e2e&players=4");
  await expect(page).toHaveURL(/\/games\/plo\/potLimit\/\?seed=e2e&players=4$/, { timeout: 10_000 });
});

test("home leads straight to the chip count", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^칩 카운트 연습/ }).click();
  await expect(page).toHaveURL(/\/dealing\/\?kind=chips$/);
  await expect(page.locator("canvas[data-desk]")).toBeVisible({ timeout: 20_000 });
});

test("old high scores carry over to the new records", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("plo-practice"))
      localStorage.setItem("plo-practice", JSON.stringify({ state: { lang: "ko", sound: true, highScores: { board: { 3: 12 }, hilo: {}, pot: {} } }, version: 1 }));
  });
  await page.goto("/games/plo/showdown/?players=3");
  await expect(page.getByText("최고 점수", { exact: true }).locator("..")).toContainText("12");
});

test("damaged saved data does not break the app", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("mixgame-v2", JSON.stringify({ state: { lang: "ko", records: null, daily: "x", houseRules: { shortDeck: 7 } }, version: 2 }));
    }
  });
  await page.goto("/stats/");
  await expect(page.getByRole("heading", { name: "종목별 정확도" })).toBeVisible();
  await page.goto("/games/shortdeck/showdown/");
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
  // Not even valid JSON.
  await page.evaluate(() => localStorage.setItem("mixgame-v2", "{not json"));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("SEO: game pages carry their own title, description and canonical; sitemap and robots exist", async ({ page, request }) => {
  await page.goto("/games/razz/");
  await expect(page).toHaveTitle(/^라즈 규칙·딜러 연습 · Razz/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^라즈 규칙: .*로우/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/games\/razz\/$/);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", /\/games\/razz\/$/);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/games/stud8/showdown/</loc>");
  expect(sitemap).not.toContain("/games/stud8/payout/");
  expect(sitemap).not.toContain("/games/plo/sidePot/");
  expect(sitemap).not.toContain("/games/plo5/potLimit/");
  expect(sitemap).not.toContain("/stats/");
  expect(await (await request.get("/robots.txt")).text()).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);
  // GoatCounter is on by default (the app's "mixgame" counter); NEXT_PUBLIC_GOATCOUNTER=off removes it.
  await expect(page.locator('script[src*="gc.zgo.at"]')).toHaveAttribute("data-goatcounter", "https://mixgame.goatcounter.com/count");
});

test("a practice starts with one tap from home, and explains itself over the table the first time only", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("mixgame-seen"));
  const tile = page.getByRole("link", { name: /^쇼다운 판정/ });
  await tile.click();
  const hint = page.getByRole("dialog", { name: "쇼다운 판정" });
  await expect(hint).toContainText("이긴 사람의 카드를 누릅니다");
  // The clock waits until it is read.
  const clock = page.getByRole("timer");
  await expect(clock).toHaveText("60");
  await page.waitForTimeout(1500);
  await expect(clock).toHaveText("60");
  await hint.getByRole("button", { name: "알겠습니다" }).click();
  await expect(clock).not.toHaveText("60");
  // Going home and in again: the round left waits, and another practice goes straight to the table.
  await page.goto("/");
  await tile.click();
  await expect(page.getByRole("button", { name: "이어서 하기" })).toBeVisible();
  await expect(clock).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem("mixgame-round:nlhe/showdown"));
  await page.goto("/");
  await tile.click();
  await expect(clock).toBeVisible();
  await expect(hint).toHaveCount(0);
  // A reload or a link from elsewhere starts nothing.
  await page.reload();
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeEnabled();
  await expect(clock).toHaveCount(0);
});

test("a whole hand starts with one tap from home, but a hand left waiting is not dealt over", async ({ page }) => {
  await page.goto("/");
  const deal = page.getByRole("link", { name: "한 핸드 딜링" });
  await deal.click();
  await expect(page.locator("canvas")).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  await page.goto("/");
  await deal.click();
  await expect(page.getByRole("button", { name: "이어서 하기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeEnabled();
  await expect(page.locator("canvas:visible")).toHaveCount(0);
});

test("an address that is not there: said in the app's language, with a way home", async ({ page }) => {
  await page.goto("/no-such-page/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("없는 페이지예요");
  await page.getByRole("link", { name: "처음으로" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("딜러 마스터");
});

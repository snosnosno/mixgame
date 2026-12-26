import { expect, test, type Page } from "@playwright/test";
import { expectedAction, perform } from "../src/dealing/deal";
import { dealHand } from "../src/dealing/scenario";

/** A digit whose hand (seed: the digit eight times) has a player folding behind a bet. */
const deadBet = (players: number) =>
  Array.from({ length: 36 }, (_, d) => d).find((d) => {
    let s = dealHand(players, "allFold", d.toString(36).repeat(8));
    for (let a = expectedAction(s); a && s.step !== "take"; a = expectedAction(s)) s = perform(s, a).state;
    return s.step === "take";
  })!;

const open = async (page: Page, kind?: string, players = 6, digit?: number) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dealing/");
  const table = page.locator("canvas");
  await page.getByRole("button", { name: String(players), exact: true }).click();
  if (kind) await page.getByLabel("상황").selectOption(kind);
  if (digit !== undefined)
    await page.evaluate((d) => {
      const random = Math.random;
      Math.random = () => (document.querySelector("canvas") ? random() : (d + 0.5) / 36);
    }, digit);
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  if (kind) {
    await expect(table).toHaveAttribute("data-step", "fan");
    await page.getByRole("button", { name: "셔플 건너뛰기" }).click();
    await expect(table).toHaveAttribute("data-step", "deal");
  }
  const at = async (what: "deck" | "front" | "grab" | "aim") => {
    await expect(table).toHaveAttribute("data-moving", "0", { timeout: 15_000 });
    const box = (await table.boundingBox())!;
    const [x, y] = (await table.getAttribute(`data-${what}`))!.split(",").map(Number);
    return [box.x + x * box.width, box.y + y * box.height] as const;
  };
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 8 });
    await page.waitForTimeout(300);
    await page.mouse.up();
  };
  const autoUntil = (steps: RegExp) =>
    expect(async () => {
      if (!steps.test((await table.getAttribute("data-step"))!)) await page.getByRole("button", { name: "대신 해 주기" }).click({ timeout: 500 }).catch(() => {});
      await expect(table).toHaveAttribute("data-step", steps, { timeout: 50 });
    }).toPass({ timeout: 120_000, intervals: [30] });
  return { table, at, drag, autoUntil };
};

test("3D dealing: mistakes are named, bets are taken by hand and the pot is pushed", async ({ page }) => {
  // Without a GPU every frame is slow, more so next to other tests.
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { table, at, drag, autoUntil } = await open(page, "allFold");

  // The small blind: where the button goes after the hand.
  const small = Number((await page.locator("[data-at^=seat]").filter({ hasText: "SB" }).getAttribute("data-at"))!.split(":")[1]);

  // The first card set down in front of the dealer's board.
  const [x, y] = await at("deck");
  await drag([x, y], [x, y - (await table.boundingBox())!.height * 0.15]);
  await expect(page.getByRole("status")).toContainText("아직 모두 두 장씩");

  // Burning while somebody still has to act.
  await autoUntil(/^bet$/);
  await drag(await at("deck"), await at("front"));
  await page.mouse.click(...(await at("aim")));
  await expect(table).toHaveAttribute("data-step", /^(bet|muck)$/);

  // Folded cards, by hand, to the muck.
  await autoUntil(/^muck$/);
  await drag(await at("grab"), await at("aim"));
  await expect(table).not.toHaveAttribute("data-step", "muck");

  // The pot, by hand, to the only player left.
  await autoUntil(/^push$/);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "sweep");

  // Every card back to the deck, by hand, then the button: first to a wrong seat.
  await expect(async () => {
    if ((await table.getAttribute("data-step")) === "sweep") await drag(await at("grab"), await at("aim"));
    await expect(table).toHaveAttribute("data-step", "button", { timeout: 200 });
  }).toPass({ timeout: 40_000 });
  await table.focus();
  const wrong = `버튼을 ${((small + 2) % 6) + 1}번으로`;
  await expect(async () => {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("[data-pick]")).toHaveText(wrong, { timeout: 100 });
  }).toPass({ timeout: 10_000, intervals: [20] });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("바로 다음 자리");
  await drag(await at("grab"), await at("aim"));

  // The result names the mistakes and the stages with help; the next hand is only shuffled.
  await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeFocused();
  await expect(page.getByRole("listitem").filter({ hasText: /^딜/ }).first()).toContainText("아직 모두 두 장씩");
  await expect(page.getByRole("listitem").filter({ hasText: /^프리플랍/ }).first()).toContainText("'대신 해 주기'를 썼습니다");
  await expect(page.getByRole("listitem").filter({ hasText: /^정리/ }).first()).toContainText("바로 다음 자리");
  await page.getByRole("button", { name: "새 핸드" }).click();
  await expect(table).toHaveAttribute("data-step", "riffle", { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test("3D dealing: a side pot hand runs to the end, through a turned screen", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { at, autoUntil } = await open(page, "sidePot");
  await autoUntil(/^collect$/);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await autoUntil(/^show$/);
  await page.mouse.click(...(await at("aim")));
  await autoUntil(/^push$/);
  await expect(page.getByText("사이드 1", { exact: true })).toBeVisible();
  await autoUntil(/^(sweep|button)$/);
  await page.setViewportSize(size);
  await autoUntil(/^done$/);
  await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("3D dealing: a player folds behind a bet: the cards are mucked, then those chips go into the pot", async ({ page }) => {
  test.setTimeout(240_000);
  const { table, at, drag, autoUntil } = await open(page, "allFold", 6, deadBet(6));
  await autoUntil(/^take$/);
  // The next player has to wait.
  const next = page.locator("p[aria-live=polite]").first();
  await expect(next).toHaveText("폴드한 자리 앞의 칩을 먼저 팟으로 모으세요");
  const [x, y] = await at("deck");
  await drag([x, y], [x, y - (await table.boundingBox())!.height * 0.15]);
  await expect(page.getByRole("status")).toContainText("폴드한 자리 앞의 칩을 먼저");
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", /^(bet|return|collect)$/);
  await expect(page.getByRole("status")).toBeEmpty();
});

test("3D dealing: a new deck is spread, washed, shuffled and cut before the deal", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { table, at, drag, autoUntil } = await open(page);
  await expect(table).toHaveAttribute("data-step", "fan");
  const stroke = async () => drag(await at("grab"), await at("aim"));

  // By hand: a half circle, and how well it was spread.
  await expect(async () => {
    if ((await table.getAttribute("data-step")) === "fan") {
      const [[x, y], [to]] = [await at("grab"), await at("aim")];
      const r = (to - x) / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let k = 1; k <= 40; k++) await page.mouse.move(x + r * (1 - Math.cos((k * Math.PI) / 40)), y - r * 0.8 * Math.sin((k * Math.PI) / 40));
      await page.mouse.up();
    }
    await expect(table).toHaveAttribute("data-step", "turnover", { timeout: 200 });
  }).toPass({ timeout: 20_000 });

  await expect(page.locator("[data-spread]")).toContainText(/스프레드 (8[5-9]|9\d|100)점 · 숫자 보이는 카드 5[0-2]\/52/);

  // Turned over by the app, washed by hand, with the screen turned half way.
  await autoUntil(/^wash$/);
  await stroke();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect(async () => {
    if ((await table.getAttribute("data-step")) === "wash") {
      const [[x, y], [to]] = [await at("grab"), await at("aim")];
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let k = 0; k <= 90; k++) await page.mouse.move(x + (to - x) * (0.5 - 0.5 * Math.cos(k / 9)), y + Math.sin(k / 2.3) * (to - x) * 0.18);
      await page.mouse.up();
    }
    await expect(table).toHaveAttribute("data-step", "gather", { timeout: 200 });
  }).toPass({ timeout: 40_000 });

  // The deck pulled towards the dealer: a strip, where a riffle is due.
  await autoUntil(/^riffle$/);
  const [x, y] = await at("grab");
  await drag([x, y], [x, y + 60]);
  await expect(page.getByRole("status")).toContainText("지금은 리플입니다");
  // Parted by hand, then held until every card is down.
  await stroke();
  await stroke();
  // Stripped sideways, to the side the first packet is pulled to.
  // Riffled from the keyboard: one press too many cannot do the strip as well.
  await table.focus();
  await page.keyboard.press("Home");
  await expect(async () => {
    if ((await table.getAttribute("data-step")) === "riffle") await page.keyboard.press("Enter");
    await expect(table).toHaveAttribute("data-step", "strip", { timeout: 50 });
  }).toPass({ timeout: 60_000, intervals: [30] });
  const [sx, sy] = await at("grab");
  await drag([sx, sy], [sx - 70, sy]);
  await expect.poll(async () => (await at("aim"))[0] - (await at("grab"))[0]).toBeLessThan(-20);
  await autoUntil(/^cut$/);
  await stroke();
  await stroke();
  await expect(table).toHaveAttribute("data-step", "deal");
  await autoUntil(/^bet$/);
  expect(errors).toEqual([]);
});

test("3D dealing: skipping the shuffle while cards are still moving goes straight to a clean deal", async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/dealing/");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.locator("canvas");
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  const near = await table.getAttribute("data-deck");
  // Both in the page: a click from outside may come after the cards have stopped.
  await page.evaluate(async () => {
    const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
    button("대신 해 주기").click();
    while (document.querySelector("canvas")!.dataset.moving === "0") await new Promise(requestAnimationFrame);
    button("셔플 건너뛰기").click();
  });
  await expect(table).toHaveAttribute("data-step", "deal");
  // The camera leans back to show every seat.
  await expect(table).not.toHaveAttribute("data-deck", near!, { timeout: 15_000 });
  await expect(table).toHaveAttribute("data-moving", "0", { timeout: 15_000 });
  await expect(page.getByText("실수 0")).toBeVisible();
  expect(errors).toEqual([]);
});

test("3D dealing: a hand for two is dealt with the keyboard only", async ({ page }) => {
  // Without a GPU every frame is slow, more so next to other tests.
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: /^홀덤 딜링/ }).click();
  // Two players cannot make a side pot.
  await page.getByLabel("상황").selectOption("sidePot");
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page.getByLabel("상황")).toHaveValue("any");
  await expect(page.getByRole("option", { name: "사이드팟" })).toHaveCount(0);
  await page.getByLabel("상황").selectOption("showdown");
  await page.getByRole("button", { name: "시작", exact: true }).press("Enter");
  const table = page.locator("canvas");
  await expect(table).toBeFocused({ timeout: 30_000 });
  await page.getByRole("button", { name: "셔플 건너뛰기" }).press("Enter");
  await expect(table).toBeFocused();

  // The board, before anybody has a card.
  const picked = page.locator("[data-pick]");
  await page.keyboard.press("ArrowLeft");
  await expect(picked).toHaveText("보드에 카드");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("아직 모두 두 장씩");

  // Then whatever comes next in the list, until the hand is over: wrong picks never stop it.
  const result = page.getByRole("heading", { name: "핸드 결과" });
  await expect(async () => {
    for (let k = 0; k < 40 && !(await result.count()); k++) {
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
    }
    await expect(result).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 180_000, intervals: [50] });
  await page.getByRole("button", { name: "설정 바꾸기" }).click();
  await expect(page.getByRole("button", { name: "2", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

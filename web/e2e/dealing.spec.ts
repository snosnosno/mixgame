import { expect, test, type Page } from "@playwright/test";
import { expectedAction, perform, type DealState } from "../src/dealing/deal";
import { betChips, potWork } from "../src/dealing/potWork";
import { dealHand } from "../src/dealing/scenario";
import { getVariant } from "../src/poker/variants/registry";

const HOLDEM = getVariant("nlhe");
const PLO = getVariant("plo");

/** CI has no GPU: one stroke with the pointer can take many seconds there. */
const SLOW = 120_000;

// The same wide table with half the pixels: at 1280x800 a slow CI machine runs out of time.
test.beforeEach(async ({ page }) => {
  if (page.viewportSize()!.width > 1000) await page.setViewportSize({ width: 800, height: 600 });
});

/** A digit whose hand of `kind` comes to `step`. */
const comesTo = (step: string, kind: "allIn" | "split" | "sidePot") =>
  Array.from({ length: 36 }, (_, d) => d).find((d) => {
    let s = dealHand(HOLDEM, 6, kind, d.toString(36).repeat(8));
    for (let a = expectedAction(s); a && s.step !== step; a = expectedAction(s)) s = perform(s, a).state;
    return s.step === step;
  })!;

/** The hand of `digit` when its side pot has to be made. */
const potsOfHand = (digit: number) => {
  let s = dealHand(HOLDEM, 6, "sidePot", digit.toString(36).repeat(8));
  for (let a = expectedAction(s); a && s.step !== "pots"; a = expectedAction(s)) s = perform(s, a).state;
  const a = expectedAction(s);
  if (a?.type !== "pots") throw new Error("no pots");
  return { ...potWork(s), amounts: a.amounts };
};

/** A digit whose hand (seed: the digit eight times) has a player folding behind a bet. */
const deadBet = (players: number) =>
  Array.from({ length: 36 }, (_, d) => d).find((d) => {
    let s = dealHand(HOLDEM, players, "allFold", d.toString(36).repeat(8));
    for (let a = expectedAction(s); a && s.step !== "take"; a = expectedAction(s)) s = perform(s, a).state;
    return s.step === "take";
  })!;

/** A note is gone after a few seconds, on CI before a slow drag is over: watch for it meanwhile. */
const says = (page: Page, text: string) => expect(page.getByRole("status")).toContainText(text, { timeout: SLOW });

const open = async (page: Page, kind?: string, players = 6, digit?: number, game?: string) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(game ? `/dealing/?game=${game}` : "/dealing/");
  const table = page.locator("canvas:not([data-desk])");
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
    // The step changes at once, but where things are only with the next frame: let one be drawn first.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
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
      // Looked at and pressed in one go: a step that changes in between would be passed over.
      await page.evaluate((want) => {
        const step = document.querySelector<HTMLElement>("canvas:not([data-desk])")!.dataset.step!;
        if (!new RegExp(want).test(step)) [...document.querySelectorAll("button")].find((b) => b.textContent === "대신 해 주기")?.click();
      }, steps.source);
      await expect(table).toHaveAttribute("data-step", steps, { timeout: 50 });
    }).toPass({ timeout: 120_000, intervals: [30] });
  return { table, at, drag, autoUntil };
};

test("3D dealing: mistakes are named, bets are taken by hand and the pot is pushed", async ({ page }) => {
  // Without a GPU every frame is slow, more so next to other tests.
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { table, at, drag, autoUntil } = await open(page, "allFold");

  // The small blind: where the button goes after the hand.
  const small = Number((await page.locator("[data-at^=seat]").filter({ hasText: "SB" }).getAttribute("data-at"))!.split(":")[1]);

  // The first card set down in front of the dealer's board.
  const [x, y] = await at("deck");
  await Promise.all([says(page, "아직 카드를 다"), drag([x, y], [x, y - (await table.boundingBox())!.height * 0.15])]);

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
    await expect(table).toHaveAttribute("data-step", "button", { timeout: 1000 });
  }).toPass({ timeout: SLOW });
  await table.focus();
  const wrong = `버튼을 ${((small + 2) % 6) + 1}번으로`;
  await expect(async () => {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("[data-pick]")).toHaveText(wrong, { timeout: 100 });
  }).toPass({ timeout: SLOW, intervals: [20] });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("바로 다음 자리");
  await drag(await at("grab"), await at("aim"));

  // The result names the mistakes and the stages with help; the next hand starts with the spread again.
  await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeFocused();
  await expect(page.getByRole("listitem").filter({ hasText: /^딜/ }).first()).toContainText("아직 카드를 다");
  await expect(page.getByRole("listitem").filter({ hasText: /^프리플랍/ }).first()).toContainText("'대신 해 주기'를 썼습니다");
  await expect(page.getByRole("listitem").filter({ hasText: /^정리/ }).first()).toContainText("바로 다음 자리");
  await page.getByRole("button", { name: "새 핸드" }).click();
  await expect(table).toHaveAttribute("data-step", "fan", { timeout: 30_000 });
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
  test.setTimeout(480_000);
  const { table, at, drag, autoUntil } = await open(page, "allFold", 6, deadBet(6));
  await autoUntil(/^take$/);
  // The next player has to wait.
  const next = page.locator("p[aria-live=polite]").first();
  await expect(next).toHaveText("폴드한 자리 앞의 칩을 먼저 팟으로 모으세요");
  const [x, y] = await at("deck");
  await Promise.all([says(page, "폴드한 자리 앞의 칩을 먼저"), drag([x, y], [x, y - (await table.boundingBox())!.height * 0.15])]);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", /^(bet|return|change|collect)$/);
  await expect(page.getByRole("status")).toBeEmpty();
});

test("3D dealing: a new deck is spread, washed, shuffled and cut before the deal", async ({ page }) => {
  test.setTimeout(480_000);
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
    await expect(table).toHaveAttribute("data-step", "turnover", { timeout: 1000 });
  }).toPass({ timeout: SLOW });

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
    await expect(table).toHaveAttribute("data-step", "gather", { timeout: 1000 });
  }).toPass({ timeout: SLOW });

  // The deck pulled towards the dealer: a strip, where a riffle is due.
  await autoUntil(/^riffle$/);
  const [x, y] = await at("grab");
  await Promise.all([says(page, "지금은 리플입니다"), drag([x, y], [x, y + 60])]);
  // Parted by hand. A short press drops only some cards, even with reduced motion; held on, every card is down.
  const said = page.locator("p[aria-live=polite]").first();
  await stroke();
  await page.mouse.move(...(await at("grab")));
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(1700);
  await expect(said).toContainText("리플 1/3");
  await page.mouse.down();
  await expect(said).toContainText("리플 2/3", { timeout: SLOW });
  await page.mouse.up();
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
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: /^3D 딜링/ }).click();
  // Two players cannot make a side pot.
  await page.getByLabel("상황").selectOption("sidePot");
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page.getByLabel("상황")).toHaveValue("any");
  await expect(page.getByRole("option", { name: "사이드팟" })).toHaveCount(0);
  await page.getByLabel("상황").selectOption("showdown");
  await page.getByRole("button", { name: "시작", exact: true }).press("Enter");
  const table = page.locator("canvas:not([data-desk])");
  await expect(table).toBeFocused({ timeout: 30_000 });
  await page.getByRole("button", { name: "셔플 건너뛰기" }).press("Enter");
  await expect(table).toBeFocused();

  // The board, before anybody has a card.
  const picked = page.locator("[data-pick]");
  await page.keyboard.press("ArrowLeft");
  await expect(picked).toHaveText("보드에 카드");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("아직 카드를 다");

  // Then whatever comes next in the list, until the hand is over: wrong picks never stop it.
  const result = page.getByRole("heading", { name: "핸드 결과" });
  await expect(async () => {
    for (let k = 0; k < 40 && !(await result.count()); k++) {
      // Chips are counted on their own desk (tested below).
      if (/^(count|change|pots|split|potSize)$/.test((await table.getAttribute("data-step", { timeout: 500 }).catch(() => "")) ?? "")) {
        await page.getByRole("button", { name: "대신 해 주기" }).press("Enter");
        await table.focus();
      }
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
    }
    await expect(result).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 180_000, intervals: [50] });
  await page.getByRole("button", { name: "설정 바꾸기" }).click();
  await expect(page.getByRole("button", { name: "2", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

/** The desk with the chips at rest: how many are in each stack, and pulling `n` off stack `row` by hand. */
const chipDesk = (page: Page) => {
  const desk = page.locator("canvas[data-desk]");
  const left = async () => {
    await expect(desk).toHaveAttribute("data-busy", "false", { timeout: 20_000 });
    return (await desk.getAttribute("data-left"))!.split(",").map(Number);
  };
  const cut = async (row: number, n: number) => {
    await left();
    const box = (await desk.boundingBox())!;
    const [x, y] = (await desk.getAttribute("data-stacks"))!.split(";")[row].split(",").map(Number);
    const chip = Number(await desk.getAttribute("data-chip"));
    await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.down();
    await page.mouse.move(box.x + x + chip * (n + 0.4), box.y + y, { steps: 6 });
    await page.mouse.up();
  };
  const values = async () => (await page.locator("[data-at^=row]").allInnerTexts()).map((v) => Number(v.replaceAll(",", "")));
  return { desk, left, cut, values };
};

test("3D dealing: an all-in is counted out by hand, and a wrong total does not stop the hand", async ({ page }) => {
  test.setTimeout(120_000);
  const { table, autoUntil } = await open(page, "allIn", 6, comesTo("count", "allIn"));
  await autoUntil(/^count$/);
  const { desk, left, cut, values } = chipDesk(page);
  const counts = await left();
  const total = (await values()).reduce((n, v, i) => n + v * counts[i], 0);
  // A phone turned on its side still has room for the chips.
  const size = page.viewportSize()!;
  const places = await desk.getAttribute("data-stacks");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await page.locator("canvas[data-desk]").boundingBox())!.height).toBeGreaterThan(180);
  await page.setViewportSize(size);
  // The stacks are back in their places only after the next frame.
  await expect(desk).toHaveAttribute("data-stacks", places!);
  await cut(0, 30);
  await expect.poll(async () => (await left())[0]).toBe(0);
  await expect(page.getByText(/칩, 남은 0개\. 나눈 묶음: [\d, ]+$/)).toBeAttached();
  await page.keyboard.type(String(total + 100));
  await page.keyboard.press("Enter");
  await expect(page.locator("p[role=status]")).toContainText("합계가 다릅니다");
  await page.keyboard.press("Backspace");
  for (let i = 1; i < String(total).length; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type(String(total));
  await page.keyboard.press("Enter");
  await expect(table).toHaveAttribute("data-step", "bet");
  await expect(page.locator("canvas[data-desk]")).toHaveCount(0);
  await expect(table).toBeFocused();
});

test("3D dealing: shown hands are read on the table and moved by hand, and the winner is named only after the pot is pushed", async ({ page }) => {
  test.setTimeout(240_000);
  const { table, at, drag, autoUntil } = await open(page, "showdown", 6, 3);
  const names = /하이카드|원페어|투페어|트리플|스트레이트|플러시|풀하우스|포카드/;
  await autoUntil(/^push$/);
  await at("grab");
  const box = (await table.boundingBox())!;
  const cards = async () => (await table.getAttribute("data-open"))!.split(" ").map((c) => c.split(",").map(Number));
  const before = await cards();
  const hands = page.locator("[data-at^=hand]");
  // Every shown hand and the board, all on the screen, and read out as well.
  expect(before).toHaveLength(5 + (await hands.count()) * 2);
  for (const [x, y] of before) expect(x > 0 && x < 1 && y > 0 && y < 1).toBe(true);
  await expect(hands.first()).toContainText(/[♠♥♦♣].*[♠♥♦♣]/);
  await expect(page.getByText(/^보드: /)).toBeAttached();
  await expect(page.locator("body")).not.toContainText(names);
  // A card is put where the dealer wants it; it is no move of the hand.
  const order = before.map(([x, y]) => `${x},${y}`);
  const [x, y] = before[0];
  await drag([box.x + x * box.width, box.y + y * box.height], [box.x + x * box.width, box.y + (y + 0.12) * box.height]);
  await expect.poll(async () => (await cards()).filter(([a, b]) => !order.includes(`${a},${b}`)).length).toBe(1);
  await expect(table).toHaveAttribute("data-step", "push");
  await expect(page.getByText("실수 0")).toBeVisible();
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "sweep");
  await expect(page.locator("[data-at^=seat], [data-at^=hand]").filter({ hasText: names })).toHaveCount(1);
  await autoUntil(/^done$/);
  await expect(page.locator("[data-win]")).toContainText(names);
  await expect(page.locator("[data-win]").getByRole("img")).toHaveCount(5);
});

/** Players and a digit whose side pot goes to one player and the pot under it to several. */
const pushThenSplit = () => {
  for (let players = 6; players <= 8; players++)
    for (let d = 0; d < 36; d++) {
      let s = dealHand(HOLDEM, players, "sidePot", d.toString(36).repeat(8));
      const steps: string[] = [];
      for (let a = expectedAction(s); a; a = expectedAction(s)) {
        steps.push(s.step);
        s = perform(s, a).state;
      }
      if (/show,(.*,)?push,split/.test(steps.join()) && steps.indexOf("push") < steps.indexOf("split")) return { players, digit: d };
    }
  throw new Error("no such hand");
};

test("3D dealing: a side pot pushed at once still leaves the shared pot to be cut", async ({ page }) => {
  test.setTimeout(240_000);
  const { players, digit } = pushThenSplit();
  const { table, at, drag, autoUntil } = await open(page, "sidePot", players, digit);
  await autoUntil(/^push$/);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "split");
  await page.getByRole("button", { name: "팟 나누기" }).click();
  await expect(page.locator("canvas[data-desk]")).toBeVisible({ timeout: 10_000 });
});

/** A digit whose Omaha hand has a pot bet, how much the first one is, and how many players show. */
const potBet = () => {
  for (let d = 0; d < 36; d++) {
    let s = dealHand(PLO, 6, "showdown", d.toString(36).repeat(8));
    let amount = 0;
    for (let a = expectedAction(s); a; a = expectedAction(s)) {
      if (a.type === "potSize" && !amount) amount = a.amount;
      s = perform(s, a).state;
    }
    if (amount) return { digit: d, amount, shown: s.shown.filter(Boolean).length };
  }
  throw new Error("no pot bet");
};

test("3D dealing: an Omaha hand runs to the end, upright and on its side; a pot bet waits for the right amount", async ({ page }) => {
  test.setTimeout(240_000);
  const { digit, amount, shown } = potBet();
  const { table, autoUntil } = await open(page, "showdown", 6, digit, "plo");
  await autoUntil(/^potSize$/);
  await expect(page.locator("[data-at^=seat]").filter({ hasText: "팟!" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "제출" })).toBeVisible();
  await page.keyboard.type(String(amount + 100));
  await page.keyboard.press("Enter");
  await expect(page.locator("p[role=status]")).toContainText("콜을 먼저 하고");
  await expect(table).toHaveAttribute("data-step", "potSize");
  for (let i = 0; i < String(amount + 100).length; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type(String(amount));
  await page.keyboard.press("Enter");
  await expect(table).not.toHaveAttribute("data-step", "potSize");
  await expect(table).toBeFocused();
  // The phone is turned: the hands are read and the pot is pushed there.
  await page.setViewportSize({ width: 844, height: 390 });
  await autoUntil(/^push$/);
  await expect.poll(async () => (await table.getAttribute("data-open"))!.split(" ").length).toBe(5 + shown * 4);
  await autoUntil(/^done$/);
  await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeVisible();
  const saved = await page.evaluate(() => Object.values(localStorage).join());
  expect(saved).toContain('"plo/dealing"');
});

/** A digit whose hand of a Hi/Lo game comes to a state that `is` what is wanted. */
const hiLoHand = (game: string, kind: "showdown" | "split", is: (s: DealState) => boolean) => {
  for (let d = 0; d < 36; d++) {
    let s = dealHand(getVariant(game), 6, kind, d.toString(36).repeat(8));
    for (let a = expectedAction(s); a; a = expectedAction(s)) {
      if (is(s)) return d;
      s = perform(s, a).state;
    }
  }
  throw new Error(`no such ${game} hand`);
};
/** What the halves of the pot come to, when they are being made. */
const halved = (s: DealState) => {
  const a = expectedAction(s);
  return a?.type === "halve" ? a.shares : null;
};

test("3D dealing: a PLO8 pot is cut into high and low by hand, the odd chip to the high, and each half pushed to its winner", async ({ page }) => {
  test.setTimeout(240_000);
  const digit = hiLoHand("plo8", "showdown", (s) => {
    const parts = halved(s);
    return parts !== null && parts[0] !== parts[1];
  });
  const { table, at, drag, autoUntil } = await open(page, "showdown", 6, digit, "plo8");
  await autoUntil(/^halve$/);
  await expect(page.getByText("로우가 있습니다")).toBeVisible();
  await page.getByRole("button", { name: "팟 나누기" }).click();
  const { desk, left, cut } = chipDesk(page);
  await expect(desk).toBeFocused({ timeout: 20_000 });
  await expect(page.locator("[data-at^=pile]")).toHaveText(["하이", "로우"]);
  for (const row of (await left()).keys()) await cut(row, 30);
  expect((await left()).reduce((n, v) => n + v, 0)).toBe(1);
  const done = page.getByRole("button", { name: "다 나눴습니다" });
  await done.click();
  await expect(page.getByText("남는 칩 1개는 어느 쪽에 줄까요?")).toBeVisible();
  await Promise.all([says(page, "남는 칩은 하이 쪽"), page.getByRole("button", { name: "로우", exact: true }).click()]);
  await expect(table).toHaveAttribute("data-step", "halve");
  await page.getByRole("button", { name: "하이", exact: true }).click();
  await expect(table).toHaveAttribute("data-step", "push");
  // Two piles, named; each is dragged to its winner.
  await expect(page.locator("[data-at='pot:0']")).toContainText("하이");
  await expect(page.locator("[data-at='low:0']")).toContainText("로우");
  await drag(await at("grab"), await at("aim"));
  await expect(page.locator("[data-at='low:0']")).toHaveCount(0);
  await expect(page.locator("[data-at='pot:0']")).toContainText("하이");
  await expect(table).toHaveAttribute("data-step", "push");
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "sweep");
  await autoUntil(/^done$/);
  await expect(page.locator("[data-half=high]")).toContainText("하이 ·");
  await expect(page.locator("[data-half=low]")).toContainText(/로우 · [5-8]-[4-7] 로우/);
  await expect(page.locator("[data-half=low]").getByRole("img")).toHaveCount(5);
  expect(await page.evaluate(() => Object.values(localStorage).join())).toContain('"plo8/dealing"');
});

test("3D dealing: a tied low in Big O is cut again, on a phone on its side", async ({ page }) => {
  test.setTimeout(240_000);
  const { table, autoUntil } = await open(page, "split", 6, hiLoHand("bigo", "split", (s) => s.half === "low"), "bigo");
  await page.setViewportSize({ width: 844, height: 390 });
  await autoUntil(/^split$/);
  await expect(page.getByText(/(하이|로우) 승자가 여러 명입니다/)).toBeVisible();
  // Every shown hand has five cards.
  await expect.poll(async () => ((await table.getAttribute("data-open"))!.split(" ").length - 5) % 5).toBe(0);
  await autoUntil(/^done$/);
  await expect(page.locator("[data-half=low]")).not.toHaveCount(1);
});

test("3D dealing: a shared pot is cut into equal stacks by hand, then pushed", async ({ page }) => {
  test.setTimeout(120_000);
  const { table, autoUntil } = await open(page, "split", 6, comesTo("split", "split"));
  await autoUntil(/^split$/);
  // The hands are read first; the desk comes when it is asked for.
  await expect(page.locator("canvas[data-desk]")).toHaveCount(0);
  await page.getByRole("button", { name: "팟 나누기" }).click();
  await expect(page.locator("canvas[data-desk]")).toBeFocused({ timeout: 20_000 });
  const { desk, left, cut } = chipDesk(page);
  const counts = await left();
  // Named once the desk is open.
  const winners = await page.locator("[data-at^=pile]").count();
  expect(winners).toBeGreaterThan(1);
  // Read again from the desk: that button lies on nothing else.
  const box = async (name: string) => (await page.getByRole("button", { name }).boundingBox())!;
  const [read, ready] = [await box("카드 보기"), await box("다 나눴습니다")];
  expect(read.y >= ready.y + ready.height || read.y + read.height <= ready.y).toBe(true);
  // However far it is pulled, everyone has the same.
  const level = async () => {
    const said = await page.getByText(/칩, 남은 \d+개\. 나눈 묶음/).innerText();
    const has = [...said.split("묶음: ")[1].matchAll(/번 (\d+(?:,\d+)*)/g)].map((m) => m[1]);
    expect(has).toHaveLength(winners);
    expect(new Set(has).size).toBe(1);
  };
  const last = counts.length - 1;
  await cut(last, 1);
  await level();
  expect((await left())[last]).toBeLessThan(counts[last]);
  await Promise.all([says(page, "나누지 않은 칩이 있습니다"), page.getByRole("button", { name: "다 나눴습니다" }).click()]);
  // The cards seen again: the desk keeps its chips, and the keyboard goes on there. One back from everyone, one more for everyone.
  await page.getByRole("button", { name: "카드 보기" }).click();
  await expect(desk).toBeHidden();
  await page.getByRole("button", { name: "팟 나누기" }).click();
  await expect(desk).toBeFocused();
  const some = (await left())[last];
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await left())[last]).toBe(some + winners);
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await left())[last]).toBe(some);
  // A tap on a pile puts the whole row back: the first winner's name lies right in front of it.
  for (const row of counts.keys()) await cut(row, 30);
  expect(await left()).toEqual(counts.map((n) => n % winners));
  const under = (await page.locator('[data-at="pile:0"]').boundingBox())!;
  const deskBox = (await desk.boundingBox())!;
  await page.mouse.click(under.x + under.width / 2, deskBox.y + Number((await desk.getAttribute("data-stacks"))!.split(";")[last].split(",")[1]));
  await expect.poll(async () => (await left())[last]).toBe(counts[last]);
  await cut(last, 30);
  expect(await left()).toEqual(counts.map((n) => n % winners));
  await level();
  await page.getByRole("button", { name: "다 나눴습니다" }).click();
  // An odd chip is asked for: "대신 해 주기" knows its owner.
  if (counts.some((n) => n % winners > 0)) {
    await expect(page.getByText("누구에게 줄까요")).toBeVisible();
    await autoUntil(/^push$/);
  }
  await expect(table).toHaveAttribute("data-step", "push");
});

test("chip counting: ten stacks, cut with the finger or the keyboard, then the result", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dealing/");
  await page.getByLabel("상황").selectOption("chips");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const { desk, left, cut, values } = chipDesk(page);
  for (let n = 0; n < 10; n++) {
    await expect(page.getByText(`${n + 1}/10`, { exact: true })).toBeVisible();
    const counts = await left();
    const kinds = await values();
    // One long pull cuts the whole stack into piles.
    if (n === 0) {
      const first = (await desk.getAttribute("data-stacks"))!.split(",").map(Number);
      await cut(0, 30);
      expect(await left()).toEqual([0]);
      const group = kinds[0] === 25000 ? 4 : 5;
      const piles = Array.from({ length: Math.ceil(counts[0] / group) }, (_, k) => Math.min(group, counts[0] - k * group));
      await expect(page.getByText(`나눈 묶음: ${piles.join(", ")}`)).toBeAttached();
      // The first pile lies where the stack stood: a tap spreads it, another squares it, and pulled to the left it is a stack again.
      const box = (await desk.boundingBox())!;
      const [x, y] = [box.x + first[0], box.y + Number((await desk.getAttribute("data-stacks"))!.split(",")[1]) - 4];
      await page.mouse.click(x, y);
      await expect(desk).toHaveAttribute("data-open", "0,0");
      await left();
      await page.mouse.click(x, y);
      await expect(desk).toHaveAttribute("data-open", "");
      await left();
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 60, y, { steps: 4 });
      await page.mouse.up();
      await expect.poll(left).toEqual(counts);
      await cut(0, 30);
    }
    if (n === 1) {
      await desk.focus();
      const group = kinds[0] === 25000 ? 4 : 5;
      for (let k = 0; k * group < counts[0]; k++) {
        await page.keyboard.press("ArrowRight");
      }
    }
    const total = kinds.reduce((sum, v, i) => sum + v * counts[i], 0);
    // The third one is wrong.
    await page.keyboard.type(String(n === 2 ? total + 100 : total));
    await page.keyboard.press("Enter");
    await expect(page.locator("p[role=status]")).toContainText(n === 2 ? "정답" : "맞았습니다");
    await page.getByRole("button", { name: n === 9 ? "결과 보기" : "다음", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "칩 카운트 결과" })).toBeFocused();
  // Nine of ten: graded, and kept on the records page.
  await expect(page.getByLabel("등급 A")).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mixgame-v2")!).state.records["nlhe/chipCount"])).toMatchObject({ plays: 1, correct: 9, total: 10 });
  await expect(page.getByText("9/10")).toBeVisible();
  await expect(page.getByText("2/10")).toBeVisible();
  expect(errors).toEqual([]);
});

test("chip counting: the desk works out no reflections, which froze the page for seconds without a GPU", async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { shaders: string[] }).shaders = []);
    const source = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, text) {
      seen.push(/SHADER_NAME (\w+)/.exec(text)?.[1] ?? "");
      source.call(this, shader, text);
    };
  });
  await page.goto("/dealing/");
  await page.getByLabel("상황").selectOption("chips");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.locator("canvas[data-desk]")).toHaveAttribute("data-busy", "false", { timeout: 20_000 });
  const shaders = await page.evaluate(() => (window as unknown as { shaders: string[] }).shaders);
  expect(shaders.length).toBeGreaterThan(0);
  expect(shaders.filter((name) => name.startsWith("PMREM"))).toEqual([]);
});

test("3D dealing: the side pots are worked out; a wrong pot is marked and the hand goes on", async ({ page }) => {
  test.setTimeout(180_000);
  const digit = comesTo("pots", "sidePot");
  const { amounts } = potsOfHand(digit);
  const { table, autoUntil } = await open(page, "sidePot", 6, digit);
  await autoUntil(/^pots$/);
  await page.getByRole("button", { name: "계산하기" }).click();
  const pots = page.locator("[data-pots] > div");
  await expect(pots).toHaveCount(amounts.length);
  for (const [k, n] of amounts.entries()) {
    await page.keyboard.type(String(k === 1 ? n + 100 : n));
    await page.keyboard.press("Enter");
  }
  await expect(page.locator("p[role=status]")).toContainText("빨간 테두리");
  await expect(page.locator("[data-wrong]")).toHaveCount(1);
  await pots.nth(1).getByRole("button").click();
  for (let i = 0; i < String(amounts[1] + 100).length; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type(String(amounts[1]));
  await page.keyboard.press("Enter");
  await expect(table).not.toHaveAttribute("data-step", "pots");
  await expect(table).toBeFocused();
});

test("3D dealing: the side pots are made by moving the chips", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const digit = comesTo("pots", "sidePot");
  const { bets, layers, amounts } = potsOfHand(digit);
  const { table, autoUntil } = await open(page, "sidePot", 6, digit);
  await autoUntil(/^pots$/);
  const pot = (k: number) => page.locator("[data-pots] > div").nth(k);
  const chip = (seat: number, value: number) => page.locator(`[data-bet="${seat}"]`).getByRole("button", { name: `: ${value.toLocaleString("en-US")} 칩` });
  const done = page.getByRole("button", { name: "다 만들었습니다" });
  await expect(done).toBeDisabled();

  // One chip dragged in, then tapped back out.
  const one = betChips(bets, layers)[0];
  const [from, to] = [(await chip(one.seat, one.value).boundingBox())!, (await pot(1).boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(pot(1)).toContainText(one.value.toLocaleString("en-US"));
  await pot(1).getByRole("button", { name: "칩 1개" }).click();
  await expect(pot(1).getByRole("button")).toHaveCount(1);

  for (const [k, layer] of layers.entries()) {
    await pot(k).getByRole("button").first().click();
    for (const [seat, amount] of layer.entries()) if (amount > 0) for (const c of betChips([{ seat, amount, folded: false, allIn: false }], [layer])) await chip(seat, c.value).click();
    await expect(pot(k)).toContainText(amounts[k].toLocaleString("en-US"));
  }
  await done.click();
  await expect(table).not.toHaveAttribute("data-step", "pots");
  expect(errors).toEqual([]);
});

test("3D dealing: going back asks first and the hand stays; a phone on its side shows the whole table", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await page.getByRole("link", { name: /^3D 딜링/ }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  const table = page.locator("canvas");
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  await page.getByRole("button", { name: "셔플 건너뛰기" }).click();
  await expect(table).toHaveAttribute("data-step", "deal");
  const leave = page.getByRole("dialog").filter({ hasText: "핸드를 그만할까요?" });
  for (let k = 0; k < 2; k++) {
    await page.evaluate(() => history.back());
    await expect(leave).toBeVisible();
    // The last window's close event may come late: this one stays.
    await leave.dispatchEvent("close");
    await page.waitForTimeout(200);
    await expect(leave).toBeVisible();
    await page.getByRole("button", { name: "계속하기" }).click();
    await expect(leave).toBeHidden();
    await expect(table).toHaveAttribute("data-step", "deal");
  }

  // iPhone Chrome held sideways, its bar included.
  await page.setViewportSize({ width: 852, height: 340 });
  await expect.poll(async () => { const b = (await table.boundingBox())!; return Math.round(b.y + b.height); }).toBeLessThanOrEqual(340);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(340);
  expect(Number((await table.getAttribute("data-deck"))!.split(",")[1])).toBeLessThan(1);

  await page.evaluate(() => history.back());
  await page.getByRole("button", { name: "나가기" }).click();
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
  // Nothing is left behind: one step back is the page before.
  await expect.poll(() => page.evaluate(() => Boolean(history.state?.backGuard))).toBe(false);
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: /^3D 딜링/ })).toBeVisible();
});

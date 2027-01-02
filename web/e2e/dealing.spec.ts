import { expect, test, type Page } from "@playwright/test";
import { announceOptions, announced } from "../src/dealing/announce";
import { asReal, ruleOptions } from "../src/dealing/surprise";
import { expectedAction, maySum, mayShow, owing, perform, putOff, rightPots, takesAll, type DealState } from "../src/dealing/deal";
import { nextParts } from "../src/dealing/showdown";
import { betChips, potWork } from "../src/dealing/potWork";
import { dealHand, playOut, type Scenario } from "../src/dealing/scenario";
import { missing, nextDrawSeat } from "../src/dealing/draw";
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
const comesTo = (step: string, kind: Scenario, ok: (s: DealState) => boolean = () => true) =>
  Array.from({ length: 36 }, (_, d) => d).find((d) => {
    let s = dealHand(HOLDEM, 6, kind, d.toString(36).repeat(8));
    for (let a = expectedAction(s); a && s.step !== step; a = expectedAction(s)) s = perform(s, a).state;
    return s.step === step && ok(s);
  })!;

/** The hand of `digit` when its side pot has to be made. */
const potsOfHand = (digit: number) => {
  let s = dealHand(HOLDEM, 6, "sidePot", digit.toString(36).repeat(8));
  for (let a = expectedAction(s); a && s.step !== "pots"; a = expectedAction(s)) s = perform(s, a).state;
  if (!maySum(s)) throw new Error("no pots");
  return { ...potWork(s), amounts: rightPots(s) };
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

/** The hand at a real table when every random number falls on this digit: the big blind pays an ante. */
const realHand = (digit: number) => asReal(dealHand(HOLDEM, 6, "showdown", digit.toString(36).repeat(8), undefined, { bigAnte: true }));

const open = async (page: Page, kind?: string, players = 6, digit?: number, game?: string, first = "deal", real = false) => {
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
  if (real) await page.getByRole("switch", { name: "실전 모드" }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  if (kind) {
    await expect(table).toHaveAttribute("data-step", "fan");
    await page.getByRole("button", { name: "셔플 건너뛰기" }).click();
    await expect(table).toHaveAttribute("data-step", first);
  }
  const at = async (what: "deck" | "front" | "grab" | "aim") => {
    // The step changes at once, but where things are only with the next frame: let one be drawn first.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(table).toHaveAttribute("data-moving", "0", { timeout: 15_000 });
    const box = (await table.boundingBox())!;
    const [x, y] = (await table.getAttribute(`data-${what}`))!.split(",").map(Number);
    return [box.x + x * box.width, box.y + y * box.height] as const;
  };
  /** Where a bet, a pot or a seat's cards lie: `n` is the seat or the pot. */
  const spot = async (what: "bets" | "pots" | "seats", n: number) => {
    await at("deck");
    const box = (await table.boundingBox())!;
    const list = (await table.getAttribute(`data-${what}`))!.split(" ");
    const [x, y] = (what === "bets" ? list.find((b) => b.startsWith(`${n}:`))!.split(":")[1] : list[n]).split(",").map(Number);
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
  return { table, at, spot, drag, autoUntil };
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
  // All in before the flop, the first bets to be pulled in already make the pots.
  await autoUntil(/^(collect|pots)$/);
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
  // A card now is a mistake: players are still to act.
  const next = page.locator("p[aria-live=polite]").first();
  await expect(next).toHaveText("폴드한 자리 앞의 칩을 먼저 팟으로 모으세요");
  const [x, y] = await at("deck");
  await Promise.all([says(page, "아직 액션할 사람이 남았습니다"), drag([x, y], [x, y - (await table.boundingBox())!.height * 0.15])]);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", /^(bet|return|change|collect)$/);
  await expect(page.getByRole("status")).toBeEmpty();
});

/** A digit whose hand of `kind` comes to a state like that. */
const digitFor = (kind: "allFold" | "showdown", like: (s: DealState) => boolean) =>
  Array.from({ length: 36 }, (_, d) => d).find((d) => {
    let s = dealHand(HOLDEM, 6, kind, d.toString(36).repeat(8));
    for (let a = expectedAction(s); a && !like(s); a = expectedAction(s)) s = perform(s, a).state;
    return like(s);
  })!;

test("3D dealing: folded chips go in before the cards, and the last player left gets the pot at once", async ({ page }) => {
  test.setTimeout(480_000);
  const fold = (s: DealState) => s.step === "muck" && s.front[s.street.at(-1)!.seat] > 0;
  const digit = digitFor("allFold", fold);
  const { table, spot, drag, autoUntil } = await open(page, "allFold", 6, digit);
  const line = page.locator("p[aria-live=polite]").first();
  // Chips first: the cards still have to go.
  await expect(async () => {
    await autoUntil(/^muck$/);
    if (await line.filter({ hasText: "순서는 상관없습니다" }).count()) return;
    await page.getByRole("button", { name: "대신 해 주기" }).click();
    throw new Error("Nothing in front of this one");
  }).toPass({ timeout: SLOW, intervals: [30] });
  let s = dealHand(HOLDEM, 6, "allFold", digit.toString(36).repeat(8));
  for (let a = expectedAction(s); a && !fold(s); a = expectedAction(s)) s = perform(s, a).state;
  const { seat } = s.street.at(-1)!;
  await drag(await spot("bets", seat), await spot("pots", 0));
  await expect(line).toHaveText("폴드한 카드를 오른쪽 먹으로 끌어 치우세요");
  await expect(table).toHaveAttribute("data-step", "muck");
  // The bet of the last player left stays where it is.
  await expect(async () => {
    await autoUntil(/^(return|collect)$/);
    if (await line.filter({ hasText: "팟을 바로 밀어도 됩니다" }).count()) return;
    await page.getByRole("button", { name: "대신 해 주기" }).click();
    throw new Error("Somebody else is still in");
  }).toPass({ timeout: SLOW, intervals: [30] });
  const winner = playOut(s).won[0].seat;
  await drag(await spot("pots", 0), await spot("seats", winner));
  // Chips of the last fold are still out: they go straight to the winner too.
  for (const bet of (await table.getAttribute("data-bets"))!.split(" ").filter((b) => b && !b.startsWith(`${winner}:`))) await drag(await spot("bets", Number(bet.split(":")[0])), await spot("seats", winner));
  await expect(table).toHaveAttribute("data-step", "sweep");
  await expect(page.getByText("실수 0")).toBeVisible();
});

test("3D dealing: a fold that ends the betting: its chips are swept in with the others, in one stroke", async ({ page }) => {
  test.setTimeout(480_000);
  // Every seat with a bet out is passed by the hand, the folded one first.
  const over = (s: DealState) => s.step === "collect" && s.turns > 0 && s.street.at(-1)?.kind === "fold" && s.front[s.street.at(-1)!.seat] > 0;
  const digit = digitFor("showdown", over);
  let s = dealHand(HOLDEM, 6, "showdown", digit.toString(36).repeat(8));
  let before = 0;
  for (let a = expectedAction(s); a && !over(s); a = expectedAction(s)) {
    if (s.step === "collect") before += 1;
    s = perform(s, a).state;
  }
  const { table, spot, autoUntil } = await open(page, "showdown", 6, digit);
  for (let k = 0; k < before; k++) {
    await autoUntil(/^collect$/);
    await page.getByRole("button", { name: "대신 해 주기" }).click();
    await expect(table).not.toHaveAttribute("data-step", "collect");
  }
  await autoUntil(/^collect$/);
  await expect(page.locator("p[aria-live=polite]").first()).toHaveText("액션할 자리를 누르세요. 끝났으면 벳을 팟으로 쓸어 모으세요");
  const folded = s.street.at(-1)!.seat;
  const seats = [folded, ...s.front.flatMap((f, i) => (f > 0 && i !== folded ? [i] : []))];
  const way = [];
  for (const seat of seats) way.push(await spot("bets", seat));
  way.push(await spot("pots", 0));
  await page.mouse.move(...way[0]);
  await page.mouse.down();
  for (const p of way.slice(1)) {
    await page.mouse.move(...p, { steps: 10 });
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expect(table).toHaveAttribute("data-bets", "");
  await expect(table).not.toHaveAttribute("data-step", "collect");
  await expect(page.getByRole("status")).toBeEmpty();
});

test("3D dealing: hands shown with the last bets still out: the winner gets the losers' chips and the pot as they lie", async ({ page }) => {
  test.setTimeout(480_000);
  const river = (s: DealState) => s.step === "collect" && s.board.length === 5;
  const digit = digitFor("showdown", river);
  let s = dealHand(HOLDEM, 6, "showdown", digit.toString(36).repeat(8));
  for (let a = expectedAction(s); a && !river(s); a = expectedAction(s)) s = perform(s, a).state;
  const { table, spot, drag, autoUntil } = await open(page, "showdown", 6, digit);
  await expect(async () => {
    await autoUntil(/^collect$/);
    if (((await table.getAttribute("data-board")) ?? "") === "5") return;
    await page.getByRole("button", { name: "대신 해 주기" }).click();
    throw new Error("Not the river yet");
  }).toPass({ timeout: SLOW, intervals: [30] });
  while (mayShow(s)) {
    const { seat } = expectedAction({ ...s, step: "show" }) as { seat: number };
    await page.mouse.click(...(await spot("seats", seat)));
    s = perform(s, { type: "show", seat }).state;
    await expect(table).toHaveAttribute("data-step", s.step);
  }
  await expect(page.locator("p[aria-live=polite]").first()).toContainText("진 사람 앞의 칩");
  const winner = takesAll(s)!;
  // The pot first, then every loser's bet; the winner's own is not touched.
  await drag(await spot("pots", 0), await spot("seats", winner));
  await expect(table).toHaveAttribute("data-step", "push");
  for (const seat of owing(s)) if ((await table.getAttribute("data-bets"))!.includes(`${seat}:`)) await drag(await spot("bets", seat), await spot("seats", winner));
  await expect(table).toHaveAttribute("data-step", "sweep");
  await expect(page.getByText("실수 0")).toBeVisible();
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
      // Mixed or not, it goes on until the hand is lifted.
      await page.waitForTimeout(300);
      await expect(table).toHaveAttribute("data-step", "wash");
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
  await page.getByRole("link", { name: "인원·상황 고르기" }).click();
  // Two players cannot make a side pot.
  await page.getByRole("combobox", { name: "상황" }).selectOption("sidePot");
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "상황" })).toHaveValue("any");
  await expect(page.getByRole("option", { name: "사이드팟" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "상황" }).selectOption("showdown");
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
  // Each stage is kept, right or wrong; the skipped shuffle is not.
  const tags = await page.evaluate(() => JSON.parse(localStorage.getItem("mixgame-v2")!).state.records["nlhe/dealing"].tags);
  expect(tags.deal).toEqual({ seen: 1, wrong: 1, last: "0" });
  expect(tags.pot.seen).toBe(1);
  expect(tags.shuffle).toBeUndefined();
  await page.getByRole("button", { name: "설정 바꾸기" }).click();
  await expect(page.getByRole("button", { name: "2", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

/** The chips at rest, on the desk or (`table`) in front of the dealer: how many are in each stack, and pulling `n` off stack `row` by hand. */
const chipDesk = (page: Page, table = false) => {
  const desk = page.locator(table ? "canvas[data-left]" : "canvas[data-desk]");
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
  await expect(page.locator("canvas[data-left]")).toBeVisible({ timeout: 10_000 });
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
  // Only the pad comes up, and it covers neither a seat nor the pot.
  const pad = page.getByRole("region", { name: /얼마입니까/ });
  await expect(pad).toBeVisible();
  expect((await pad.innerText()).replace(/\s/g, "")).toBe("0123⌫456007890000제출");
  await expect(table).toHaveAttribute("data-moving", "0", { timeout: 15_000 });
  const over = (await pad.boundingBox())!;
  const canvas = (await table.boundingBox())!;
  const spots = await table.evaluate((c: HTMLCanvasElement) => [...c.dataset.seats!.split(" "), c.dataset.pots!.split(" ")[0]]);
  for (const spot of spots) {
    const [x, y] = spot.split(",").map(Number);
    expect(y * canvas.height + canvas.y < over.y || x * canvas.width + canvas.x < over.x || x * canvas.width + canvas.x > over.x + over.width).toBe(true);
  }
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
  const { desk, left, cut } = chipDesk(page, true);
  await expect(desk).toBeFocused({ timeout: 20_000 });
  await expect(page.locator("[data-at^=pile]")).toHaveText(["하이", "로우"]);
  for (const row of (await left()).keys()) await cut(row, 30);
  expect((await left()).reduce((n, v) => n + v, 0)).toBe(1);
  await expect(page.getByText("남은 칩은 받을 쪽으로 끌어다 주세요")).toBeVisible();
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

test("3D dealing: a double board is dealt by hand, top then bottom, and its pot is cut for the boards", async ({ page }) => {
  test.setTimeout(300_000);
  // Each board has a winner of its own, and the pot comes to two equal parts.
  const digit = hiLoHand("plodb", "showdown", (s) => {
    const parts = halved(s);
    return parts !== null && s.pots.length === 1 && s.payouts.length === 2 && parts[0] === parts[1] && parts[0] % 100 === 0;
  });
  const { table, at, drag, autoUntil } = await open(page, "showdown", 6, digit, "plodb");
  const out = async () => [await table.getAttribute("data-board"), await table.getAttribute("data-board2")].join();
  await autoUntil(/^flop$/);
  // The bottom board first is a mistake, and the hand goes on.
  await table.focus();
  await expect(async () => {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("[data-pick]")).toHaveText("아래 보드에 카드", { timeout: 100 });
  }).toPass({ timeout: SLOW, intervals: [20] });
  await Promise.all([says(page, "지금은 다른 보드 차례입니다"), page.keyboard.press("Enter")]);
  expect(await out()).toBe("0,0");
  for (const flop of ["3,0", "3,3"]) {
    await expect(page.getByText(flop === "3,0" ? /^위 보드: / : /^아래 보드: 보드에/).first()).toBeVisible();
    while ((await table.getAttribute("data-step")) === "flop") {
      const before = await out();
      await drag(await at("deck"), await at("aim"));
      await expect.poll(out).not.toBe(before);
    }
    expect(await out()).toBe(flop);
    await autoUntil(flop === "3,0" ? /^flop$/ : /^turn$/);
  }
  for (const next of ["4,3", "4,4"]) {
    await drag(await at("deck"), await at("aim"));
    await expect.poll(out).toBe(next);
  }
  await autoUntil(/^halve$/);
  // The pot itself opens its desk, like the button.
  await page.mouse.click(...(await at("aim")));
  await expect(page.locator("[data-at^=pile]")).toHaveText(["위 보드", "아래 보드"]);
  await autoUntil(/^push$/);
  // Every shown hand and both boards are on the screen.
  await at("grab");
  const cards = (await table.getAttribute("data-open"))!.split(" ").map((c) => c.split(",").map(Number));
  expect(cards).toHaveLength(10 + (await page.locator("[data-at^=hand]").count()) * 4);
  for (const [x, y] of cards) expect(x > 0 && x < 1 && y > 0 && y < 1).toBe(true);
  await expect(page.locator("[data-at='pot:0']")).toContainText("위 보드");
  await expect(page.locator("[data-at='second:0']")).toContainText("아래 보드");
  await drag(await at("grab"), await at("aim"));
  await expect(page.locator("[data-at='second:0']")).toHaveCount(0);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "sweep");
  await autoUntil(/^done$/);
  await expect(page.locator("[data-win][data-board='1']")).toContainText("위 보드 ·");
  await expect(page.locator("[data-win][data-board='2']")).toContainText("아래 보드 ·");
  expect(await page.evaluate(() => Object.values(localStorage).join())).toContain('"plodb/dealing"');
});

test("3D dealing: a double board Hi/Lo pot is finished board by board, on a phone on its side", async ({ page }) => {
  test.setTimeout(240_000);
  const { autoUntil } = await open(page, "showdown", 6, hiLoHand("plo8db", "showdown", (s) => halved(s) !== null && s.boardOn === 2), "plo8db");
  await page.setViewportSize({ width: 844, height: 390 });
  await autoUntil(/^halve$/);
  await autoUntil(/^done$/);
  await expect(page.locator("[data-half=low][data-board='2']")).toContainText("아래 보드 · 로우");
});

test("3D dealing: a shared pot is cut into equal stacks by hand, then pushed", async ({ page }) => {
  test.setTimeout(120_000);
  const { table, at, autoUntil } = await open(page, "split", 6, comesTo("split", "split"));
  await autoUntil(/^split$/);
  // The hands are read first; the chips come when they are asked for.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { desk, left, cut } = chipDesk(page, true);
  await expect(desk).toHaveCount(0);
  await page.mouse.click(...(await at("aim")));
  await expect(desk).toBeFocused({ timeout: 20_000 });
  const counts = await left();
  // Named once the chips are there.
  const winners = await page.locator("[data-at^=pile]").count();
  expect(winners).toBeGreaterThan(1);
  // The button to read the cards again lies on nothing else.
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
  // The cards seen again: the chips stay as they are, and the keyboard goes on there. One back from everyone, one more for everyone.
  await page.getByRole("button", { name: "카드 보기" }).click();
  await expect(page.locator("[data-at^=pile]")).toHaveCount(0);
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
  // The line goes up with the hand, stays at a whole chip while it holds still there, and is gone once the piles are level.
  const stack = (await desk.getAttribute("data-stacks"))!.split(";")[last].split(",").map(Number);
  const line = async () => Number((await desk.getAttribute("data-line")) || -1);
  await page.mouse.move(deskBox.x + stack[0], deskBox.y + stack[1]);
  await page.mouse.down();
  await page.mouse.move(deskBox.x + stack[0] + 400, deskBox.y + stack[1], { steps: 6 });
  await expect.poll(line).toBe(Math.floor(counts[last] / winners));
  await page.mouse.move(deskBox.x + stack[0], deskBox.y + stack[1], { steps: 6 });
  await expect.poll(line).toBe(0);
  await page.mouse.up();
  expect(await left()).toEqual(counts.map((n, i) => (i === last ? n : n % winners)));
  expect(await line()).toBe(-1);
  // However fast the hand is, the chips leave the stack one round after another.
  const from = Date.now();
  await cut(last, 30);
  await left();
  expect(Date.now() - from).toBeGreaterThan((Math.floor(counts[last] / winners) - 1) * 180);
  expect(await left()).toEqual(counts.map((n) => n % winners));
  await level();
  await page.getByRole("button", { name: "다 나눴습니다" }).click();
  // An odd chip is asked for: "대신 해 주기" knows its owner.
  if (counts.some((n) => n % winners > 0)) {
    await expect(page.getByText("누구에게 줄까요")).toBeVisible();
    await autoUntil(/^push$/);
  }
  await expect(table).toHaveAttribute("data-step", "push");
  // The deck had made room for the chips: it is back where the cards are swept to.
  await autoUntil(/^sweep$/);
  const [deck, aim] = [await at("deck"), await at("aim")];
  expect(Math.hypot(deck[0] - aim[0], deck[1] - aim[1])).toBeLessThan(3);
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
  const drag = async (x: number, y: number, way: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + way, y, { steps: 6 });
    await page.mouse.up();
  };
  let apart = false;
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
      // Pulled to the right it comes apart too, and to the left it is squared up first.
      await drag(x, y, 60);
      await expect(desk).toHaveAttribute("data-open", "0,0");
      await left();
      await drag(x, y, -60);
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
    // Every pile can lie spread at the same time.
    const group = kinds[0] === 25000 ? 4 : 5;
    if (!apart && n > 1 && counts[0] > 2 * group) {
      apart = true;
      const box = (await desk.boundingBox())!;
      const x = box.x + Number((await desk.getAttribute("data-stacks"))!.split(";")[0].split(",")[0]);
      const gap = Number(await desk.getAttribute("data-chip")) * 5;
      await cut(0, 40);
      await left();
      const y = box.y + Number((await desk.getAttribute("data-stacks"))!.split(";")[0].split(",")[1]) - 4;
      const last = Math.ceil(counts[0] / group) - 1;
      // From the right: a spread pile moves those behind it.
      for (let k = last - 1; k >= 0; k--) {
        await drag(x + k * gap, y, 60);
        await left();
      }
      await expect(desk).toHaveAttribute("data-open", Array.from({ length: last }, (_, k) => `0,${last - 1 - k}`).join(";"));
    }
    const total = kinds.reduce((sum, v, i) => sum + v * counts[i], 0);
    // The third one is wrong.
    await page.keyboard.type(String(n === 2 ? total + 100 : total));
    await page.keyboard.press("Enter");
    await expect(page.locator("p[role=status]")).toContainText(n === 2 ? "정답" : "맞았습니다");
    await page.getByRole("button", { name: n === 9 ? "결과 보기" : "다음", exact: true }).click();
  }
  expect(apart).toBe(true);
  await expect(page.getByRole("heading", { name: "칩 카운트 결과" })).toBeFocused();
  // Nine of ten: graded, and kept on the records page.
  await expect(page.getByLabel("등급 A")).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mixgame-v2")!).state.records["nlhe/chipCount"])).toMatchObject({ plays: 1, correct: 9, total: 10 });
  await expect(page.getByText("9/10")).toBeVisible();
  await expect(page.getByText("2/10")).toBeVisible();
  expect(errors).toEqual([]);
});

test("3D dealing: change is made on the table by tapping the stacks, and pushed up to the player", async ({ page }) => {
  test.setTimeout(180_000);
  const { table, autoUntil } = await open(page, "showdown", 6, comesTo("change", "showdown"));
  await autoUntil(/^change$/);
  const { desk, left, values } = chipDesk(page, true);
  // It opens by itself, once the big chip has been seen.
  await expect(desk).toHaveCount(1, { timeout: 20_000 });
  const start = await left();
  const [chip, bet] = (await page.locator("[data-at=paid]").innerText()).replaceAll(",", "").match(/\d+/g)!.map(Number);
  const at = async (row: number) => {
    await left();
    const box = (await desk.boundingBox())!;
    const [x, y] = (await desk.getAttribute("data-stacks"))!.split(";")[row].split(",").map(Number);
    return [box.x + x, box.y + y] as const;
  };
  const pile = page.locator("[data-at='pile:0']");
  const push = async (row: number) => {
    const y = (await at(row))[1];
    const box = (await pile.boundingBox())!;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 130, { steps: 6 });
    await page.mouse.up();
  };
  // One chip too few is pushed over: it comes back, and nothing is lost.
  let rest = chip - bet;
  const taps = (await values()).flatMap((v, row) => {
    const n = Math.min(Math.floor(rest / v), start[row]);
    rest -= n * v;
    return Array.from({ length: n }, () => row);
  });
  expect(rest).toBe(0);
  for (const row of taps.slice(0, -1)) await page.mouse.click(...(await at(row)));
  if (taps.length > 1) {
    await push(taps[0]);
    await expect(page.locator("p[role=status]")).toHaveText(/./);
    await expect(table).toHaveAttribute("data-step", "change");
  }
  await page.mouse.click(...(await at(taps.at(-1)!)));
  await expect(pile).toContainText((chip - bet).toLocaleString("en-US"));
  await push(taps[0]);
  await expect(table).not.toHaveAttribute("data-step", "change");
  await expect(desk).toHaveCount(0);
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
  const digit = comesTo("pots", "sidePot", (s) => maySum(s) && !s.cut);
  const { amounts } = potsOfHand(digit);
  const { table, autoUntil } = await open(page, "sidePot", 6, digit);
  await autoUntil(/^pots$/);
  await page.getByRole("button", { name: "계산해서 만들기" }).click();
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
  const digit = comesTo("pots", "sidePot", (s) => maySum(s) && !s.cut);
  const { bets, layers, amounts } = potsOfHand(digit);
  const { table, autoUntil } = await open(page, "sidePot", 6, digit);
  await autoUntil(/^pots$/);
  await page.getByRole("button", { name: "계산해서 만들기" }).click();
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

test("3D dealing: the pots are made on the table, from the shortest all-in up", async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const digit = comesTo("pots", "sidePot", (s) => maySum(s) && !s.cut);
  let s = dealHand(HOLDEM, 6, "sidePot", digit.toString(36).repeat(8));
  const step = () => (s = perform(s, expectedAction(s)!).state);
  while (s.step !== "pots") step();
  const right = rightPots(s);
  const { table, spot, drag, autoUntil } = await open(page, "sidePot", 6, digit);
  await autoUntil(/^pots$/);
  const click = async (seat: number) => page.mouse.click(...(await spot("bets", seat)));
  // The biggest bet is the wrong one to go by.
  const most = s.front.indexOf(Math.max(...s.front));
  await Promise.all([says(page, "가장 적은 올인이 아닙니다"), click(most)]);
  while (s.step === "pots") {
    const a = expectedAction(s)!;
    if (a.type === "match") {
      await click(a.seat);
      await expect(page.getByText(/씩 맞춰 잘랐습니다/)).toBeVisible();
    } else if (a.type === "collect") {
      const into = s.pots.length - 1;
      for (const seat of a.seats) {
        // One dragged over another takes it along.
        if ((await table.getAttribute("data-bets"))!.includes(`${seat}:`)) await drag(await spot("bets", seat), await spot("pots", into));
      }
    }
    step();
    await expect(page.getByRole("button", { name: "계산해서 만들기" })).toHaveCount(maySum(s) ? 1 : 0);
  }
  await expect(table).not.toHaveAttribute("data-step", "pots");
  for (const n of right) await expect(page.locator("dl")).toContainText(n.toLocaleString("en-US"));
  await expect(page.getByText("실수 1")).toBeVisible();
  expect(errors).toEqual([]);
});

test("3D dealing: a card held still brings the whole hand along; let go where it was, nothing moves", async ({ page }) => {
  test.setTimeout(240_000);
  const { table, at, autoUntil } = await open(page, "showdown", 4, 3, "plo");
  await autoUntil(/^push$/);
  await at("grab");
  const box = (await table.boundingBox())!;
  const cards = async () => (await table.getAttribute("data-open"))!.split(" ").map((c) => c.split(",").map(Number));
  const moved = (a: number[][], b: number[][]) => a.filter(([x, y], i) => Math.hypot(x - b[i][0], y - b[i][1]) > 0.02).length;
  const before = await cards();
  const [x, y] = [box.x + before[0][0] * box.width, box.y + before[0][1] * box.height];
  const hold = async (tx: number, ty: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(table).toHaveAttribute("data-lifted", "4", { timeout: SLOW });
    await page.mouse.move(tx, ty, { steps: 8 });
    await page.waitForTimeout(400);
    await page.mouse.up();
  };
  await hold(x, y);
  await expect.poll(async () => moved(await cards(), before)).toBe(0);
  await hold(x, y + 0.12 * box.height);
  await expect.poll(async () => moved(await cards(), before)).toBe(4);
  const after = await cards();
  const shift = after.flatMap(([a, b], i) => (Math.hypot(a - before[i][0], b - before[i][1]) > 0.02 ? [b - before[i][1]] : []));
  expect(Math.max(...shift) - Math.min(...shift)).toBeLessThan(0.02);
  await expect(page.getByText("실수 0")).toBeVisible();
  await expect(table).toHaveAttribute("data-step", "push");
});

test("3D dealing: the odd chip of a shared pot is dragged to the winner who gets it", async ({ page }) => {
  test.setTimeout(240_000);
  let right: number[] = [];
  const digit = comesTo("split", "split", (s) => {
    right = nextParts(s.payouts).map((p) => p.amount);
    return right.length === 2 && right[0] !== right[1];
  });
  expect(digit).toBeDefined();
  const { table, autoUntil } = await open(page, "split", 6, digit);
  await autoUntil(/^split$/);
  await page.getByRole("button", { name: "팟 나누기" }).click();
  const { desk, left, cut } = chipDesk(page, true);
  const counts = await left();
  for (const row of counts.keys()) await cut(row, 30);
  await expect(page.getByText("남은 칩은 받을 사람에게 끌어다 주세요")).toBeVisible();
  const odd = (await left()).findIndex((n) => n > 0);
  const to = right[0] > right[1] ? 0 : 1;
  const box = (await desk.boundingBox())!;
  const give = async (k: number) => {
    await left();
    const [x, y] = (await desk.getAttribute("data-stacks"))!.split(";")[odd].split(",").map(Number);
    const pile = (await page.locator(`[data-at="pile:${k}"]`).boundingBox())!;
    await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.down();
    await page.mouse.move(pile.x + pile.width / 2, box.y + y, { steps: 6 });
    await page.mouse.up();
  };
  // To the wrong one first: said, and taken back with a tap on the pile.
  await give(1 - to);
  expect((await left())[odd]).toBe(0);
  await Promise.all([says(page, "남는 칩"), page.getByRole("button", { name: "다 나눴습니다" }).click()]);
  const pile = (await page.locator(`[data-at="pile:${1 - to}"]`).boundingBox())!;
  const [, y] = (await desk.getAttribute("data-stacks"))!.split(";")[odd].split(",").map(Number);
  await page.mouse.click(pile.x + pile.width / 2, box.y + y);
  await expect.poll(async () => (await left())[odd]).toBe(1);
  await give(to);
  await page.getByRole("button", { name: "다 나눴습니다" }).click();
  await expect(table).toHaveAttribute("data-step", "push");
});

test("3D dealing: going back asks first and the hand stays; a phone on its side shows the whole table", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await page.getByRole("link", { name: "인원·상황 고르기" }).click();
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
  await expect(page.getByRole("link", { name: "한 핸드 딜링" })).toBeVisible();
});

/** One hand of a stud game, by hand: each kind of step once with the pointer, the rest by the app. */
for (const { game, kind } of [{ game: "stud8", kind: "allIn" }, { game: "razz", kind: "showdown" }] as const)
  test(`3D dealing: ${game} is dealt by hand, from the antes to the last card, by the cards showing`, async ({ page }) => {
    test.setTimeout(480_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const digit = 7;
    const { table, at, spot, drag, autoUntil } = await open(page, kind, 7, digit, game, "ante");
    await expect(page.getByText(/^앤티 [\d,]+ · 브링인 [\d,]+ · 벳 [\d,]+\/[\d,]+$/)).toBeVisible();
    const state = (stop: (s: DealState) => boolean) => {
      let s = dealHand(getVariant(game), 7, kind, digit.toString(36).repeat(8));
      for (let a = expectedAction(s); a && !stop(s); a = expectedAction(s)) s = perform(s, a).state;
      return s;
    };

    // One sweep of the hand over all of them, then into the pot.
    const [antes, pot] = [[], await at("aim")] as [(readonly [number, number])[], readonly [number, number]];
    for (let i = 0; i < 7; i++) antes.push(await spot("bets", i));
    await page.mouse.move(...antes[0]);
    await page.mouse.down();
    for (const p of [...antes.slice(1), pot]) await page.mouse.move(...p, { steps: 12 });
    await page.waitForTimeout(300);
    await page.mouse.up();
    await expect(table).toHaveAttribute("data-step", "deal");
    await drag(await at("deck"), await spot("seats", 0));
    await expect(table).toHaveAttribute("data-step", "deal");

    // The bring-in goes by the cards showing: first a wrong seat, then the right one.
    await autoUntil(/^bet$/);
    const { seat } = expectedAction(state((s) => s.step === "bet")) as { seat: number };
    await Promise.all([says(page, game === "razz" ? "가장 높은 사람이 브링인" : "가장 낮은 사람이 브링인"), page.mouse.click(...(await spot("seats", (seat + 1) % 7)))]);
    await page.mouse.click(...(await spot("seats", seat)));
    await expect(page.locator(`[data-at="seat:${seat}"]`)).toContainText("브링인");

    // Fourth street: tap, burn, and a card to the first player left. A card flicked at a player before that is named as the mistake it is.
    await autoUntil(/^tap$/);
    const [[dx, dy], [tx, ty]] = [await at("deck"), await spot("seats", 3)];
    await expect(async () => {
      // Sent inside the page: from outside, the last move can come too long before the release for a flick.
      await table.evaluate((el, [x, y, toX, toY]) => {
        const event = (type: string, k: number, more = {}) => new PointerEvent(type, { bubbles: true, pointerId: 1, buttons: type === "pointerup" ? 0 : 1, clientX: x + (toX - x) * k, clientY: y + (toY - y) * k, ...more });
        el.dispatchEvent(event("pointerdown", 0));
        for (const k of [0.1, 0.2, 0.3, 0.4]) el.dispatchEvent(event("pointermove", k, { coalescedEvents: [event("pointermove", k)] }));
        el.dispatchEvent(event("pointerup", 0.4));
      }, [dx, dy, tx, ty]);
      await expect(page.getByText("실수 2")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: SLOW });
    await expect(table).toHaveAttribute("data-step", "tap");
    await page.mouse.click(...(await at("aim")));
    await expect(table).toHaveAttribute("data-step", "burn");
    await drag(await at("deck"), await at("aim"));
    await expect(table).toHaveAttribute("data-step", "cards");
    await drag(await at("deck"), await at("aim"));
    await expect(page.getByText("실수 2")).toBeVisible();

    // A folded hand, its open cards included, goes to the muck by hand.
    if (kind === "showdown") {
      await autoUntil(/^muck$/);
      await drag(await at("grab"), await at("aim"));
      await expect(table).not.toHaveAttribute("data-step", "muck");
    }

    // All in: the last card is dealt face down and opened by hand.
    await autoUntil(/^show$/);
    await page.mouse.click(...(await at("aim")));
    await autoUntil(/^push$/);
    await autoUntil(/^sweep$/);
    await expect(async () => {
      if ((await table.getAttribute("data-step", { timeout: 500 }).catch(() => "")) === "sweep") await page.getByRole("button", { name: "대신 해 주기" }).click({ timeout: 1000 });
      await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: SLOW });
    await expect(page.getByRole("listitem").filter({ hasText: /^앤티/ }).first()).toContainText("실수 없음");
    expect(errors).toEqual([]);
  });

test("3D dealing: a stud hand for two is dealt with the keyboard only", async ({ page }) => {
  test.setTimeout(480_000);
  const { table } = await open(page, "showdown", 2, 3, "stud", "ante");
  await table.focus();
  const result = page.getByRole("heading", { name: "핸드 결과" });
  await expect(async () => {
    for (let k = 0; k < 40 && !(await result.count()); k++) {
      // Chips are counted on their own desk.
      if (/^(count|change|pots|split)$/.test((await table.getAttribute("data-step", { timeout: 500 }).catch(() => "")) ?? "")) {
        await page.getByRole("button", { name: "대신 해 주기" }).press("Enter");
        await table.focus();
      }
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
    }
    await expect(result).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 180_000, intervals: [50] });
});

/** A digit whose hand of a draw game is like `first` at its first burn and comes to a state like `ok`, and which burn it is at (counting those before it). */
const drawHand = (game: string, players: number, kind: Scenario, ok: (s: DealState) => boolean, first: (s: DealState) => boolean = () => true) => {
  for (let digit = 0; digit < 36; digit++) {
    let s = dealHand(getVariant(game), players, kind, digit.toString(36).repeat(8));
    let burns = 0;
    for (let a = expectedAction(s); a; a = expectedAction(s)) {
      if (ok(s)) return { digit, burns, s };
      if (s.step === "burn" && burns === 0 && !first(s)) break;
      if (s.step === "burn" && a.type === "card") burns += 1;
      s = perform(s, a).state;
    }
  }
  throw new Error(`no such hand of ${game}`);
};

test("3D dealing: a draw is dealt by hand: all asked, one burned, then laid down, given and taken in player by player; short of cards, the burns are shuffled in", async ({ page }) => {
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The burns are not enough either: the muck goes in too.
  const { digit, burns, s: short } = drawHand("badeucey", 6, "showdown", (s) => s.step === "burn" && missing(s) === "muck", (s) => s.draw!.asked[nextDrawSeat(s)!]! > 1);
  const { table, at, spot, drag, autoUntil } = await open(page, "showdown", 6, digit, "badeucey");
  const helpOnce = () => page.getByRole("button", { name: "대신 해 주기" }).click();

  await autoUntil(/^draw$/);
  await page.mouse.click(...(await at("grab")));
  await autoUntil(/^burn$/);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "cards");
  // The deck is tapped once for each card the player changes: one more or a card less is named.
  const player = Number((await page.getByText(/^\d번이 바꾸는/).textContent())![0]) - 1;
  const n = Number((await page.locator(`[data-at="seat:${player}"]`).textContent())!.match(/(\d)장 교체/)![1]);
  expect(n).toBeGreaterThan(1);
  // A card taken off and put back on the deck is not laid down.
  const top = await at("deck");
  await page.mouse.move(...top);
  await page.mouse.down();
  await page.mouse.move(top[0] - 80, top[1] - 10, { steps: 6 });
  await page.mouse.move(...top, { steps: 6 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.mouse.click(...(await at("deck")));
  await drag(await at("front"), await spot("seats", player));
  await says(page, "내린 카드가 모자랍니다");
  const mistakes = (await page.getByText(/^실수 \d+$/).textContent())!;
  for (let k = 1; k < n; k++) await page.mouse.click(...(await at("deck")));
  await expect(page.getByText(/^실수 \d+$/)).toHaveText(mistakes);
  await page.mouse.click(...(await at("deck")));
  await says(page, "이미 내렸습니다");
  await expect(table).toHaveAttribute("data-step", "cards");
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "discard");
  // The cards the player keeps are not for the muck, and what was thrown in not yet.
  const box = (await page.locator('[data-at="muck"]').boundingBox())!;
  const muck = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await drag(await spot("seats", player), muck);
  await says(page, "아직 살아 있는 패입니다");
  await drag(await at("grab"), muck);
  await says(page, "먹과 섞지 않습니다");
  await drag(await at("grab"), await at("aim"));
  await expect(table).not.toHaveAttribute("data-step", "discard");
  await autoUntil(/^merge$/);
  await drag(await at("grab"), await at("aim"));
  await expect(table).not.toHaveAttribute("data-step", "merge");

  for (let k = 1; k < burns; k++) {
    await autoUntil(/^burn$/);
    await helpOnce();
    await expect(table).toHaveAttribute("data-step", "cards");
  }
  await autoUntil(/^burn$/);
  // How many cards are left is seen by spreading the stub: a tap on the deck, and another anywhere puts it together.
  const count = async (n: number) => {
    const wrong = (await page.getByText(/^실수 \d+$/).textContent())!;
    await expect(page.getByText(/스텁 \d+장/)).toHaveCount(0);
    await page.mouse.click(...(await at("deck")));
    await expect(page.locator("p.tabular", { hasText: `스텁 ${n}장` })).toBeVisible();
    await expect(table).toHaveAttribute("data-stub", String(n));
    await page.mouse.click(...(await at("front")));
    await expect(table).toHaveAttribute("data-stub", "0");
    await expect(page.getByText(/^실수 \d+$/)).toHaveText(wrong);
    await expect(table).toHaveAttribute("data-step", "burn");
  };
  await count(short.stub.length - burns);
  // Burning now would leave somebody without a card.
  const deck = await at("deck");
  const pot = await spot("pots", 0);
  await drag(deck, pot);
  await says(page, "덱이 모자랍니다");
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "burn");
  await count(short.stub.length);
  await drag(await at("grab"), await at("aim"));
  await expect(table).toHaveAttribute("data-step", "riffle", { timeout: 15_000 });
  await autoUntil(/^cut$/);
  await autoUntil(/^burn$/);
  await autoUntil(/^cards$/);
  await autoUntil(/^done$/);
  await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("드로우 3", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("3D dealing: a single draw hand for two is dealt with the keyboard only", async ({ page }) => {
  test.setTimeout(480_000);
  const { digit, s } = drawHand("27sd", 2, "showdown", (h) => h.step === "merge");
  const { table } = await open(page, "showdown", 2, digit, "27sd");
  const texts = { point: "번 액션", muck: "카드 먹으로" };
  const pick = async (name: string) => {
    for (let i = 0; i < 12 && !(await page.locator("[data-pick]").textContent())!.includes(name); i++) await page.keyboard.press("ArrowRight");
    await expect(page.locator("[data-pick]")).toContainText(name);
    await page.keyboard.press("Enter");
  };
  await expect(table).toBeFocused();
  let now = dealHand(getVariant("27sd"), 2, "showdown", digit.toString(36).repeat(8));
  while (now.step !== "merge") {
    const a = expectedAction(now)!;
    await expect(table).toHaveAttribute("data-step", now.step);
    if (now.draw && now.step === "burn") {
      await page.getByRole("button", { name: "스텁 펼치기" }).press("Enter");
      await expect(page.locator("p.tabular", { hasText: `스텁 ${now.stub.length}장` })).toBeVisible();
      await page.getByRole("button", { name: "스텁 모으기" }).press("Enter");
      await expect(table).toHaveAttribute("data-stub", "0");
      await table.focus();
      // Dealing on with the stub still spread puts it together by itself.
      await page.getByRole("button", { name: "스텁 펼치기" }).press("Enter");
      await table.focus();
    }
    if (a.type === "card") await pick(a.to === "burn" ? "번" : `${Number(a.to) + 1}번에게 카드`);
    else if (a.type === "point") await pick(now.step === "draw" ? `${a.seat + 1}번에게 교체 묻기` : `${a.seat + 1}${texts.point}`);
    else if (a.type === "muck") await pick(texts.muck);
    else if (a.type === "lay") await pick("새 카드 한 장 내리기");
    else if (a.type === "give") await pick(`내린 카드를 ${a.seat + 1}번에게`);
    else if (a.type === "apart") await pick(`${a.seat + 1}번이 버린 카드 따로 모으기`);
    else if (a.type === "collect") await pick("벳을 팟으로");
    else if (a.type === "tap") await pick("테이블 두드리기");
    else throw new Error(`${a.type} is not made here`);
    now = perform(now, a).state;
  }
  expect(now.draw!.asked).toEqual(s.draw!.asked);
  await expect(table).toHaveAttribute("data-step", "merge");
  await pick("버린 카드를 먹과 합치기");
  await expect(table).toHaveAttribute("data-step", "bet");
});

test("3D dealing: folded cards and chips can wait, which counts as a mistake, but not past the next card; the hand is taken up again after a reload, and is paid for once", async ({ page }) => {
  test.setTimeout(240_000);
  // The first to fold has chips in front, and the betting goes on past it to the flop.
  const digit = comesTo("muck", "showdown", (h) => h.front[h.street.at(-1)!.seat] > 0 && putOff(h)!.step === "take" && putOff(putOff(h)!)!.step === "bet");
  const { table, at, spot, drag, autoUntil } = await open(page, "showdown", 6, digit);
  await autoUntil(/^muck$/);
  let s = dealHand(HOLDEM, 6, "showdown", digit.toString(36).repeat(8));
  while (s.step !== "muck") s = perform(s, expectedAction(s)!).state;
  const { seat } = s.street.at(-1)!;
  const { turn } = putOff(putOff(s)!)!;
  const left = page.locator("[data-left]");
  await Promise.all([expect(page.locator("[data-scold]")).toContainText(/폴드한 카드를 그냥 두면[^]*폴드한 자리 칩이 그대로/, { timeout: SLOW }), page.mouse.click(...(await spot("seats", turn!)))]);
  await expect(page.getByText("실수 2", { exact: true })).toBeVisible();
  await expect(left).toHaveText(`남은 일: ${seat + 1}번 폴드 카드 · ${seat + 1}번 폴드 칩`);

  // The chips are taken in while the others are betting; the cards stay.
  const pot = await spot("pots", 0);
  await drag(await spot("bets", seat), pot);
  await expect(left).toHaveText(`남은 일: ${seat + 1}번 폴드 카드`);

  // No card comes before the last of it is done.
  await autoUntil(/^(tap|sweep)$/);
  await expect(table).toHaveAttribute("data-step", "tap");
  await expect(page.locator("p[aria-live=polite]").first()).toHaveText("여기서 멈추고 남은 일부터 모두 끝내세요");
  await table.focus();
  await expect(async () => {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("[data-pick]")).toHaveText("번", { timeout: 100 });
  }).toPass({ timeout: SLOW, intervals: [20] });
  await Promise.all([says(page, "폴드한 카드를 먼저 먹으로"), page.keyboard.press("Enter")]);
  await expect(table).toHaveAttribute("data-step", "tap");
  await drag(await at("grab"), await at("aim"));
  await expect(left).toHaveCount(0);
  await autoUntil(/^turn$/);

  const inPot = await page.locator("[data-at='pot:0']").innerText();
  const paid = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k !== "dealing-hand").map(([, v]) => v.match(/"delta"/g)?.length ?? 0).join());
  const before = await paid();
  await page.reload();
  await page.getByRole("button", { name: "이어서 하기" }).click();
  await expect(table).toHaveAttribute("data-aim", /,/, { timeout: 30_000 });
  await expect(table).toHaveAttribute("data-step", "turn");
  await expect(table).toHaveAttribute("data-board", "3");
  await expect(page.locator("[data-at='pot:0']")).toHaveText(inPot.replace(/\s+/g, ""), { useInnerText: false });
  await expect(page.getByText("실수 3", { exact: true })).toBeVisible();
  expect(await paid()).toBe(before);
  await autoUntil(/^done$/);
  await expect(page.getByRole("heading", { name: "핸드 결과" })).toBeVisible();
  await expect(page.getByText("폴드한 자리 칩이 그대로", { exact: false })).toBeVisible();
  // It is over: nothing is left to go on with.
  await expect.poll(() => page.evaluate(() => Boolean(history.state?.backGuard))).toBe(false);
  await page.goto("/dealing/");
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "이어서 하기" })).toHaveCount(0);
});

/** A digit whose hand, dealt as at a real table, has a bet to call out; and what is asked then. */
const firstBet = () => {
  for (let d = 0; d < 36; d++) {
    let s: DealState = realHand(d);
    if (s.surprise) continue;
    for (let a = expectedAction(s); a && s.step !== "announce"; a = expectedAction(s)) s = perform(s, a).state;
    if (s.step !== "announce" || announced(s).kind !== "raise") continue;
    const end = playOut(s);
    return { digit: d, seat: announced(s).seat, to: announced(s).to, options: announceOptions(s), winner: end.won[0].seat, losers: end.killed.length };
  }
  throw new Error("no raise");
};

test("3D dealing: at a real table nothing is said beforehand, and a raise is read from its chips and called out", async ({ page }) => {
  test.setTimeout(SLOW * 2);
  const { digit, seat, to, options, winner, losers } = firstBet();
  const { table, at, autoUntil } = await open(page, "showdown", 6, digit, undefined, "ante", true);
  const peek = page.getByRole("button", { name: "할 일 보기" });
  await expect(peek).toBeVisible();
  await expect(page.getByText("카드를 한 장씩", { exact: false })).toHaveCount(0);
  await at("deck");
  // Looked up once: said until the next move.
  await peek.click();
  await expect(peek).toHaveCount(0);
  await page.getByRole("button", { name: "대신 해 주기" }).click();
  await expect(peek).toBeVisible();

  await autoUntil(/^announce$/);
  const panel = page.getByRole("region", { name: new RegExp(`^${seat + 1}번 레이즈`) });
  await expect(panel).toBeVisible();
  await at("deck");
  for (const amount of options) await expect(panel.getByRole("button", { name: `레이즈 ${amount.toLocaleString("en-US")}`, exact: true })).toBeVisible();
  // The table does not give it away.
  await expect(page.getByText(new RegExp(`(^|[^\\d,])${to.toLocaleString("en-US")}$`))).toHaveCount(1);
  // Tapped, the bet is cut; pulled sideways, it is spread; the buttons do the same.
  const touchBet = async (dx: number) => {
    const box = (await table.boundingBox())!;
    const [x, y] = (await table.getAttribute("data-chip-at"))!.split(",").map(Number);
    await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.down();
    if (dx) await page.mouse.move(box.x + x + dx, box.y + y, { steps: 6 });
    await page.mouse.up();
    await at("deck");
  };
  const [cut, spread] = ["커팅", "스프레드"].map((name) => panel.getByRole("button", { name, exact: true }));
  await cut.click();
  await expect(table).toHaveAttribute("data-lay", "cut,0.00");
  await expect(cut).toHaveAttribute("aria-pressed", "true");
  await at("deck");
  await touchBet(0);
  await expect(table).toHaveAttribute("data-lay", "whole,0.00");
  await touchBet(200);
  await expect(table).toHaveAttribute("data-lay", "whole,1.00");
  await expect(spread).toHaveAttribute("aria-pressed", "true");
  await touchBet(-200);
  await expect(table).toHaveAttribute("data-lay", "whole,0.00");
  await expect(table).toHaveAttribute("data-step", "announce");
  const wrong = options.find((o) => o !== to)!;
  await panel.getByRole("button", { name: `레이즈 ${wrong.toLocaleString("en-US")}`, exact: true }).click();
  await says(page, "금액이 다릅니다");
  await expect(table).toHaveAttribute("data-step", "announce");
  await panel.getByRole("button", { name: `레이즈 ${to.toLocaleString("en-US")}`, exact: true }).click();
  await expect(table).not.toHaveAttribute("data-step", "announce");
  await expect(panel).toHaveCount(0);

  // The best hand is called, then the losing one goes into the muck, all its cards at once; the winner's stays.
  await autoUntil(/^read$/);
  const calling = page.getByRole("region", { name: "가장 좋은 패는 무엇입니까?" });
  await expect(calling.getByRole("button")).toHaveCount(5);
  await page.getByRole("button", { name: "대신 해 주기" }).click();
  await expect(table).toHaveAttribute("data-step", "kill");
  await expect(calling).toHaveCount(0);
  const spots = async (name: string) => {
    await at("deck");
    const box = (await table.boundingBox())!;
    return (await table.getAttribute(name))!.split(" ").map((p) => p.split(",").map(Number)).map(([x, y]) => [box.x + x * box.width, box.y + y * box.height]);
  };
  const drag = async ([x, y]: number[], [tx, ty]: number[]) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(tx, ty, { steps: 8 });
    await page.mouse.up();
  };
  const [muck] = await spots("data-aim");
  const box = (await table.boundingBox())!;
  const seats = (await table.getAttribute("data-seats"))!.split(" ").map((p) => p.split(",").map(Number));
  // Just left of the middle of the winner's hand lies its first card.
  await drag([box.x + seats[winner][0] * box.width - 8, box.y + seats[winner][1] * box.height], muck);
  await says(page, "팟을 받을 패입니다");
  await expect(table).toHaveAttribute("data-step", "kill");
  let cards = (await spots("data-open")).length;
  for (let k = 0; k < losers; k++) {
    await drag((await spots("data-grab"))[0], muck);
    cards -= 2;
    await expect.poll(async () => (await spots("data-open")).length).toBe(cards);
  }
  await expect(table).toHaveAttribute("data-step", "push");
  await autoUntil(/^done$/);
  await expect(page.getByText("할 일을 보고 했습니다")).toBeVisible({ timeout: SLOW });

  // The next hand goes on with what everybody has now.
  const end = playOut(realHand(digit));
  await page.getByRole("button", { name: "새 핸드" }).click();
  await expect(table).toHaveAttribute("data-step", "fan", { timeout: SLOW });
  const next = await page.evaluate(() => JSON.parse(localStorage.getItem("dealing-hand")!).state);
  expect(next.button).toBe(end.button);
  expect(next.stacks.map((n: number, i: number) => n + next.front[i])).toEqual(end.stacks);
});

for (const kind of ["silent", "early"] as const)
  test(`3D dealing: at a real table a player ${kind === "silent" ? "puts out chips without a word" : "speaks before their turn"}, and the dealer rules on it`, async ({ page }) => {
    test.setTimeout(SLOW * 2);
    const digit = Array.from({ length: 36 }, (_, d) => d).find((d) => realHand(d).surprise?.kind === kind)!;
    let s = realHand(digit);
    while (s.step !== "rule" && s.step !== "early") s = perform(s, expectedAction(s)!).state;
    const right = expectedAction(s)!;
    const { table, at, autoUntil } = await open(page, "showdown", 6, digit, undefined, "ante", true);
    await autoUntil(new RegExp(`^${s.step}$`));
    const panel = page.getByRole("region", { name: new RegExp(`^${s.turn! + 1}번`) });
    const called = (o: { as: string; to: number }) => panel.getByRole("button", { name: `${o.as === "call" ? "콜" : "레이즈"} ${o.to.toLocaleString("en-US")}`, exact: true });
    const stands = (yes: boolean) => panel.getByRole("button", { name: yes ? /^유효/ : /^무효/ });
    await expect(panel).toBeVisible();
    await at("deck");
    if (right.type === "rule") {
      await panel.getByRole("button", { name: "스프레드", exact: true }).click();
      await expect(table).toHaveAttribute("data-lay", "whole,1.00");
      await called(ruleOptions(s).find((o) => o.as !== right.as || o.to !== right.to)!).click();
      await says(page, "최소 레이즈의 절반 이상");
      await called(right).click();
    } else if (right.type === "early") {
      await expect(page.locator(`[data-at="seat:${s.turn}"]`)).toContainText(/“(콜|체크)!”/);
      await stands(!right.stands).click();
      await says(page, "벳이 커졌으면 무효");
      await stands(right.stands).click();
    }
    await expect(panel).toHaveCount(0);
    await expect(table).not.toHaveAttribute("data-step", s.step);
    await autoUntil(/^done$/);
  });

for (const misdeal of [false, true])
  test(`3D dealing: at a real table a card turns over on the deal, and ${misdeal ? "everything is dealt again" : "becomes the burn after the deal"}`, async ({ page }) => {
    test.setTimeout(SLOW * 2);
    const digit = Array.from({ length: 36 }, (_, d) => d).find((d) => {
      const x = realHand(d).surprise;
      return x?.kind === "flash" && x.cards.length === 1 && x.cards[0] < 2 === misdeal;
    })!;
    const { table, at, drag, autoUntil } = await open(page, "showdown", 6, digit, undefined, "ante", true);
    await autoUntil(/^flash$/);
    const panel = page.getByRole("region", { name: /카드가 뒤집혔습니다/ });
    const answer = (yes: boolean) => panel.getByRole("button", { name: yes ? /^미스딜/ : /^계속/ });
    await answer(!misdeal).click();
    await says(page, "첫 두 장 중 하나거나 두 장째");
    await answer(misdeal).click();
    await expect(panel).toHaveCount(0);
    if (misdeal) {
      await expect(table).toHaveAttribute("data-step", "redo");
      await drag(await at("grab"), await at("aim"));
      await autoUntil(/^riffle$/);
      await page.getByRole("button", { name: "셔플 건너뛰기" }).click({ timeout: SLOW });
      await expect(table).toHaveAttribute("data-step", "deal");
      await autoUntil(/^bet$/);
    } else {
      await autoUntil(/^swap$/);
      await drag(await at("grab"), await at("aim"));
      await expect(table).toHaveAttribute("data-step", "swap");
      await drag(await at("deck"), await at("aim"));
      await expect(table).toHaveAttribute("data-step", "bet");
    }
    await autoUntil(/^flop$/);
    await autoUntil(/^done$/);
  });

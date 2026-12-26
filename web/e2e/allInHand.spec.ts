import { expect, test, type Page } from "@playwright/test";
import { generateAllInHand, isSplit, type AllInHandQuestion } from "../src/drills/allInHand/allInHand";
import { createRng } from "../src/poker/core/rng";
import { getVariant } from "../src/poker/variants/registry";
import { confirmPick, playerTile, potTab, tapSeats } from "./helpers";

const deal = (game: string, seed: string, players: number, n: number) => generateAllInHand(getVariant(game), createRng(`${seed}:${n}`), { players });
/** The first seed whose three hands show what a test needs. */
function seedWhere(game: string, players: number, has: (qs: AllInHandQuestion[]) => boolean): string {
  for (let i = 0; i < 500; i++) if (has([1, 2, 3].map((n) => deal(game, `ah${i}`, players, n)))) return `ah${i}`;
  throw new Error("No such seed");
}
const noLow = (q: AllInHandQuestion) => q.showdowns.some((s) => s.result.sides[1]?.winners.length === 0);
const split = (q: AllInHandQuestion) => q.payouts.some((_, k) => isSplit(q, k));
const pots = (q: AllInHandQuestion) => q.bets.result.pots;

const begin = async (page: Page, game: string, seed: string, players: number) => {
  await page.goto(`/games/${game}/allInHand/?seed=${seed}&players=${players}`);
  await page.getByRole("button", { name: "시작", exact: true }).click();
};
const next = (page: Page) => page.getByRole("button", { name: "계속", exact: true }).click();

/** Enters every pot: amounts on the hardware keyboard, players on the table. */
async function buildPots(page: Page, q: AllInHandQuestion, slip = 0) {
  for (const [k, pot] of pots(q).entries()) {
    if (k > 0) await page.getByRole("button", { name: "팟 추가" }).click();
    // A new pot starts with the players of the one before it.
    const before = k > 0 ? pots(q)[k - 1].eligible : [];
    await tapSeats(page, ...q.bets.seats.flatMap((_, s) => (before.includes(s) !== pot.eligible.includes(s) ? [s + 1] : [])));
    await page.keyboard.type(String(pot.amount + (k === 0 ? slip : 0)));
  }
  await page.getByRole("button", { name: "팟 확인" }).click();
}

/** Awards every pot, the last side pot first or, with `mainFirst`, the other way round. `slip`: names a wrong winner in the last side pot. */
async function award(page: Page, q: AllInHandQuestion, slip = false, mainFirst = false) {
  const order = [...pots(q).keys()];
  for (const k of mainFirst ? order : order.reverse()) {
    if (mainFirst) await page.getByRole("list", { name: "진행 단계" }).getByRole("button", { name: k === 0 ? /^메인팟/ : new RegExp(`^사이드팟 ${k}`) }).click();
    for (const [i, side] of q.showdowns[k].result.sides.entries()) {
      // Everyone wins: naming one of them is the miss.
      if (slip && i === 0 && k === pots(q).length - 1) await playerTile(page, (pots(q)[k].eligible.find((s) => !side.winners.includes(s)) ?? side.winners[0]) + 1).click();
      else if (side.winners.length === 0) {
        await page.getByRole("button", { name: "로우 없음" }).click();
        continue;
      } else for (const s of side.winners) await playerTile(page, s + 1).click();
      await confirmPick(page);
    }
    await next(page);
    if (!isSplit(q, k)) continue;
    await page.getByRole("tab", { name: "숫자 입력" }).click();
    for (const w of q.payouts[k].winners) {
      await page.getByRole("button", { name: new RegExp(`^${w + 1}번 [\\d,]+$`) }).click();
      await page.keyboard.type(String(q.payouts[k].split.amounts[w]));
    }
    await page.getByRole("button", { name: "분배 확인" }).click();
    await next(page);
  }
}

for (const game of ["nlhe", "plo8"])
  test(`${game}: three hands all right, no clock, full marks saved once`, async ({ page }) => {
    const seed = seedWhere(game, 4, (qs) => qs.some(split) && (game !== "plo8" || qs.some(noLow)));
    await begin(page, game, seed, 4);
    await expect(page.getByRole("timer")).toHaveCount(0);
    for (let n = 1; n <= 3; n++) {
      const q = deal(game, seed, 4, n);
      await expect(page.getByText(`${n}/3판`)).toBeVisible();
      await buildPots(page, q);
      await expect(page.locator("[data-verdict]").getByText("정답!")).toBeVisible();
      await next(page);
      await award(page, q);
      await expect(page.getByText("정산: 좌석별 최종 칩")).toBeVisible();
      await expect(page.locator("[data-verdict]")).toHaveText(/✓.*✓.*✓.*✓/);
      for (const [s, chips] of q.finals.entries()) await expect(page.getByRole("row", { name: new RegExp(`^${s + 1}번`) })).toContainText(chips.toLocaleString("en-US"));
      await page.getByRole("button", { name: "확인", exact: true }).click();
    }
    // The last score is in the result: 3 × 4 points.
    await expect(page.getByText("연습 끝")).toBeVisible();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mixgame-v2")!).state.records);
    expect(saved[`${game}/allInHand`]).toMatchObject({ best: { 4: 12 }, plays: 1, correct: 12, total: 12 });
  });

test("a miss shows the answer and the hand goes on; the last hand leads to the result, saved once", async ({ page }) => {
  const seed = seedWhere("plo", 4, (qs) => qs.every(split));
  await begin(page, "plo", seed, 4);
  for (let n = 1; n <= 3; n++) {
    const q = deal("plo", seed, 4, n);
    await buildPots(page, q, 100);
    await expect(page.locator("[data-verdict]").getByText("오답", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "정답", exact: true })).toContainText(pots(q)[0].amount.toLocaleString("en-US"));
    await next(page);
    await award(page, q, true);
    await expect(page.locator("[data-verdict]")).toHaveText(/✗팟 금액.*✓자격자.*✗승자.*✗최종 칩/);
    await page.getByRole("button", { name: "확인", exact: true }).click();
    await page.getByRole("button", { name: "해설", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText("팟 나누기");
    // The example pot of the showdown drill has no place here.
    await expect(sheet).not.toContainText("예: 팟");
    await expect(sheet.getByRole("button", { name: n < 3 ? "다음 문제" : "결과 보기" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: n < 3 ? "다음 문제" : "결과 보기" }).last().dblclick();
  }
  await expect(page.getByText("연습 끝")).toBeVisible();
  const state = await page.evaluate(() => [JSON.parse(localStorage.getItem("mixgame-v2")!).state.records, JSON.parse(localStorage.getItem("mixgame-notes")!).state.notes]);
  expect(state[0]["plo/allInHand"]).toMatchObject({ plays: 1, correct: 3, total: 12 });
  expect(state[1]).toHaveLength(3);
  await page.getByRole("button", { name: /다시 보기/ }).click();
  await expect(page.getByRole("region", { name: "내 팟", exact: true })).toBeVisible();

  // From the missed questions: the same hands again, each step's verdict read out, focus kept in the question.
  await page.goto("/notes/");
  await page.getByRole("button", { name: "3문제 다시 풀기" }).click();
  await expect(page.getByText("1 / 3")).toBeVisible();
  const total = Number((await page.getByText(/^총 [\d,]+$/).innerText()).replace(/\D/g, ""));
  const q = [1, 2, 3].map((n) => deal("plo", seed, 4, n)).find((x) => x.bets.result.total === total)!;
  await buildPots(page, q);
  await expect(page.locator('[aria-live="polite"]', { hasText: "정답!" })).toHaveCount(1);
  await next(page);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await award(page, q);
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByText("2 / 3")).toBeVisible();
});

test("main pot first: every pot can be taken in any order, for full marks", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const seed = seedWhere("nlhe", 5, (qs) => pots(qs[0]).length === 3 && split(qs[0]));
  const q = deal("nlhe", seed, 5, 1);
  await begin(page, "nlhe", seed, 5);
  await buildPots(page, q);
  await next(page);
  await expect(page.getByText("어느 팟부터 해도 됩니다", { exact: false })).toBeVisible();
  await award(page, q, false, true);
  await expect(page.locator("[data-verdict]")).toHaveText(/✓.*✓.*✓.*✓/);
});

test("keyboard only: one hand from the pots to the settlement", async ({ page }) => {
  const seed = seedWhere("nlhe", 3, (qs) => pots(qs[0]).length === 2 && !split(qs[0]));
  const q = deal("nlhe", seed, 3, 1);
  await begin(page, "nlhe", seed, 3);
  const press = async (name: RegExp | string) => {
    await page.getByRole("button", { name, exact: typeof name === "string" }).first().focus();
    await page.keyboard.press("Enter");
  };
  for (const [k, pot] of pots(q).entries()) {
    if (k > 0) await press("팟 추가");
    const before = k > 0 ? pots(q)[k - 1].eligible : [];
    for (const s of q.bets.seats.keys())
      if (before.includes(s) !== pot.eligible.includes(s)) {
        await page.locator("[data-seat]").nth(s).focus();
        await page.keyboard.press("Space");
      }
    await page.keyboard.type(String(pot.amount));
  }
  await page.keyboard.press("Enter");
  // "Continue" has the focus as soon as a result shows.
  await expect(page.getByRole("button", { name: "계속", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  for (let k = pots(q).length - 1; k >= 0; k--) {
    for (const w of q.showdowns[k].result.sides[0].winners) await press(new RegExp(`^${w + 1}번`));
    await press(/^확인/);
    await expect(page.getByRole("button", { name: "계속", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expect(page.locator("[data-verdict]")).toHaveText(/✓.*✓.*✓.*✓/);
  await expect(page.getByRole("button", { name: "확인", exact: true })).toBeFocused();
});

test("only the pot's players can be picked, and folded cards are not shown", async ({ page }) => {
  const seed = seedWhere("nlhe", 5, (qs) => qs[0].bets.seats.some((s) => s.role === "fold"));
  const q = deal("nlhe", seed, 5, 1);
  await begin(page, "nlhe", seed, 5);
  await buildPots(page, q);
  await next(page);
  const last = pots(q).at(-1)!;
  for (const [s, seat] of q.bets.seats.entries()) {
    const tile = playerTile(page, s + 1);
    if (last.eligible.includes(s)) await expect(tile).toBeEnabled();
    else await expect(tile).toBeDisabled();
    await expect(tile).toContainText(seat.role === "fold" ? "폴드" : last.eligible.includes(s) ? "" : "자격 없음");
    if (seat.role === "fold") await expect(tile.locator("img, svg")).toHaveCount(0);
  }
});

for (const [width, height] of [[375, 812], [375, 667]])
  test(`${width}x${height}: three pots, every seat and the whole keypad are in view together`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const seed = seedWhere("nlhe", 6, (qs) => pots(qs[0]).length === 3);
    await begin(page, "nlhe", seed, 6);
    for (let k = 0; k < 2; k++) await page.getByRole("button", { name: "팟 추가" }).click();
    for (const name of ["0", "1", "9", "000", "팟 확인"]) await expect(page.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    const top = (await page.locator("[data-dock]").boundingBox())!.y;
    for (const l of [potTab(page, 2), ...(await page.locator("[data-seat]").all())]) {
      const b = (await l.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(top);
    }
  });

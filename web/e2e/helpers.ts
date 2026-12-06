import type { Page } from "@playwright/test";

export const playerTile = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${n}번`) });

/** Award the current half to the picked seats (showdown drills pick, then confirm). */
export const confirmPick = (page: Page) => page.getByRole("button", { name: /^확인/ }).click();

/**
 * Lets the drill clock run out. A miss stops the clock until "next question", and betting replays
 * stop it too, so move on first and give it more than the 60 s.
 */
export async function endGame(page: Page) {
  const next = page.getByRole("button", { name: /다음 문제/ });
  if (await next.waitFor({ timeout: 1500 }).then(() => true, () => false)) await next.click();
  // In small steps: each replayed action schedules the next one only after React renders.
  for (let i = 0; i < 200 && !(await page.getByText("시간 종료").count()); i++) await page.clock.runFor(500);
}

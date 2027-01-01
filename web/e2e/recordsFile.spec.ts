import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const state = (records: object) => JSON.stringify({ state: { lang: "ko", sound: false, records, daily: {}, houseRules: {} }, version: 2 });
const plo = { "plo/showdown": { best: { 4: 21 }, plays: 12, correct: 180, total: 200, lastPlayed: "2026-12-10T10:00:00.000Z" } };

test("records saved as a file come back in a cleared browser, and once only", async ({ page }) => {
  await page.goto("/stats/");
  await page.evaluate((s) => localStorage.setItem("mixgame-v2", s), state(plo));
  await page.reload();
  await expect(page.getByText("90%").first()).toBeVisible();
  await page.getByRole("heading", { name: "기록 저장·옮기기" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "파일로 저장" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/^dealer-master-records-\d{4}-\d\d-\d\d\.txt$/);
  const text = readFileSync(await file.path(), "utf8");
  expect(text).not.toContain("credits");

  await page.evaluate((s) => localStorage.setItem("mixgame-v2", s), state({}));
  await page.reload();
  await expect(page.getByText("90%")).toHaveCount(0);
  await page.getByRole("heading", { name: "기록 저장·옮기기" }).click();
  const pick = page.locator('input[type="file"]');
  await pick.setInputFiles({ name: "photo.txt", mimeType: "text/plain", buffer: Buffer.from("not ours") });
  await expect(page.getByText("딜러 마스터 기록 파일이 아닙니다.")).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await pick.setInputFiles({ name: "records.txt", mimeType: "text/plain", buffer: Buffer.from(text) });
    await expect(page.getByText("기록을 불러와 이 기기의 기록과 합쳤습니다.")).toBeVisible();
  }
  await page.reload();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mixgame-v2")!).state.records);
  expect(saved).toEqual(plo);
  await expect(page.getByText("90%").first()).toBeVisible();
});

import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

/** Waits until the service worker has precached the app and controls the page. */
async function waitForOfflineReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }));
  });
}

test("offline: after the first visit, other games and drills still open", async ({ page, context }) => {
  const cspErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && /Content Security Policy/i.test(m.text()) && cspErrors.push(m.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("딜러 마스터");
  await waitForOfflineReady(page);

  await context.setOffline(true);
  // A full page load of a drill never visited (from the precache).
  await page.goto("/games/stud/showdown/?seed=offline&players=3");
  await page.getByRole("button", { name: "시작", exact: true }).click();
  // The 3D table and its cards come from the cache too.
  await expect(page.locator('[data-table3d="ready"]')).toBeVisible();
  await expect(page.getByRole("button", { name: /^1번/ })).toBeVisible();
  // Client-side navigation (RSC payloads from the cache).
  await page.goto("/");
  await page.getByRole("link", { name: /^오마하 PLO/ }).click();
  await expect(page).toHaveURL(/\/games\/plo\/$/);
  await page.getByRole("link", { name: /팟 분배/ }).click();
  await expect(page).toHaveURL(/\/games\/plo\/payout\/$/);
  await expect(page.getByRole("button", { name: "시작", exact: true })).toBeVisible();
  // Card images come from the cache too.
  const broken = await page.evaluate(() => [...document.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src));
  expect(broken).toEqual([]);
  await context.setOffline(false);
  expect(cspErrors).toEqual([]);
});

test("the web app manifest is installable", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ start_url: "/", scope: "/", display: "standalone" });
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
  const sw = await (await request.get("/sw.js")).text();
  expect(sw).toMatch(/const PRECACHE = \{"version":"[0-9a-f]{12}","core":\["/);
});

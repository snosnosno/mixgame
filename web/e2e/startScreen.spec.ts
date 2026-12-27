import { expect, test, type Page } from "@playwright/test";

/** Opens `path` as a slow device does: the page is there, its scripts are not until `arrive` is called. */
const openSlowly = async (page: Page, path: string) => {
  let arrive = () => {};
  const scripts = new Promise<void>((done) => (arrive = done));
  await page.route("**/_next/static/**/*.js", async (route) => {
    await scripts;
    await route.continue();
  });
  await page.goto(path, { waitUntil: "commit" });
  return arrive;
};

for (const { name, path, label, pick } of [
  { name: "3D dealing", path: "/dealing/", label: "상황", pick: "chips" },
  { name: "POT! drill", path: "/games/plo/potLimit/", label: "블라인드", pick: "5000" },
])
  test(`${name}: nothing can be picked before the page listens, so no choice is lost`, async ({ page }) => {
    const arrive = await openSlowly(page, path);
    const select = page.getByLabel(label);
    const start = page.getByRole("button", { name: "시작", exact: true });
    await expect(select).toBeVisible();
    await expect(select).toBeDisabled();
    await expect(start).toBeDisabled();
    // Asked for while the page is still deaf: it waits, and then it holds.
    const picked = select.selectOption(pick);
    arrive();
    await picked;
    await expect(start).toBeEnabled();
    await expect(select).toHaveValue(pick);
  });

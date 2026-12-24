import { test, expect } from "@playwright/test";
import { seedPrivacyHousehold } from "./privacy-household";

test.describe("Savings page flow", () => {
  test.beforeAll(() => {
    if (process.env.SQLITE_PATH) seedPrivacyHousehold(process.env.SQLITE_PATH);
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/savings");
    await page.waitForLoadState("domcontentloaded");
  });

  test("shows what the seeded fund holds, gets and still needs", async ({
    page,
  }) => {
    test.skip(!process.env.SQLITE_PATH, "needs the seeded household");
    const main = page.locator("main");
    await expect(main).toContainText(/Total Saved[^$]*\$1,500\.00/, {
      timeout: 15_000,
    });
    await expect(main).toContainText(/Monthly Pool[^$]*\$250\.00/);
    // The fund's own card: a $6,000 target less the $1,500 saved.
    await main.getByRole("tab", { name: "Manage" }).click();
    await main.getByRole("button", { name: /Car fund/ }).click();
    await expect(main).toContainText("$4,500.00 remaining");
  });

  test("savings page loads with no error", async ({ page }) => {
    await expect(page.locator("body")).toContainText(
      /savings|fund|goal|emergency|target|balance|no data|empty|create/i,
    );

    const errorOverlay = page.locator(
      "#__next-build-error, [data-nextjs-dialog]",
    );
    expect(await errorOverlay.count()).toBe(0);

    const bodyText = await page.locator("body").innerText();
    expect(bodyText.length).toBeGreaterThan(50);
    expect(bodyText).not.toMatch(/unhandled/i);
    expect(bodyText).not.toMatch(/application error/i);
  });
});
